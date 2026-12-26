"""Offline geographic sources → map.json. No catalog, cache writes or region defaults."""
from collections import Counter
import gzip
import json
import math
from pathlib import Path
import re
import struct

import shapely as sh

if __package__ and '.' in __package__:
    from ..airfield_metadata import airfield_metadata
    from ..scenery_metadata import surface_metadata
else:
    # Also support a standalone CLI running inside scripts/scenery/draft/.
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from airfield_metadata import airfield_metadata
    from scenery_metadata import surface_metadata

KEYS = ('highway', 'railway', 'waterway', 'landuse', 'leisure', 'aeroway', 'natural', 'building', 'place')
WIDTHS = {'runway': 45, 'taxiway': 20, 'road': 6, 'rail': 3}
ROAD_WIDTHS = {'motorway': 16, 'trunk': 12, 'primary': 10, 'secondary': 8, 'tertiary': 7,
               'path': 2, 'footway': 2, 'track': 3, 'cycleway': 3}
EXTENSIONS = ('displaced_threshold', 'stopway', 'blast_pad')


def category(t):
    air = t.get('aeroway')
    if t.get('building') not in (None, 'no') or air in ('hangar', 'shelter', 'tower'):
        return 'building' if t.get('location') != 'underground' else None
    if air == 'runway':
        return 'runway'
    if air == 'aerodrome':
        return 'airfield'
    if air in ('apron', 'taxiway', 'taxilane', 'stopway', 'blast_pad'):
        return 'taxiway'
    if air == 'landing_light':
        return 'airfieldLight'
    natural, use = t.get('natural'), t.get('landuse')
    if natural == 'water' or t.get('waterway') == 'riverbank' or use in ('reservoir', 'basin'):
        return 'water'
    if t.get('waterway') in ('river', 'stream', 'canal', 'ditch', 'drain'):
        return 'waterway'
    if t.get('highway') not in (None, 'construction', 'proposed', 'abandoned', 'platform'):
        return 'road'
    if t.get('railway') in ('rail', 'tram', 'narrow_gauge', 'light_rail'):
        return 'rail'
    if natural == 'wood' or use == 'forest':
        return 'forest'
    if natural in ('sand', 'bare_rock', 'scree', 'shingle', 'beach'):
        return 'dry'
    if use in ('residential', 'industrial', 'commercial', 'retail'):
        return 'urban'
    if use in ('farmland', 'orchard', 'vineyard', 'farmyard'):
        return 'field'
    if (use in ('grass', 'meadow', 'recreation_ground', 'allotments', 'cemetery')
            or natural in ('grassland', 'scrub', 'heath')
            or t.get('leisure') in ('park', 'garden', 'pitch', 'golf_course')):
        return 'grass'
    return None


def linear(t, kind, closed):
    if t.get('area') == 'yes':
        return False
    if kind in ('road', 'rail', 'waterway', 'airfieldLight'):
        return True
    return kind in ('runway', 'taxiway') and (not closed or t.get('area') == 'no')


def read_json(path):
    with (gzip.open if path.suffix == '.gz' else open)(path, 'rt', encoding='utf8') as stream:
        return json.load(stream)


def relation_geometry(members, skipped):
    """Stitch open ways before clipping. Assign each hole only to its containing outer."""
    rings = {'outer': [], 'inner': []}
    for member in members:
        role = member.get('role') or 'outer'
        if role not in rings or member.get('type', 'way') != 'way':
            continue
        coords = coordinates(member)
        if len(coords) >= 2:
            rings[role].append(coords)
        else:
            skipped['missingMemberGeometry'] += 1
    for role, segments in rings.items():
        closed = []
        for ring in sh.get_parts(sh.line_merge(sh.MultiLineString(segments))):
            if ring.is_closed and len(ring.coords) > 3:
                closed.append(sh.Polygon(ring))
            else:
                skipped['openMemberRing'] += 1
        rings[role] = closed
    groups = [[] for _ in rings['outer']]
    for hole in rings['inner']:
        parents = [i for i, g in enumerate(rings['outer']) if g.covers(hole)]
        if parents:
            groups[min(parents, key=lambda i: rings['outer'][i].area)].append(hole.exterior)
        else:
            skipped['orphanHole'] += 1
    return sh.MultiPolygon([sh.Polygon(g.exterior, holes) for g, holes in zip(rings['outer'], groups)])


