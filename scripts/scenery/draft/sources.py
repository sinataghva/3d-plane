"""Plan a metric chart and pin its inputs. Network access is opt-in."""
import datetime
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
DRAFTS = ROOT / 'note' / 'region-drafts'
OSM = '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright'
DEM = 'Mapzen Terrain Tiles / Tilezen · see terrain-attribution.md'


def encode(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def tile(lon, lat, zoom):
    return ((lon+180)/360*2**zoom,
            (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**zoom)


def numbers(values, count):
    return (isinstance(values, list) and len(values) == count and
            all(type(v) in (float, int) and math.isfinite(v) for v in values))


def plan(spec):
    recipe = dict(spec)
    required = {'schema', 'id', 'icao', 'airport', 'bounds', 'spacingM', 'landscape', 'osm', 'zoom'}
    extra = set(recipe) - required - {'marginM', 'origin', 'departure', 'airfieldId',
                                      'buildings', 'tileCache', 'corrections', 'snapshot'}
    if extra or required - set(recipe):
        raise ValueError(f'Unexpected keys {sorted(extra)}, missing {sorted(required - set(recipe))}')
    if type(recipe['schema']) is not int or recipe['schema'] != 1 or not re.fullmatch('[a-z0-9]+(-[a-z0-9]+)*', recipe['id']):
        raise ValueError('Invalid draft id or schema')
    if not re.fullmatch('[A-Z0-9]{4}', recipe['icao']) or not recipe['airport'].strip():
        raise ValueError('Expected an ICAO code and airport name')
    if recipe['landscape'] not in ('temperate', 'arid'):
        raise ValueError('Choose arid or temperate landscape')
    if not numbers(recipe['bounds'], 4):
        raise ValueError('Expected bounds [south, west, north, east]')
    s, w, n, e = recipe['bounds']
    if not (-85 <= s < n <= 85 and -180 <= w < e < 180):
        raise ValueError('Invalid geographic bounds, split charts crossing the antimeridian')
    center = recipe.setdefault('origin', [round((s+n)/2, 10), round((w+e)/2, 10)])
    if not numbers(center, 2) or not (s <= center[0] <= n and w <= center[1] <= e):
        raise ValueError('Expected origin [latitude, longitude] in chart')
    scale = 111320 * math.cos(math.radians(center[0]))
    span = [(e-w)*scale, (n-s)*111320]
    spacing, zoom = recipe['spacingM'], recipe['zoom']
    margin = recipe.setdefault('marginM', 100)
    if not numbers([spacing, margin], 2) or spacing <= 0 or not 0 <= margin <= 5000:
        raise ValueError('Invalid spacing or margin')
    if type(zoom) is not int or not 1 <= zoom <= 15:
        raise ValueError('Invalid Terrarium zoom')
    size = next((k for k in (129, 257, 513) if max(span) <= (k-1)*spacing), None)
    if not size or max(span) > 100000:
        raise ValueError('Split into adjacent charts, maximum 512 intervals and 100 km per chart')
    x0, y0 = tile(w, n, zoom)
    x1, y1 = tile(e, s, zoom)
    if (int(x1)-int(x0)+1)*(int(y1)-int(y0)+1) > 256:
        raise ValueError('More than 256 elevation tiles, split the chart or reduce zoom')
    tiles = [[x, y] for x in range(int(x0), int(x1)+1) for y in range(int(y0), int(y1)+1)]
    osm = recipe['osm']
    if isinstance(osm, dict) and set(osm) == {'manifest'} and isinstance(osm['manifest'], str):
        osm = []
    elif osm == 'overpass':
        if not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', recipe.get('snapshot', '')):
            raise ValueError('Overpass requires a UTC snapshot')
    elif not isinstance(osm, list) or not osm:
        raise ValueError('Provide OSM extracts or overpass')
    for src in ([] if osm == 'overpass' else osm) + ([recipe['buildings']] if 'buildings' in recipe else []):
        if not isinstance(src, dict) or set(src) - {'url', 'file', 'release', 'credit', 'sha256', 'retrieved'}:
            raise ValueError('Invalid source descriptor')
        if bool(src.get('url')) == bool(src.get('file')) or not src.get('release'):
            raise ValueError('Provide a source release and either file or url')
        if 'url' in src:
            u = urlsplit(src['url'])
            if u.scheme != 'https' or not u.hostname or u.username or u.query or u.fragment:
                raise ValueError('Only public, credential-free HTTPS URLs are accepted')
    if 'buildings' in recipe and not recipe['buildings'].get('credit'):
        raise ValueError('Supply building attribution')
    return recipe, dict(size=size, spanM=span, stepM=[v/(size-1) for v in span],
                        sourceSpacingM=scale*360/(256*2**zoom), tiles=tiles,
                        coverage=[s-margin/111320, w-margin/scale, n+margin/111320, e+margin/scale])


def queries(recipe, grid):
    s, w, n, e = grid['coverage']
    nx, ny = [math.ceil(d/8000) for d in grid['spanM']]
    if nx*ny > 16:
        raise ValueError('Use a regional PBF for larger queries')
    for i in range(nx):
        for j in range(ny):
            bbox = ','.join(f'{v:.8f}' for v in (s+(n-s)*j/ny, w+(e-w)*i/nx,
                                                  s+(n-s)*(j+1)/ny, w+(e-w)*(i+1)/nx))
            yield (f'[out:json][timeout:120][date:"{recipe["snapshot"]}"][bbox:{bbox}];'
                   '(way[~"^(highway|aeroway|building|waterway|landuse|natural|railway|leisure|sport)$"~"."];'
                   'relation[type=multipolygon];node[place];);out geom;')


def acquire(src, base, cache, fetch):
    if 'file' in src:
        path = (base / src['file']).resolve()
        acquired = src.get('retrieved')  # Do not infer a retrieval date from the local file mtime.
    else:
        key = hashlib.sha256(encode(src).encode()).hexdigest()
        folder = cache / key
        if folder.is_symlink() or cache.is_symlink():
            raise ValueError('Symlinked source cache')
        path = folder / ('osm.json' if 'query' in src else Path(urlsplit(src['url']).path).name)
        if not path.exists():
            if not fetch:
                raise ValueError(f'Offline cache miss for {src["url"]} ({key}), use --fetch')
            cache.mkdir(parents=True, exist_ok=True)
            data = urlencode({'data': src['query']}).encode() if 'query' in src else None
            req = Request(src['url'], data=data, headers={'User-Agent': 'OpenSkies/1.0 scenery importer'})
            with tempfile.TemporaryDirectory(dir=cache) as tmp:
                stage = Path(tmp) / 'source'
                stage.mkdir()
                target = stage / path.name
                with urlopen(req, timeout=180) as stream, target.open('wb') as out:
                    shutil.copyfileobj(stream, out)
                if data:
                    obj = json.loads(target.read_bytes())
                    if 'remark' in obj or not isinstance(obj.get('elements'), list):
                        raise ValueError('Incomplete Overpass response')
                if target.suffix == '.png':
                    with Image.open(target) as im:
                        im.verify()
                sha = digest(target)
                if not target.stat().st_size or src.get('sha256', sha) != sha:
                    raise ValueError('Source empty or checksum mismatch')
                (stage / 'receipt.json').write_text(encode(dict(sha256=sha, retrieved=str(datetime.date.today()))))
                stage.rename(folder)
        receipt = json.loads((folder / 'receipt.json').read_text())
        acquired = receipt['retrieved']
    if not path.is_file() or not path.stat().st_size:
        raise ValueError(f'Missing required source {path.name}')
    sha = digest(path)
    if src.get('sha256', sha) != sha or ('file' not in src and receipt['sha256'] != sha):
        raise ValueError(f'Checksum mismatch for {path.name}')
    if 'contentSha256' in src:
        with gzip.open(path) as f:
            if hashlib.sha256(f.read()).hexdigest() != src['contentSha256']:
                raise ValueError(f'Layer manifest mismatch for {path.name}')
    return path, dict(src, sha256=sha, bytes=path.stat().st_size, retrieved=acquired)


def collect(recipe, grid, base, cache, fetch):
    records, paths, tiles = [], [], {}
    def get(role, src, credit):
        path, entry = acquire(src, base, cache, fetch)
        records.append(dict(entry, role=role, credit=src.get('credit') or credit))
        return path

    sources = recipe['osm']
    if isinstance(sources, dict):
        manifest = Path(sources['manifest'])
        sources = [dict(file=str(manifest.parent / row['file']), release=row['snapshot'],
                        contentSha256=row['sha256'], query=row['query'])
                   for row in json.loads((base / manifest).read_bytes())]
        if not sources:
            raise ValueError('Empty layer manifest')
    if sources == 'overpass':
        sources = [dict(url='https://overpass-api.de/api/interpreter', release=recipe['snapshot'], query=q)
                   for q in queries(recipe, grid)]
    for src in sorted(sources, key=encode):
        paths.append(get('osm', src, OSM))
    buildings = get('buildings', recipe['buildings'], '') if 'buildings' in recipe else None
    zoom = recipe['zoom']
    for x, y in grid['tiles']:
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png'
        src = dict(url=url, release=f'terrarium/{zoom}/{x}/{y}')
        if 'tileCache' in recipe:
            file = Path(recipe['tileCache']) / f'{x}-{y}.png'
            if (base / file).exists():
                src['file'] = str(file)
        tiles[x, y] = get('terrain', src, DEM)
    return paths, buildings, tiles, records


def elevation(recipe, grid, tiles):
    s, w, n, e = recipe['bounds']
    images = {}
    for key, path in tiles.items():
        with Image.open(path) as im:
            if im.size != (256, 256) or im.mode != 'RGB':
                raise ValueError(f'Invalid Terrarium tile {key}')
            images[key] = im.copy()
    size = grid['size']
    values = []
    for j in range(size):
        for i in range(size):
            x, y = tile(w+(e-w)*i/(size-1), n-(n-s)*j/(size-1), recipe['zoom'])
            r, g, b = images[int(x), int(y)].getpixel((int(x*256)%256, int(y*256)%256))
            values.append(round(r*256+g+b/256-32768, 1))
    if min(values) < -500 or max(values) > 9000:
        raise ValueError('Elevation out of range')
    return dict(bounds=recipe['bounds'], size=size, values=values, source=DEM)
