"""Offline-first, non-publishing geographic draft compiler. See README.md."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from airfield import resolve_airfield
from normalize import normalize
from sources import ROOT, DRAFTS, OSM, collect, digest, elevation, encode, plan
from verify import inventory, verify


def save(path, obj):
    path.write_text(encode(obj) + '\n', encoding='utf8')


def corrections(base, recipe, data):
    if 'corrections' not in recipe:
        return []
    edits = json.loads((base / recipe['corrections']).read_bytes())
    index = {f['id']: f for f in data['features']}
    if not isinstance(edits, list):
        raise ValueError('Expected an array of reviewed corrections')
    for edit in edits:
        feature = index.get(edit['id'])
        key = edit['key']
        if (feature is None or key not in ('ref', 'icao', 'surface') or
                feature.get(key) != edit['was'] or not edit['reason'].strip() or
                not edit['value'].strip()):
            raise ValueError(f'Stale or invalid correction for {edit["id"]}')
        feature[key] = edit['value']
    return edits


def version(inputs):
    h = hashlib.sha256(encode(inputs).encode())
    for pattern in ('scripts/scenery/*.mjs', 'scripts/scenery/citySources.js',
                    'src/map/*.js', 'src/scenery/*.js', 'package-lock.json'):
        for file in sorted(ROOT.glob(pattern)):
            h.update(str(file.relative_to(ROOT)).encode())
            h.update(file.read_bytes())
    return h.hexdigest()[:16]


def build(stage, base, recipe, grid, records, sources, minimal):
    key = recipe['id']
    data, audit = normalize(recipe, *sources[:2])
    if not data['features']:
        raise ValueError('No mapped features, check extract coverage')
    edits = corrections(base, recipe, data)
    data, departure, airport = resolve_airfield(recipe, data)
    if minimal:
        data['features'] = [f for f in data['features'] if f['kind'] != 'building']
    heights = elevation(recipe, grid, sources[2])
    credits = sorted({OSM, *(entry['credit'] for entry in records)})
    data.update(airfield=recipe['icao'], regionalSites=True, credits=' · '.join(credits))
    (stage / 'credits.md').write_text('\n\n'.join(credits)+'\n', encoding='utf8')
    shutil.copyfile(ROOT / 'data/terrain-attribution.md', stage / 'terrain-attribution.md')
    save(stage / 'sources.json', records)
    folder = stage / key
    folder.mkdir()
    save(folder / 'map.json', data)
    save(folder / 'elevation.json', heights)
    inputs = dict(grid=dict(bounds=recipe['bounds'], origin=recipe['origin'], size=grid['size'],
                            zoom=recipe['zoom']), icao=recipe['icao'], departure=departure)
    save(stage / 'input.json', inputs)
    files = {f.name: digest(f) for f in [*folder.iterdir(), *stage.glob('*.md'), *stage.glob('*.json')]}
    signature = version(files)
    warnings = list(airport['warnings'])
    if grid['sourceSpacingM'] > max(grid['stepM']):
        warnings.append('Elevation source is coarser than the chart grid')
    if not audit['counts'].get('building'):
        warnings.append('No building footprints observed, coverage unconfirmed')
    if audit['conflicts']:
        warnings.append('Review conflicting source features')
    report = dict(recipe=recipe, grid=grid, version=signature, normalized=audit, airport=airport,
                  departure=departure, corrections=edits, minimal=minimal, checksums=files,
                  warnings=warnings, credits=credits, status='map-only', package=None,
                  heightRangeM=[min(heights['values']), max(heights['values'])])
    if departure:
        subprocess.run(['node', 'scripts/scenery/prepare-cities.mjs', signature, key, stage.name],
                       cwd=ROOT, check=True)
        pack = inventory(stage / 'pack' / key)
        save(stage / 'inventory.json', pack)
        files['inventory.json'] = digest(stage / 'inventory.json')
        report['package'] = pack['summary']
        warnings.extend(pack['warnings'])
        report['status'] = 'compiled'
    for f in folder.iterdir():
        f.rename(stage / f.name)
    folder.rmdir()
    save(stage / 'report.json', report)
    return report


def check(folder, recipe):
    report = json.loads((folder / 'report.json').read_bytes())
    if report['recipe'] != recipe:
        raise ValueError('Recipe has changed, rebuild the draft')
    if (folder / 'sources.json').read_bytes() != (folder.parent / 'lock.json').read_bytes():
        raise ValueError('Source lock differs from the compiled revision')
    if report['version'] != version({k: v for k, v in report['checksums'].items() if k != 'inventory.json'}):
        raise ValueError('Compiler or chart revision changed, rebuild the draft')
    for file, sha in report['checksums'].items():
        if digest(folder / file) != sha:
            raise ValueError(f'Checksum mismatch for {file}')
    if report['package']:
        pack = folder / 'pack'
        if (pack / 'version').read_text() != report['version']:
            raise ValueError('Wrong package version')
        verified = verify(pack / recipe['id'], json.loads((folder / 'inventory.json').read_bytes()))
        if verified['summary'] != report['package'] or not report['departure']:
            raise ValueError('Package does not match the report')
    elif (folder / 'pack').exists() or report['departure']:
        raise ValueError('Unexpected package or departure in map-only draft')
    return report


def run(args):
    recipe, grid = plan(json.loads(args.recipe.read_bytes()))
    if args.action == 'plan':
        print(json.dumps(grid, indent=2))
        return 0
    base = args.recipe.resolve().parent
    workspace = DRAFTS / recipe['id']
    if recipe['id'] == 'pack':
        raise ValueError('Reserved draft id')
    if workspace.resolve() != workspace or any((workspace / name).is_symlink()
                                               for name in ('current', 'previous', 'lock.json')):
        raise ValueError('Symlinked draft workspace')
    current = workspace / 'current'
    if args.action == 'check':
        report = check(current, recipe)
        if 'corrections' in recipe and json.loads((base / recipe['corrections']).read_bytes()) != report['corrections']:
            raise ValueError('Reviewed corrections changed')
        if collect(recipe, grid, base, DRAFTS / '_sources', False)[-1] != json.loads((workspace / 'lock.json').read_bytes()):
            raise ValueError('Source inputs changed, inspect the lock')
    else:
        workspace.mkdir(parents=True, exist_ok=True)
        result = collect(recipe, grid, base, DRAFTS / '_sources', args.fetch)
        records = result[-1]
        lock = workspace / 'lock.json'
        if lock.exists() and not args.repin and json.loads(lock.read_bytes()) != records:
            raise ValueError('Sources changed. Review lock.json before --repin')
        with tempfile.TemporaryDirectory(dir=workspace, prefix='build-') as name:
            stage = Path(name)
            report = build(stage, base, recipe, grid, records, result, args.minimal)
            previous = workspace / 'previous'
            if current.exists():
                for revision in (current, previous):
                    if revision.exists() and not (revision / 'report.json').is_file():
                        raise ValueError(f'Unrecognized folder {revision.name}, refusing replacement')
                if previous.exists():
                    shutil.rmtree(previous)
                current.rename(previous)
            try:
                stage.rename(current)
            except OSError:
                if not current.exists() and previous.exists():
                    previous.rename(current)
                raise
            with tempfile.NamedTemporaryFile(dir=workspace, delete=False) as pending:
                pending.write((current / 'sources.json').read_bytes())
            Path(pending.name).replace(lock)
    print(recipe['id'], report['status'], report['version'], report['package'] or report['airport']['errors'])
    return 0 if report['package'] else 2


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['plan', 'build', 'check'])
    parser.add_argument('recipe', type=Path)
    parser.add_argument('--fetch', action='store_true', help='download missing sources')
    parser.add_argument('--repin', action='store_true', help='accept reviewed source changes')
    parser.add_argument('--minimal', action='store_true', help='omit optional building footprints')
    try:
        sys.exit(run(parser.parse_args()))
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        sys.exit(f'Draft failed: {error}')