def coordinates(item):
    coords = item.get('geometry', [])
    # Never invent a connecting segment across a gap in an incomplete query.
    return [(v['lon'], v['lat']) for v in coords] if coords and all(coords) else []


def overpass(path, skipped, members, timestamps, bounds):
    raw = read_json(path)
    if raw.get('remark') or not isinstance(raw.get('elements'), list):
        raise ValueError(f'Incomplete Overpass response in {path.name}. Require out geom.')
    if raw.get('osm3s', {}).get('timestamp_osm_base'):
        timestamps.add(raw['osm3s']['timestamp_osm_base'])
    for item in raw['elements']:
        typ, ident = item['type'], item['id']
        tags = item.get('tags', {})
        if typ == 'node':
            if tags.get('place') and tags.get('name'):
                yield f'n{ident}', tags, 'place', sh.Point(item['lon'], item['lat'])
            continue
        kind = category(tags)
        if not kind:
            continue
        if typ == 'relation':
            if tags.get('type', 'multipolygon') not in ('multipolygon', 'boundary'):
                continue
            parts = item.get('members', [])
            members[f'r{ident}'] = [f"w{m['ref']}" for m in parts if m.get('ref')
                                    and m.get('type', 'way') == 'way' and m.get('role') != 'inner']
            yield f'r{ident}', tags, kind, relation_geometry(parts, skipped)
        elif typ == 'way':
            points = coordinates(item)
            if len(points) < 2:
                skipped['missingWayGeometry'] += 1
            elif linear(tags, kind, points[0] == points[-1]):
                yield f'w{ident}', tags, kind, sh.LineString(points)
            elif points[0] == points[-1] and len(points) >= 4:
                yield f'w{ident}', tags, kind, sh.Polygon(points)
            else:
                skipped['openArea'] += 1


def outside(wkb, bounds, area):
    """Cheap reject for bulk extracts, without looking up tags or building GEOS objects.

    Libosmium emits standard 2D WKB. Scan XY pairs only for simple polygons or
    lines, deferring all other encodings to GEOS. Test the envelope, never just
    the first vertex (a long way can cross the chart without a vertex in it).
    """
    if area:
        # MultiPolygon, one Polygon, one ring, then point count and XY pairs.
        if len(wkb) < 38 or struct.unpack_from('<BII BII', wkb) != (1, 6, 1, 1, 3, 1):
            return False
        offset = 22
    else:
        if len(wkb) < 25 or struct.unpack_from('<BI', wkb) != (1, 2):
            return False
        offset = 9
    west, south, east, north = bounds
    pairs = struct.iter_unpack('<dd', wkb[offset:])
    x, y = next(pairs)
    if x < west:
        return all(lon < west for lon, _ in pairs)
    if x > east:
        return all(lon > east for lon, _ in pairs)
    if y < south:
        return all(lat < south for _, lat in pairs)
    if y > north:
        return all(lat > north for _, lat in pairs)
    return False


def osm_extract(path, skipped, members, timestamps, bounds):
    """Let libosmium assemble relations and resolve node references in XML or PBF."""
    import osmium
    reader = osmium.FileProcessor(path).with_locations().with_areas()
    timestamp = reader.header.get('osmosis_replication_timestamp')
    if timestamp:
        timestamps.add(timestamp)
    factory = osmium.geom.WKBFactory()
    # Closed polygons are emitted as areas by libosmium. Filter out their
    # duplicate ways in native code before crossing into Python.
    reader.with_filter(osmium.filter.KeyFilter('place').enable_for(osmium.osm.NODE))
    reader.with_filter(osmium.filter.KeyFilter('highway', 'railway', 'waterway', 'aeroway')
                       .enable_for(osmium.osm.WAY))
    for obj in reader.with_filter(osmium.filter.KeyFilter(*KEYS)):
        if obj.is_node():
            if 'name' in obj.tags:
                yield f'n{obj.id}', dict(obj.tags), 'place', sh.Point(obj.lon, obj.lat)
            continue
        if obj.is_relation():
            if obj.tags.get('type') in ('multipolygon', 'boundary'):
                members[f'r{obj.id}'] = [f'w{m.ref}' for m in obj.members if m.type == 'w' and m.role != 'inner']
            continue
        area = obj.is_area()
        try:
            wkb = bytes.fromhex(factory.create_multipolygon(obj) if area else factory.create_linestring(obj))
        except (RuntimeError, osmium.InvalidLocationError):
            skipped['incompleteExtractGeometry'] += 1
            continue
        if outside(wkb, bounds, area):
            continue
        tags = dict(obj.tags)
        kind = category(tags)
        if kind and area != linear(tags, kind, area or obj.is_closed()):
            key = ('w' if obj.from_way() else 'r') + str(obj.orig_id()) if area else f'w{obj.id}'
            yield key, tags, kind, sh.from_wkb(wkb)


