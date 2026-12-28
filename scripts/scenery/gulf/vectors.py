"""Offline compiler for the Al Dhafra preview, using pinned local OSM extracts.

Use the same frame and source versions for every component of the preview.
The shoreline graph is continuous before cutting. Other features are streamed
into disk-backed cell buckets and encoded one cell at a time.
"""
import argparse
from collections import Counter
import gzip
import hashlib
import json
import math
from pathlib import Path
import sys

import osmium as osm
import shapely as sh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'draft'))
from coast import resolve

ORIGIN = (25.77283193788452, 55.828838638361624)
MX, MY = 111320 * math.cos(math.radians(ORIGIN[0])), 111320
MIN_X, MIN_Z = -206848, -190464
COLS, ROWS, CELL = 103, 93, 4096
WIDTH, DEPTH = COLS * CELL, ROWS * CELL
WEST, NORTH = ORIGIN[1]+MIN_X/MX, ORIGIN[0]-MIN_Z/MY
EAST, SOUTH = WEST+WIDTH/MX, NORTH-DEPTH/MY
WINDOW = sh.box(WEST, SOUTH, EAST, NORTH)
sh.prepare(WINDOW)
CREDITS = '© OpenStreetMap contributors via Geofabrik · ODbL 1.0 · https://www.openstreetmap.org/copyright'
DEFAULT = Path('note/adhafra/vectors')
# Both Geofabrik extracts have the same replication timestamp, 25 Dec 2026.
# Removing one source can erase complete islands without opening a ring.
PINS = {
    'gcc-states': '012899963d898aa9c3dd6cff04a38ca08ca943a2e62833c9ba34a771087dffd7',
    'iran': 'bf4a716cbdaeb4c67f3664bbe2d1baf9beaa81079f7e9816810e06c18f1ad9e0',
}


