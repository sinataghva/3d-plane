"""Optional Overture building overlays for isolated geographic drafts."""
import hashlib
import re

import shapely as sh


def records(path, read_json):
    """Read WGS84 Overture Buildings subsets. Avoid reading unrelated parquet columns."""
    if path.suffix in ('.parquet', '.geoparquet'):
        import pyarrow.parquet as pq
        source = pq.ParquetFile(path)
        fields = ['id', 'geometry', 'height', 'num_floors', 'class', 'is_underground', 'sources']
        names = source.schema_arrow.names
        if not {'id', 'geometry'}.issubset(names):
            raise ValueError('Overture GeoParquet requires id and geometry columns.')
        for batch in source.iter_batches(batch_size=2048, columns=[k for k in fields if k in names]):
            for row in batch.to_pylist():
                yield row['id'], row, sh.from_wkb(row['geometry'])
    else:
        source = read_json(path)
        if source.get('type') != 'FeatureCollection':
            raise ValueError('Expected an Overture GeoJSON FeatureCollection.')
        for row in source['features']:
            props = row.get('properties') or {}
            yield props.get('id') or row.get('id'), props, sh.geometry.shape(row['geometry'])


def stable_key(ident):
    if not isinstance(ident, str) or not ident:
        raise ValueError('Overture buildings require a stable source id.')
    short = ident.replace('-', '').lower()
    if not re.fullmatch('[a-f0-9]{32}', short):
        short = hashlib.sha256(ident.encode()).hexdigest()
    return f'o{int(short[:13], 16)}'


def merge_buildings(features, path, convert, skipped, read_json):
    """OSM wins source-ID or geometry conflicts, then stable ID breaks Overture ties."""
    masks, source_ids = [], set()
    for f in features:
        if f['kind'] not in ('building', 'runway', 'taxiway', 'road', 'rail', 'water', 'waterway'):
            continue
        if f['kind'] == 'building':
            source_ids.add(f['id'].split('-')[0])
        if any(f.get(k, 'no') != 'no' for k in ('bridge', 'tunnel', 'covered')):
            continue
        if f['line']:
            masks.append(sh.LineString(f['points']).buffer(f['width']/2, quad_segs=2))
        else:
            masks.append(sh.Polygon(f['points'], f['holes']))
    tree = sh.STRtree(masks)
    pending = {}
    for ident, props, geo in records(path, read_json):
        key = stable_key(ident)
        if props.get('is_underground'):
            skipped['overtureUnderground'] += 1
            continue
        if any(str(s.get('record_id')).split('@')[0] in source_ids for s in props.get('sources') or []):
            skipped['overtureOsmId'] += 1
            continue
        if geo is None or geo.geom_type not in ('Polygon', 'MultiPolygon'):
            raise ValueError(f'Expected an Overture polygon for {ident}.')
        tags = {'building': props.get('class') or 'yes', 'height': props.get('height'),
                'building:levels': props.get('num_floors')}
        for f in convert(key, 'building', tags, geo):
            f['overtureId'] = ident
            shape = sh.Polygon(f['points'], f['holes'])
            if any(overlap(shape, masks[i]) for i in tree.query(shape)):
                skipped['overtureOsmOverlap'] += 1
                continue
            if f['id'] in pending:
                if pending[f['id']][0] != f:
                    raise ValueError(f"Conflicting Overture key {f['id']}.")
                skipped['duplicateId'] += 1
            pending[f['id']] = (f, shape)
    candidates = sorted(pending.values(), key=lambda item: (item[0]['heightEstimated'], item[0]['id']))
    tree = sh.STRtree([shape for _, shape in candidates])
    accepted = set()
    for i, (f, shape) in enumerate(candidates):
        if any(j in accepted and overlap(shape, candidates[j][1]) for j in tree.query(shape)):
            skipped['overtureDuplicate'] += 1
            continue
        features.append(f)
        accepted.add(i)
    return len(accepted)


def overlap(a, b):
    # Reject meaningful incursions but allow shared edges and minor digitization noise.
    return a.intersection(b).area > 0.1 * min(a.area, b.area)
