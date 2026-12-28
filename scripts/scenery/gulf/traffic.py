"""Rejoin highway permissions to the existing Gulf ground-page feature IDs.

Run after the vector and chart compilers, before shipping a new chart. Traffic
reuses the streamed polylines. Only directions for verified segments are saved.
"""
import gzip
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import osmium as osm
import shapely as sh

import vectors as grid
from vector_layers import ROAD_WIDTHS


def direction(tags):
    if (tags.get('tunnel', 'no') != 'no' or tags.get('bridge', 'no') != 'no'
            or tags.get('covered', 'no') != 'no' or tags.get('layer', '0') != '0'
            or tags.get('location') == 'underground' or tags.get('area') == 'yes'
            or any(tags.get(k) in ('no', 'private', 'military', 'emergency')
                   for k in ('access', 'motor_vehicle', 'motorcar', 'vehicle'))):
        return 0
    default = 'yes' if tags['highway'] == 'motorway' or tags.get('junction') == 'roundabout' else 'no'
    return {'yes': 1, '1': 1, 'true': 1, 'no': 2, '-1': 3}.get(tags.get('oneway', default), 0)


def segments(path, cells):
    factory = osm.geom.WKBFactory()
    reader = osm.FileProcessor(path).with_locations().with_filter(osm.filter.EntityFilter(osm.osm.WAY))
    tags = [('highway', k) for k in ('motorway', 'trunk', 'primary')]
    for way in reader.with_filter(osm.filter.TagFilter(*tags)):
        try:
            geo = sh.from_wkb(factory.create_linestring(way))
        except (RuntimeError, osm.InvalidLocationError):
            continue
        if not grid.WINDOW.intersects(geo):
            continue
        mode = direction(way.tags)
        width = ROAD_WIDTHS[way.tags['highway']]
        shape = sh.transform(geo, lambda xy: (xy-[grid.WEST, grid.NORTH])*[grid.MX, -grid.MY])
        # Exact same tile boundaries and decimetre rounding as vector_layers.
        a, b, c, d = (math.floor(n/grid.CELL) for n in shape.bounds)
        for i in range(max(0, a), min(c+1, grid.COLS)):
            for j in range(max(0, b), min(d+1, grid.ROWS)):
                x, z = i * grid.CELL, j * grid.CELL
                cell = cells[i, j]
                clipped = shape if a == c and b == d else sh.intersection(
                    shape, sh.box(x, z, x+grid.CELL, z+grid.CELL), grid_size=.1)
                for line in grid.parts(clipped, sh.LineString):
                    key = width, tuple(grid.coords(line, x, z))
                    # Omit ambiguous coincident sources.
                    cell[key] = mode if cell.get(key, mode) == mode else 0


def main():
    root = Path('data/gulf')
    base = grid.DEFAULT
    index = json.loads((base/'index.json').read_bytes())
    version = json.loads((root/'region.json').read_bytes())['delivery']['version']
    sources = [('gcc-states', 'note/g-live/raw/gcc.osm.pbf'), ('iran', 'note/adhafra/raw/iran.osm.pbf')]
    cells = defaultdict(dict)
    for (name, path), source in zip(sources, index['sources']):
        if grid.source_info(Path(path), name) != source:
            raise ValueError('Mismatched vector cache')
        segments(Path(path), cells)
    airport = next(f for f in json.loads((root/'map.json').read_bytes())['features']
                   if f['kind'] == 'airfield' and f.get('icao') == 'OMAM')
    zone = sh.Polygon(airport['points']).buffer(150)
    sh.prepare(zone)
    # A sorted list of (feature offset, direction) pairs per 4096 m cell.
    # Feature IDs use the same order as tiles.mjs, including water and cover.
    lanes, counts = {}, Counter()
    for (i, j), cell in sorted(cells.items()):
        file = base / f'{i}-{j}.json.gz'
        if not file.exists():
            continue
        data = json.loads(gzip.decompress(file.read_bytes()))
        water = 1 if index['states'][j][i] == 'S' else len(data['water'])
        offset = water + len(data['cover'])
        key = str(j*grid.COLS + i)
        for n, (width, points) in enumerate(data['roads'], offset):
            if width < 10:
                continue
            mode = cell.get((width, tuple(points)))
            if not mode:
                counts['unmatched' if mode is None else 'excluded'] += 1
                continue
            origin = grid.MIN_X+i*grid.CELL, grid.MIN_Z+j*grid.CELL
            if zone.intersects(sh.LineString([(x+origin[0], z+origin[1])
                                              for x, z in zip(points[::2], points[1::2])])):
                counts['airfield'] += 1
                continue
            counts[mode] += 1
            lanes.setdefault(key, []).append(4*n+mode)
    payload = dict(version=version, credit=grid.CREDITS, lanes=lanes)
    grid.write(root/'traffic.json', grid.encode(payload) + b'\n')
    print(counts, len(lanes), 'cells')


if __name__ == '__main__':
    main()