def encode(obj):
    return json.dumps(obj, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def write(path, data):
    tmp = path.with_suffix(path.suffix+'.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


def source_info(path, slug):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    if h.hexdigest() != PINS[slug]:
        raise ValueError(f"{slug} revision changed. Review coverage before updating pins.")
    reader = osm.FileProcessor(path)
    return dict(name=slug, sha256=h.hexdigest(), bytes=path.stat().st_size,
                timestamp=reader.header.get('osmosis_replication_timestamp'),
                url='https://download.geofabrik.de/asia/'+slug+'.html')


def shoreline(paths, out, sources):
    """Reuse the draft resolver in north-positive metres from the NW corner."""
    lines = {}
    labels = {}
    factory = osm.geom.WKBFactory()
    for path in paths:
        reader = osm.FileProcessor(path).with_filter(osm.filter.EntityFilter(osm.osm.NODE))
        for obj in reader.with_filter(osm.filter.TagFilter(('place', 'city'), ('place', 'town'))):
            if WEST <= obj.lon <= EAST and SOUTH <= obj.lat <= NORTH:
                t = obj.tags
                name = t.get('name:en') or t.get('int_name') or t.get('name')
                if name:
                    labels[obj.id] = dict(name=name, kind=t['place'], lat=obj.lat, lon=obj.lon)
        reader = osm.FileProcessor(path).with_locations().with_filter(osm.filter.EntityFilter(osm.osm.WAY))
        for way in reader.with_filter(osm.filter.TagFilter(('natural', 'coastline'))):
            geo = sh.from_wkb(factory.create_linestring(way))
            if WINDOW.intersects(geo):
                projected = sh.transform(geo, lambda a: (a-[WEST, NORTH])*[MX, MY])
                if way.id in lines and not projected.equals_exact(lines[way.id], 0):
                    raise ValueError(f'Conflicting coast revisions for way {way.id}')
                lines[way.id] = projected
        print(path.name, len(lines), 'coastline ways so far', flush=True)
    land = resolve(list(lines.values()), sh.box(0, -DEPTH, WIDTH, 0))
    if not land.is_valid:
        raise ValueError('Invalid land polygons')
    summary = dict(columns=COLS, rows=ROWS, minX=MIN_X, minZ=MIN_Z, cell=CELL,
                   origin=ORIGIN, bounds=[SOUTH, WEST, NORTH, EAST], sources=sources,
                   credit=CREDITS, coastWays=len(lines), landKm2=round(land.area/1e6, 3),
                   places=[labels[k] for k in sorted(labels)])
    write(out/'land.wkb', sh.to_wkb(land))
    write(out/'coast.json', encode(summary))
    print('Land km²', summary['landKm2'], 'labels', len(labels), flush=True)


def parts(geom, kind):
    if geom.is_empty:
        return
    if isinstance(geom, kind):
        yield geom
    elif hasattr(geom, 'geoms'):
        for g in geom.geoms:
            yield from parts(g, kind)


def coords(ring, x, z, flip=False):
    pairs = list(ring.coords)
    if ring.geom_type == 'LinearRing' and pairs[0] == pairs[-1]:
        pairs.pop()
    return [v for a, b in pairs for v in (round(a-x, 1), round((-b if flip else b)-z, 1))]


def polygon(p, x, z, flip=False):
    return [coords(r, x, z, flip) for r in (p.exterior, *p.interiors)]


def masks(land):
    # Clip each coastal strip once, then cut only its intersecting polygons.
    for j in range(ROWS):
        z = j*CELL
        strip = sh.intersection(land, sh.box(0, -z-CELL, WIDTH, -z), grid_size=.1)
        tree = sh.STRtree(list(parts(strip, sh.Polygon)))
        for i in range(COLS):
            x = i*CELL
            tile = sh.box(x, -z-CELL, x+CELL, -z)
            subset = tree.geometries[tree.query(tile)]
            if not len(subset):
                yield i, j, 'S', []
                continue
            if len(subset) == 1 and subset[0].covers(tile):
                yield i, j, 'L', []
                continue
            sea = sh.difference(tile, sh.union_all(subset), grid_size=.1)
            if sea.area == 0:
                yield i, j, 'L', []
            elif abs(sea.area-CELL**2) < .001:
                yield i, j, 'S', []
            else:
                yield i, j, 'M', [polygon(p, x, z, True) for p in parts(sea, sh.Polygon)]


def read_layers(folder, members, i, j, data):
    path = folder / f'{i}-{j}.jsonl'
    if not path.exists():
        return
    with path.open('rb') as file:
        features = [json.loads(row) for row in file]
    # Drop a way only if its replacement relation has the same semantic role
    # in this cell. Keep roads which also serve as a polygon's boundary.
    replaced = {(way, k) for key, k, label, shape in features
                for way in members.get(key, ())}
    seen = set()
    for key, k, label, shape in features:
        if (key, k) in replaced:
            continue
        if k == 'roads':
            if len(shape) < 4:
                continue
        else:
            if len(shape[0]) < 6:
                continue
            shape = [r for r in shape if len(r) >= 6]
        if k == 'buildings':
            # Al Qasimia City Industrial 4 is tagged place=neighbourhood
            # and building=industrial on this extract. Its 4.46 km outline
            # encompasses streets and individual buildings, not one roof.
            if key == 'w1489245780':
                continue
            ring = shape[0]
            owner = tuple(sorted(zip(ring[::2], ring[1::2])))
            if owner in seen:
                continue
            seen.add(owner)
        data[k].append([label, shape])


def pack(out, sources, water_only=False):
    info = json.loads((out/'coast.json').read_bytes())
    if info['sources'] != sources:
        raise ValueError('Rebuild coast for changed sources')
    land = sh.from_wkb((out/'land.wkb').read_bytes())
    if not water_only:
        layers = json.loads((out/'layers.json').read_bytes())
        if layers['sources'] != sources:
            raise ValueError('Rebuild layers for changed sources')
        folder = out/layers['folder']
        members = json.loads((folder/'members.json').read_bytes())
    states = [[] for _ in range(ROWS)]
    present = [[] for _ in range(ROWS)]
    counts = Counter()
    for i, j, state, water in masks(land):
        states[j].append(state)
        counts[state] += 1
        data = dict(water=water, buildings=[], cover=[], roads=[])
        if not water_only:
            read_layers(folder, members, i, j, data)
        active = any(data.values())
        present[j].append('1' if active else '0')
        if active:
            for k, v in data.items():
                counts[k] += len(v)
            payload = gzip.compress(encode(data), compresslevel=5, mtime=0)
            counts['bytes'] += len(payload)
            counts['cells'] += 1
            counts['maxBytes'] = max(counts['maxBytes'], len(payload))
            write(out/f'{i}-{j}.json.gz', payload)
    info.update(states=[''.join(r) for r in states], present=[''.join(r) for r in present],
                counts=dict(counts), waterOnly=water_only)
    write(out/'index.json', encode(info))
    print(counts, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gcc', type=Path, default=Path('note/g-live/raw/gcc.osm.pbf'))
    parser.add_argument('--iran', type=Path, default=Path('note/adhafra/raw/iran.osm.pbf'))
    parser.add_argument('--output', type=Path, default=DEFAULT)
    parser.add_argument('--stage', choices=['coast', 'layers', 'pack', 'water', 'all'], default='all')
    args = parser.parse_args()
    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    paths = [args.gcc, args.iran]
    sources = [source_info(path, slug) for path, slug in zip(paths, ['gcc-states', 'iran'])]
    print(sources, flush=True)
    if args.stage in ('coast', 'all'):
        shoreline(paths, out, sources)
    if args.stage in ('layers', 'all'):
        from vector_layers import layers
        layers(paths, out, sources, sys.modules[__name__])
    if args.stage in ('pack', 'water', 'all'):
        pack(out, sources, args.stage == 'water')


if __name__ == '__main__':
    main()
