"""Resolve a reviewed coastal window from OSM before cutting any terrain tiles."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import tempfile

import shapely as sh


def resolve(lines, window):
    """Directed OSM coastline keeps land on its left in east/north metres."""
    clipped = sh.get_parts(sh.intersection(lines, window))
    parts = clipped[~sh.is_empty(clipped)]
    edges = set()
    for line in parts:
        if not isinstance(line, sh.LineString):
            continue
        coords = list(line.coords)
        edges.update(zip(coords, coords[1:]))
    if not edges:
        raise ValueError('No shoreline evidence. Do not infer open water from an empty extract.')
    graph = sh.node(sh.MultiLineString([p for p in parts if isinstance(p, sh.LineString)] + [window.boundary]))
    faces, cuts, dangling, invalid = sh.polygonize_full(sh.get_parts(graph))
    if not all(g.is_empty for g in (cuts, dangling, invalid)):
        raise ValueError('Unresolved shoreline. Check missing or invalid source ways.')
    lands = []
    for polygon in faces.geoms:
        votes = set()
        for idx, ring in enumerate([polygon.exterior, *polygon.interiors]):
            inside_left = ring.is_ccw if idx == 0 else not ring.is_ccw
            pts = list(ring.coords)
            for a, b in zip(pts, pts[1:]):
                if (a, b) in edges:
                    votes.add(inside_left)
                if (b, a) in edges:
                    votes.add(not inside_left)
        if len(votes) != 1:
            raise ValueError('Inconsistent shoreline direction or missing evidence')
        if True in votes:
            lands.append(polygon)
    if abs(sum(p.area for p in faces.geoms) - window.area) > 0.1:
        raise ValueError('Incomplete coastline coverage')
    return sh.set_precision(sh.union_all(lands), 0.1)


def serialize(data):
    return json.dumps(data, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def store(output, folder, data):
    raw = serialize(data)
    key = hashlib.sha256(raw).hexdigest()
    target = output / folder / (key + '.json')
    if target.is_file() and target.read_bytes() == raw:
        return key
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as file:
        file.write(raw)
    Path(file.name).replace(target)
    return key


def encode(land, grid, output, provenance):
    """Reuse unchanged masks and sectors, replacing the root only upon success."""
    for folder in ('sectors', 'masks'):
        (output / folder).mkdir(parents=True, exist_ok=True)
    polys = sh.get_parts(land)
    tree = sh.STRtree(polys)
    counts = dict(sea=0, land=0, coast=0)
    size = 64 * grid['step']
    keys = {}
    for z in range(0, grid['rows'], 4):
        for x in range(0, grid['columns'], 4):
            entries = {}
            for j in range(z, min(z + 4, grid['rows'])):
                for i in range(x, min(x + 4, grid['columns'])):
                    cell = sh.box(i*size, -(j+1)*size, (i+1)*size, -j*size)
                    subset = polys[tree.query(cell)]
                    shape = sh.union_all(sh.intersection(subset, cell, grid_size=.1))
                    if shape.area == 0:
                        state = 'sea'
                    elif math.isclose(shape.area, size**2, abs_tol=.001, rel_tol=0):
                        state = 'land'
                    else:
                        state = 'coast'
                    counts[state] += 1
                    if state == 'coast':
                        # Tile-local decimetres, east and south. Hiding the large
                        # chart offset preserves local precision at the far edge.
                        rings = [[[[round((u-i*size)*10), round((-v-j*size)*10)] for u, v in r.coords]
                                  for r in [p.exterior, *p.interiors]]
                                 for p in sh.get_parts(sh.normalize(shape)) if isinstance(p, sh.Polygon)]
                        if not rings:
                            raise ValueError('Mixed tile lost polygon geometry')
                        state = store(output, 'masks', rings)
                    entries[str(4*(j-z)+i-x)] = state
            keys[f'{x//4},{z//4}'] = store(output, 'sectors', entries)
    header = dict(version=1, grid=grid, sectors=keys, counts=counts, source=provenance)
    with tempfile.NamedTemporaryFile(dir=output, delete=False) as file:
        file.write(serialize(header))
    Path(file.name).replace(output / 'coast.json')
    return counts


def compile_coast(source, grid, output, coverage=None):
    import osmium
    lat, lon = grid['origin']
    step = grid.get('step', 64)
    rows, cols = grid['rows'], grid['columns']
    if step != 64 or not all(type(v) is int and v > 0 for v in (rows, cols)) or rows*cols > 65536:
        raise ValueError('Expected 64 m step and a bounded 1–65,536 cell window')
    grid = {k: grid[k] for k in ('origin', 'minX', 'minZ', 'columns', 'rows')} | {'step': step,
            'coverage': coverage or grid.get('coverage')}
    if not grid['coverage']:
        raise ValueError('Provide a reviewed coverage extent S W N E')
    s, w, n, e = grid['coverage']
    mx, my = 111320 * math.cos(math.radians(lat)), 111320
    a, b = grid['minX'], grid['minZ']
    width, height = cols*64*step, rows*64*step
    left, top = lon+a/mx, lat-b/my
    right, bottom = lon+(a+width)/mx, lat-(b+height)/my
    if not (-90 <= s <= bottom < top <= n <= 90 and -180 <= w <= left < right <= e <= 180):
        raise ValueError('Requested tiles outside reviewed coverage')
    bounds = sh.box(left,bottom,right,top)
    sh.prepare(bounds)
    reader = osmium.FileProcessor(source).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(
        osmium.filter.TagFilter(('natural','coastline')))
    timestamp = reader.header.get('osmosis_replication_timestamp')
    factory = osmium.geom.WKBFactory()
    lines = []
    for obj in reader:
        # A missing way member might cross the window. Fail closed.
        geom = sh.from_wkb(factory.create_linestring(obj))
        if bounds.intersects(geom):
            lines.append(sh.transform(geom, lambda xy: (xy-[lon,lat])*[mx,my]-[a,-b]))
    land = resolve(lines, sh.box(0, -height, width, 0))
    sha = hashlib.sha256()
    with Path(source).open('rb') as f:
        for chunk in iter(lambda: f.read(1024*1024), b''):
            sha.update(chunk)
    return encode(land, grid, Path(output), dict(timestamp=timestamp, sha256=sha.hexdigest(),
                  credit='© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright'))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--grid', type=Path, required=True)
    cli.add_argument('--source', type=Path, required=True)
    cli.add_argument('--output', type=Path, required=True)
    cli.add_argument('--coverage', type=float, nargs=4)
    args = cli.parse_args()
    print(compile_coast(args.source, json.loads(args.grid.read_bytes()), args.output, args.coverage))