def positive(value):
    """Read positive metres, explicit feet and simple level counts. Reject ambiguous units."""
    match = re.fullmatch(r'([0-9]+(?:\.[0-9]+)?)\s*(m|ft|\')?', str(value).strip().lower())
    if match:
        n = float(match[1]) * (0.3048 if match[2] in ('ft', "'") else 1)
        if n > 0 and math.isfinite(n):
            return round(n, 2)
    return None


def attributes(tags, kind):
    props = {'kind': kind, 'name': tags.get('name', ''), **airfield_metadata(tags), **surface_metadata(tags, kind)}
    for k in ('surface', 'natural', 'leisure', 'landuse', 'runway'):
        if tags.get(k):
            props['landUse' if k == 'landuse' else k] = tags[k]
    if kind == 'building':
        height, levels = positive(tags.get('height')), positive(tags.get('building:levels'))
        props.update(height=height or ((levels or 2) * 3 + 2), heightEstimated=not height,
                     roof=tags.get('roof:shape', ''), buildingType=tags.get('building', 'yes'))
        if levels:
            props['levels'] = levels
    if kind in ('runway', 'taxiway') and tags.get('ref'):
        props['ref'] = tags['ref']
    if kind == 'rail' and not math.isfinite(props['gauge']):
        props['gauge'] = 1.435
    if kind == 'road':
        props['class'] = tags['highway']
    if kind in WIDTHS or kind == 'waterway':
        width = positive(tags.get('width'))
        default = ROAD_WIDTHS.get(tags.get('highway'), WIDTHS.get(kind, props.get('width')))
        props.update(width=width or default, widthEstimated=not width)
    return props


def components(g, target):
    if g.is_empty:
        return
    if g.geom_type == target:
        yield g
    elif hasattr(g, 'geoms'):
        for part in g.geoms:
            yield from components(part, target)


def points(ring):
    return [[round(x, 1), round(z, 1)] for x, z in ring.coords]


def unique_features(objects, skipped):
    """Preserve distinct footprints. Identical rings can have two independent OSM IDs."""
    def evidence(f):
        return (not f['heightEstimated'], 'levels' in f, bool(f['name']), f['buildingType'] != 'yes')

    features = []
    buildings = {}
    for key in sorted(objects):
        for f in objects[key]:
            if f['kind'] == 'building':
                geometry = sh.Polygon(f['points'], f['holes']).normalize().wkb
                if geometry in buildings:
                    skipped['duplicateFootprint'] += 1
                    prev = buildings[geometry]
                    if evidence(f) > evidence(features[prev]):
                        features[prev] = f
                    continue
                buildings[geometry] = len(features)
            features.append(f)
    return features


