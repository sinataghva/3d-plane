"""Bake the full Seine cut, mapped bridge cross-sections and vessel IDs.
Uses only the local Geofabrik OSM extract (ODbL, see data/paris/README.md).
"""
import json
import math
from pathlib import Path

import osmium
import shapely as geo
from shapely import affinity

data = json.loads(Path('data/paris/map.json').read_text())
lat, lon = data['origin']
s, w, n, e = data['bounds']
mx = 111320 * math.cos(math.radians(lat))
xmin, zmin = (w-lon)*mx, (lat-n)*111320
dx, dz = (e-w)*mx/256, (n-s)*111320/256

# Two unnamed reaches join Neuilly and the northwestern loop to the Seine.
sources = [f for f in data['features'] if f['kind'] == 'water' and
           (f['name'] in ('La Seine', 'La Seine - Bras de Marly')
            or f['id'] in ('r152887-0', 'w109102209-0'))]
river = geo.union_all([geo.Polygon(f['points'], f['holes']) for f in sources])
assert river.geom_type == 'Polygon' and river.is_valid
# Independently simplified banks can leave hairline gaps at relation joins.
river = geo.Polygon(river.exterior, [h for h in river.interiors if geo.Polygon(h).area > 20])
geo.prepare(river)


def polygons(shape):
    if shape.geom_type == 'Polygon':
        if shape.area > 0.001:
            yield shape
    else:
        for part in getattr(shape, 'geoms', []):
            yield from polygons(part)


def rings(polygon):
    return [[[round(x, 3), round(z, 3)] for x, z in ring.coords[:-1]]
            for ring in [polygon.exterior, *polygon.interiors]]


def terrain_cut():
    # Match the two triangles of each Three.js PlaneGeometry cell. Keep a
    # compact land remainder for rendering and fast point-in-water queries.
    for iz in range(256):
        z = zmin + iz*dz
        for ix in range(256):
            x = xmin + ix*dx
            if not river.intersects(geo.box(x, z, x+dx, z+dz)):
                continue
            a, b, c, d = (x,z), (x,z+dz), (x+dx,z+dz), (x+dx,z)
            for i, tri in enumerate([[a,b,d], [b,c,d]]):
                t = geo.Polygon(tri)
                if river.intersection(t).area > 0.001:
                    yield [(iz*256+ix)*2+i, [rings(p) for p in polygons(t.difference(river))]]


def mapped_objects():
    boats, decks, transit, tracks = [], [], [], {}
    source = Path('data/paris/cache/ile-de-france.osm.pbf')
    ways = (osmium.FileProcessor(source).with_locations()
            .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
            .with_filter(osmium.filter.KeyFilter('building', 'man_made', 'bridge')))
    for way in ways:
        # The regional rail layer deliberately excludes Métro and tramways.
        # Only take exposed, elevated ways here, never subway tunnels.
        mode = way.tags.get('railway')
        if (mode in ('rail', 'subway', 'tram', 'light_rail') and way.tags.get('bridge', 'no') != 'no'
                and way.tags.get('location') != 'underground'
                and all(way.tags.get(tag, 'no') == 'no' for tag in ('tunnel', 'covered'))
                and len(way.nodes) >= 2):
            line = geo.LineString([((p.lon-lon)*mx, (lat-p.lat)*111320) for p in way.nodes])
            if river.intersects(line):
                if mode == 'rail':
                    # The 4 m regional simplification can move the rails
                    # outside the deck on a curve. Keep the finer centreline.
                    tracks[f'w{way.id}'] = line.simplify(0.18)
                else:
                    transit.append((mode, line))
        vessel = set(way.tags.get('building', '').split(';')) & {'boat', 'riverboat', 'houseboat', 'barge', 'ship'}
        if not vessel and way.tags.get('man_made') != 'bridge':
            continue
        if not way.nodes.is_closed() or len(way.nodes) < 4:
            continue
        points = [((p.lon-lon)*mx, (lat-p.lat)*111320) for p in way.nodes]
        poly = geo.Polygon(points).buffer(0)
        if not river.intersects(poly):
            continue
        if vessel:
            boats.append(f'w{way.id}-0')
        else:
            decks.append((way.id, poly))
    return boats, decks, transit, tracks


