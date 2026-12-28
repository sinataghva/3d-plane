"""Disk-backed decomposition of OSM layers. Elevation is handled separately."""
import json
import math
import time
from collections import Counter, OrderedDict
from pathlib import Path
import tempfile
import shapely as sh

from normalize import osm_extract, positive

ROAD_WIDTHS = {'motorway': 13, 'trunk': 11, 'primary': 10, 'secondary': 8, 'tertiary': 7,
               'residential': 5, 'unclassified': 5}
COVER = {'grass', 'dry', 'urban', 'field', 'forest', 'water', 'taxiway', 'runway'}


def height(tags, key, stats):
    measured = positive(tags.get('height'))
    levels = positive(tags.get('building:levels'))
    if measured:
        stats['tagged'] += 1
        value = measured
    elif levels:
        stats['levels'] += 1
        value = levels * 3.2 + 1
    else:
        stats['inferred'] += 1
        b = tags.get('building')
        phase = int(key[1:]) % 5
        if b in ('hut', 'shed', 'garage', 'garages', 'roof'):
            value = 3 + phase * .3
        elif b in ('industrial', 'warehouse', 'hangar'):
            value = 8 + phase
        elif b in ('apartments', 'commercial', 'office', 'hotel'):
            value = 12 + phase * 3
        else:
            value = 5 + phase
    return round(max(2, min(value, 900)), 1)


class Buckets:
    """Bound file handles and use a disk spool instead of a regional feature list."""
    def __init__(self, path):
        self.path = path
        self.open = OrderedDict()

    def add(self, i, j, item):
        key = (i, j)
        f = self.open.pop(key, None)
        if f is None:
            if len(self.open) >= 96:
                self.open.popitem(last=False)[1].close()
            f = (self.path/f'{i}-{j}.jsonl').open('ab', buffering=65536)
        self.open[key] = f
        f.write(json.dumps(item, separators=(',', ':'), allow_nan=False).encode()+b'\n')

    def close(self):
        for f in self.open.values():
            f.close()
        self.open.clear()


def process(path, grid, spool, stats):
    start = time.monotonic()
    skipped, members, stamps = Counter(), {}, set()
    scale = [grid.MX, -grid.MY]
    nw = [grid.WEST, grid.NORTH]
    span = grid.CELL
    for key, tags, kind, geo in osm_extract(path, skipped, members, stamps, grid.WINDOW.bounds):
        if kind == 'building':
            if tags.get('building') in ('no', 'construction') or tags.get('location') == 'underground':
                continue
            category = 'buildings'
            label = height(tags, key, stats)
        elif kind == 'road':
            road = tags['highway']
            label = ROAD_WIDTHS.get(road, 6 if road.endswith('_link') else None)
            if not label or tags.get('tunnel') == 'yes' or geo.geom_type != 'LineString':
                continue
            category = 'roads'
        elif kind in COVER:
            category = 'cover'
            label = kind
        else:
            continue
        shape = sh.transform(geo, lambda xy:(xy-nw)*scale)
        if category == 'cover' and shape.geom_type == 'LineString':
            if kind not in ('taxiway', 'runway'):
                continue
            width = positive(tags.get('width')) or (45 if kind == 'runway' else 20)
            shape = shape.buffer(width/2, cap_style='flat', join_style='mitre')
        # Repeated geometry across upstream relation boundaries is resolved
        # while packing the cell, after all area members have been read.
        if not shape.is_valid:
            shape = sh.make_valid(shape)
            stats['repaired'] += 1
        line = category == 'roads'
        cls = sh.LineString if line else sh.Polygon
        for part in grid.parts(shape, cls):
            a, b, c, d = part.bounds
            if c <= 0 or d <= 0 or a >= grid.WIDTH or b >= grid.DEPTH:
                continue
            if category == 'buildings':
                if part.area < 12:
                    stats['tinyBuilding'] += 1
                    continue
                i = min(grid.COLS-1, max(0, int((a+c)*.5/span)))
                j = min(grid.ROWS-1, max(0, int((b+d)*.5/span)))
                polygon = grid.polygon(part, span*i, span*j)
                spool.add(i, j, [key, category, label, polygon])
                stats[category] += 1
                continue
            i0, i1 = math.floor(a/span), math.floor(c/span)
            j0, j1 = math.floor(b/span), math.floor(d/span)
            for i in range(max(0, i0), min(i1+1, grid.COLS)):
                for j in range(max(0, j0), min(j1+1, grid.ROWS)):
                    x, z = span*i, span*j
                    if i0 == i1 and j0 == j1:
                        clipped = part
                    else:
                        clipped = sh.intersection(part, sh.box(x, z, x+span, z+span), grid_size=.1)
                    for g in grid.parts(clipped, cls):
                        if (g.length < .5 if line else g.area < 1):
                            continue
                        value = grid.coords(g, x, z) if line else grid.polygon(g, x, z)
                        spool.add(i, j, [key, category, label, value])
                        stats[category] += 1
        if sum(stats.get(k, 0) for k in ('buildings', 'roads', 'cover')) % 50000 == 0:
            print(path.name, round(time.monotonic()-start), dict(stats), flush=True)
    stats.update(skipped)
    return members


def layers(paths, out, sources, grid):
    stamp = out/'layers.json'
    stats = Counter()
    members = {}
    folder = Path(tempfile.mkdtemp(dir=out, prefix='cells-'))
    spool = Buckets(folder)
    by_source = []
    try:
        for path in paths:
            local = Counter()
            members.update(process(path, grid, spool, local))
            stats.update(local)
            by_source.append(dict(local))
            print(path.name, dict(local), flush=True)
    finally:
        spool.close()
    grid.write(folder/'members.json', grid.encode(members))
    grid.write(stamp, grid.encode(dict(folder=folder.name, sources=sources,
                                     counts=dict(stats), bySource=by_source)))