def normalize(recipe, osm_paths, buildings_path=None):
    """Return local features and a deterministic audit. The caller owns source pinning."""
    if not osm_paths:
        raise ValueError('At least one cached OSM extract is required.')
    lat, lon = recipe['origin']
    s, w, n, e = recipe['bounds']
    mx, my = 111320 * math.cos(math.radians(lat)), 111320
    margin = recipe.get('marginM', 100)
    if not math.isfinite(margin) or margin < 0:
        raise ValueError('Expected a non-negative, finite marginM.')
    window = sh.box(w-margin/mx, s-margin/my, e+margin/mx, n+margin/my)
    sh.prepare(window)
    clip = sh.box((w-lon)*mx-margin, (lat-n)*my-margin, (e-lon)*mx+margin, (lat-s)*my+margin)
    skipped, members, timestamps = Counter(), {}, set()
    objects, places = {}, {}
    conflicts = set()

    def convert(key, kind, tags, geo):
        if geo.is_empty or not window.intersects(geo):
            return []
        projected = sh.transform(geo, lambda a: (a-[lon, lat])*[mx, -my])
        if kind == 'place':
            return [dict(id=int(key[1:]), name=tags['name'], kind=tags['place'],
                         point=[round(v, 1) for v in projected.coords[0]])]
        props = attributes(tags, kind)
        if tags.get('runway') in EXTENSIONS or tags.get('aeroway') in EXTENSIONS:
            if projected.geom_type == 'LineString':
                projected = projected.buffer(props['width']/2, cap_style='flat', join_style='mitre')
            props.update(kind='taxiway')
            props.pop('ref', None)
        line = projected.geom_type == 'LineString'
        if not projected.is_valid:
            projected = sh.make_valid(projected)
            skipped['repairedGeometry'] += 1
        if not clip.covers(projected):
            projected = projected.intersection(clip)
            if kind == 'runway':
                props['clipped'] = True
        projected = sh.set_precision(projected, .1)
        parts = list(components(projected, 'LineString' if line else 'Polygon'))
        if len(parts) > 1:
            parts.sort(key=lambda g: (g.bounds, g.wkb))
        result = []
        for i, part in enumerate(parts):
            if not line and part.area < (30 if kind == 'building' else 1):
                skipped['tinyPolygon'] += 1
                continue
            result.append(dict(id=f'{key}-{i}', line=line, **props,
                               points=points(part if line else part.exterior),
                               holes=[] if line else [points(r) for r in part.interiors]))
        return result

    for path in sorted(map(Path, osm_paths)):
        reader = overpass if path.name.endswith(('.json', '.json.gz')) else osm_extract
        for key, tags, kind, geo in reader(path, skipped, members, timestamps, window.bounds):
            items = convert(key, kind, tags, geo)
            if not items:
                continue
            dest = places if kind == 'place' else objects
            if key in dest:
                skipped['duplicateId'] += 1
                if items != dest[key]:
                    conflicts.add(key)
                    # Stable preference for complete (unclipped) geometry with more vertices.
                    def score(fs):
                        return (not any(f.get('clipped') for f in fs),
                                sum(len(f.get('points', [])) for f in fs), json.dumps(fs, sort_keys=True))
                    items = max(items, dest[key], key=score)
            dest[key] = items

    for relation, ways in sorted(members.items()):
        if relation in objects:
            for way in ways:
                if way in objects and objects[way][0]['kind'] == objects[relation][0]['kind']:
                    del objects[way]
                    skipped['relationMember'] += 1
    features = unique_features(objects, skipped)
    credits = ['© OpenStreetMap contributors']
    added = 0
    if buildings_path:
        if __package__:
            from .draft_buildings import merge_buildings
        else:
            from draft_buildings import merge_buildings
        added = merge_buildings(features, Path(buildings_path), convert, skipped, read_json)
        credits.append('Overture Maps Foundation')
    properties = Counter()
    for f in features:
        for field in ('height', 'width'):
            if field in f:
                origin = 'tagged'
                if f[field+'Estimated']:
                    origin = 'levels' if field == 'height' and f.get('levels') else 'inferred'
                properties[f'{field}.{origin}'] += 1
        if f['kind'] in ('taxiway', 'runway', 'road'):
            properties['surface.tagged' if f.get('surface') else 'surface.missing'] += 1
        if f['kind'] == 'runway':
            properties['ref.tagged' if f.get('ref') else 'ref.missing'] += 1
    data = dict(bounds=recipe['bounds'], origin=recipe['origin'], landscape=recipe['landscape'],
                features=features, places=[places[k][0] for k in sorted(places)],
                source=' · '.join(credits), license='ODbL-1.0', sourceUrl='https://www.openstreetmap.org/copyright')
    if len(timestamps) == 1:
        data['timestamp'] = next(iter(timestamps))
    report = dict(features=len(features), places=len(places), counts=dict(sorted(Counter(f['kind'] for f in features).items())),
                  marginM=margin, overtureAdded=added, skipped=dict(sorted(skipped.items())), properties=dict(sorted(properties.items())),
                  timestamps=sorted(timestamps), conflicts=sorted(conflicts))
    return data, report