def sections(deck):
    # Slice perpendicular to the long axis. This follows curved viaducts,
    # including the A13 at Saint-Cloud, without boxing in the entire bend.
    corners = list(deck.minimum_rotated_rectangle.exterior.coords)
    a, b = max(zip(corners, corners[1:]), key=lambda ab: math.dist(*ab))
    angle = math.atan2(b[1]-a[1], b[0]-a[0])
    flat = affinity.rotate(deck, -angle, (0,0), use_radians=True)
    lo, bottom, hi, top = flat.bounds
    count = max(4, math.ceil((hi-lo)/10))
    out = []
    for j in range(count+1):
        x = lo + (hi-lo)*min(0.98, max(0.02, j/count))
        line = flat.intersection(geo.LineString([(x,bottom-1), (x,top+1)]))
        if line.is_empty or line.length < 1:
            continue
        y = line.centroid.y
        out.append([round(x*math.cos(angle)-y*math.sin(angle), 2),
                    round(x*math.sin(angle)+y*math.cos(angle), 2),
                    round(min(55, line.length), 2)])
    return out


def crossings(decks, transit, tracks):
    roads = [(f, tracks[f['id']] if f['id'] in tracks else geo.LineString(f['points'])) for f in data['features']
             if f['kind'] in ('road', 'rail') and f['line'] and f.get('bridge','no') != 'no']
    roads = [(f, line) for f, line in roads if river.intersects(line)]
    cover = geo.union_all([poly for _, poly in decks]).buffer(3)
    # A few bridges only have centre lines in the extract.
    for f, line in roads:
        if line.intersection(river).difference(cover).length > 5:
            decks.append((f['id'], line.buffer((f.get('width') or 8)/2, cap_style='flat')))
    spans, replaced = [], set()
    for ident, deck in decks:
        if deck.area < 30:
            continue
        near = deck.buffer(2)
        paths = [(f, line) for f, line in roads if near.intersection(line).length > 2
                 and (not isinstance(ident, str) or f['id'] == ident)]
        # Keep distinct track alignments. A parallel road or a crossing
        # footpath must not turn a rail-only span into an asphalt deck.
        crossing = [(f['kind'], line) for f, line in paths]
        crossing += [(mode, line) for mode, line in transit if near.intersection(line).length > 8]
        has_tracks = any(mode != 'road' for mode, _ in crossing)
        road = any(mode == 'road' for mode, _ in crossing)
        kind = ('mixed' if road else 'rail') if has_tracks else ('road' if road else 'foot')
        # Preserve bank connections for mainline tracks. Longer Métro ways
        # can span several neighbourhoods, so clip them to the deck here.
        alignments = []
        for mode, line in crossing:
            if mode == 'road':
                continue
            portion = line if mode == 'rail' else line.intersection(near)
            for segment in geo.get_parts(portion):
                if segment.length > 1:
                    alignments.append([[round(x, 2), round(z, 2)] for x, z in segment.coords])

        for part in polygons(deck):
            path = sections(part)
            if len(path) < 2:
                continue
            spans.append([str(ident), kind, path] + ([alignments] if alignments else []))
            replaced.update(f['id'] for f, _ in paths)
    return spans, sorted(replaced)


boats, decks, transit, tracks = mapped_objects()
spans, replaced = crossings(decks, transit, tracks)
result = dict(id=data['centralSeine']['id'], ids=[f['id'] for f in sources],
              rings=rings(river), cut=list(terrain_cut()), boats=boats,
              spans=spans, replaced=replaced)
print(len(spans), 'bridge decks,', len(boats), 'vessels,', len(result['cut']), 'terrain triangles')
Path('data/paris/seine.json').write_text(json.dumps(result, separators=(',', ':'))+'\n')
