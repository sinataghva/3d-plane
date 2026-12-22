"""Reconcile Overture Buildings 2026-11-18.0 against the cached Tehran map.

Run from repository root with the pinned regional GeoParquet subset and a
private audit directory. Requires pyarrow, numpy and shapely 2. See data/tehran.
"""
import csv
import gzip
import hashlib
import json
import math
from collections import Counter
from pathlib import Path
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely as sh
from shapely import affinity

ROOT = Path('data/tehran')
source, audit = map(Path, sys.argv[1:])
audit.mkdir(exist_ok=True, parents=True)
assert hashlib.sha256(source.read_bytes()).hexdigest() == 'cd03595ed1cf81f283b759d5bf9ff49cff757e8752bf9d48bbac67c36f3d03e2'
features = json.loads((ROOT/'map.json').read_text())['features']
life = json.loads((ROOT/'life.json').read_text())
raw = json.load(gzip.open(ROOT/'cache/osm.json.gz'))['elements']
platforms, paths = set(), set()
for element in raw:
    tags = element.get('tags', {})
    key = element['type'][0] + str(element['id'])
    if tags.get('public_transport') == 'platform' and tags.get('bus') == 'yes':
        platforms.add(key)
    if (tags.get('highway') in ('path','footway') and tags.get('area','no') == 'no'
            and not tags.get('area:highway')):
        paths.add(key)
del raw
buildings = {f['id']:f for f in features if f['kind']=='building'}
sources = {key.split('-')[0] for key in buildings}
platforms &= sources
assert len(platforms)==12
(ROOT/'bus-platforms.json').write_text(json.dumps(sorted(platforms))+'\n')
print('Platforms', sorted(platforms),flush=True)

def polygon(f):
    return sh.Polygon(f['points'], f['holes']).buffer(0)

def pack(g):
    return [np.rint(np.asarray(ring.coords)*10).astype(int).flatten().tolist()
            for ring in [g.exterior, *g.interiors]]

def spatial_mask():
    walls, roads, lines, forest, pitches = [], [], [], [], []
    for f in features:
        k = f['kind']
        if k not in ('airfield','water','waterway','rail','runway','taxiway','road','forest','grass'):
            continue
        if any(f.get(t,'no')!='no' for t in ('tunnel','bridge','covered')):
            continue
        key = f['id'].split('-')[0]
        if k=='grass' and life['land'].get(key) not in ('pitch','cemetery'):
            continue
        if f['line'] or (k=='road' and key in paths):
            line = sh.LineString(f['points'])
            if k=='road':
                lines.append(line)
            g = line.buffer(f.get('width',6)/2,quad_segs=4)
        else:
            g = polygon(f)
        if k=='road':
            roads.append(g)
        elif k=='forest':
            forest.append(g)
        else:
            walls.append(g)
    for v in json.loads((ROOT/'sports.json').read_text()):
        def project(ring):
            l = sh.LineString(ring)
            return affinity.translate(affinity.rotate(l,-v['angle'],(0,0),use_radians=True),v['x'],v['z'])
        if v['pitch']:
            for p in v['pitch']['ground']:
                pitches.append(sh.Polygon(project(p[0])).buffer(0))
        for t in v['tracks']:
            pitches.append(project(t).buffer(2))
        for stand in v['stands']:
            for p in stand['shape']:
                pitches.append(sh.Polygon(project(p[0])).buffer(0))
    walls.extend(pitches)
    # Actual authored tower cores and custom stadium bowl.
    walls.extend([sh.Point(-425,-7775).buffer(14),sh.Point(-9442,-5515).buffer(122)])
    return [sh.STRtree(a) for a in [walls, roads, lines, forest, pitches]]

walls, roads, centers, woods, sports = spatial_mask()
d = pq.read_table(source)
src = d['sources'].combine_chunks()
assert np.all(np.diff(src.offsets.to_numpy())==1)
records = src.values.field('record_id').to_pylist()
confidence = src.values.field('confidence').to_pylist()
ids = d['id'].to_pylist()
shapes = sh.transform(sh.from_wkb(d['geometry'].to_numpy()),lambda a:
                      (a-[51.38,35.675])*[111320*math.cos(math.radians(35.675)),-111320])
bounds = sh.box(-.28*111320*math.cos(math.radians(35.675)),-19481,.28*111320*math.cos(math.radians(35.675)),16141.4)
anchors = sh.centroid(shapes)
inside = sh.intersects(bounds, shapes)
underground = d['is_underground'].to_pylist()
heights, floors = [d[k].to_pylist() for k in ('height','num_floors')]
parts = d['has_parts'].to_pylist()
base = d['min_height'].to_pylist()
classes = d['class'].to_pylist()
del d, src
by_osm = {k.split('@')[0]:i for i,k in enumerate(records) if k}
assert len(sources & by_osm.keys())==71113
# Preserve precise airfield, relation and named/curated geometry, old IDs
# and tags. Substitute only high-overlap, one-to-one ordinary geometry.
legacy = [polygon(f) for f in buildings.values()]
legacy_tree = sh.STRtree(legacy)
overrides = {}
reasons = Counter()
with (audit/'matches.csv').open('w') as stream:
    writer = csv.writer(stream)
    writer.writerow(['id','overture','decision','iou'])
    for j,(key,f) in enumerate(buildings.items()):
        short = key.split('-')[0]
        i = by_osm.get(short)
        reason, iou = 'unmatched', 0
        if i is not None:
            a,b = legacy[j],shapes[i]
            overlap = a.intersection(b).area
            iou = overlap/max(1,a.area+b.area-overlap)
            reason = 'preserve'
            if short in platforms:
                reason = 'transit'
            elif (iou>=.98 and short.startswith('w') and not f.get('aeroway')
                  and not f.get('palace') and not f.get('name') and not parts[i]
                  and not base[i] and not underground[i] and b.geom_type=='Polygon'
                  and a.geom_type=='Polygon' and not a.interiors and not b.interiors
                  and b.area>=20 and not walls.query(a,predicate='intersects').size):
                g = sh.set_precision(b.simplify(.35),.1)
                if (g.geom_type=='Polygon' and g.is_valid and not g.is_empty
                        and abs(g.area/a.area-1)<.02):
                    if g.equals(a):
                        reason = 'equivalent'
                    elif (not roads.query(g,predicate='intersects').size and
                          all(t==j for t in legacy_tree.query(g,predicate='intersects'))):
                        overrides[key] = pack(g)
                        legacy[j] = g
                        reason = 'updated'
        reasons[reason]+=1
        writer.writerow([key,ids[i] if i is not None else '',reason,round(iou,5)])
print('Matched',reasons,flush=True)
# Reject new conflicts from simultaneous geometry changes.
check = sh.STRtree(legacy)
for j,key in enumerate(buildings):
    if key in overrides and any(i!=j for i in check.query(legacy[j],predicate='intersects')):
        del overrides[key]
        legacy[j] = polygon(buildings[key])
legacy_tree = sh.STRtree(legacy)
areas = sh.area(shapes)
# Order larger detections first. Break ties deterministically.
order = np.lexsort((np.asarray(ids),-areas))
accepted, counts, used = [], Counter(), set()
index = sh.STRtree(shapes)
seen = {}
tower = sh.Point(-3795,-2754)
flags = Counter()
def consider(i):
    g = shapes[i]
    if not inside[i]: return 'outside'
    if records[i] and records[i].split('@')[0] in sources: return 'matched'
    if underground[i] or base[i] or parts[i]: return 'vertical review'
    if areas[i]<20: return 'area'
    if areas[i]>3500 or g.geom_type!='Polygon': return 'large or multipart'
    if g.area/g.length<1.10: return 'thin'
    if g.intersects(tower) or walls.query(g,predicate='intersects').size: return 'protected'
    if centers.query(g,predicate='intersects').size: return 'centerline'
    trimmed = False
    for tree,limit,label in [(legacy_tree,.01,'existing'),(roads,.20,'road')]:
        hits = tree.query(g,predicate='intersects')
        if len(hits):
            cutter = sh.union_all(tree.geometries[hits])
            frac = g.intersection(cutter).area/areas[i]
            metrics[label] = round(frac,5)
            if frac>limit: return label
            g = g.difference(cutter.buffer(.12,join_style='mitre'))
            trimmed = True
            if g.is_empty or g.geom_type!='Polygon': return 'split'
    # Never simplify through a street, another roof or a courtyard.
    for tolerance in (.45,0):
        q = sh.set_precision(g.simplify(tolerance) if tolerance else g,.1)
        if (q.is_empty or q.geom_type!='Polygon' or not q.is_valid or q.area<20
            or q.area/q.length<1.10 or len(q.interiors)!=len(g.interiors)
            or abs(q.area/g.area-1)>.05): continue
        if any(t.query(q,predicate='intersects').size for t in (roads,walls,legacy_tree)): continue
        if any(j in used and seen[j].intersects(q) for j in index.query(sh.box(*sh.bounds(q)+[-1,-1,1,1]))): continue
        uid = int(ids[i].replace('-','')[:13],16)
        known = heights[i] or (floors[i] or 0)*3.2
        if known and not 2<=known<=450: return 'height review'
        accepted.append([uid,pack(q),round(known,2),classes[i] or ''])
        used.add(i)
        seen[i] = q
        metrics['wood'] = int(bool(woods.query(q,predicate='intersects').size))
        metrics['net'] = round(q.area,2)
        flags['wood']+=metrics['wood']
        return 'trim' if trimmed else 'add'
    return 'fragment or conflict'

with gzip.open(audit/'decisions.csv.gz','wt') as stream:
    writer = csv.writer(stream)
    writer.writerow(['id','osm','confidence','x','z','area','decision','road','existing','wood','net'])
    x,z = sh.get_x(anchors),sh.get_y(anchors)
    for n,i in enumerate(order):
        metrics = {}
        decision = consider(i)
        counts[decision]+=1
        writer.writerow([ids[i],records[i],confidence[i],round(x[i],1),round(z[i],1),
                         round(areas[i],2),decision,*[metrics.get(k,'') for k in ('road','existing','wood','net')]])
        if n%50000==0:print(n,counts,flush=True)
assert len({r[0] for r in accepted})==len(accepted)
print('Final',counts,flags,len(overrides),flush=True)
def write(name,data):
    (ROOT/name).write_bytes(gzip.compress(json.dumps(data,separators=(',',':')).encode(),compresslevel=6,mtime=0))
write('buildings.gz',dict(release='2026-11-18.0',replace=overrides,add=accepted))
trees = {}
blocks = sh.STRtree(legacy+list(seen.values())+list(sports.geometries))
for key,cell in life['trees'].items():
    a,b = map(int,key.split(','))
    t = np.asarray(cell)
    p = sh.points(a*400+t%400,b*400+t%160000//400)
    remove = set(blocks.query(p,predicate='dwithin',distance=1.5)[0])
    if remove: trees[key] = [v for i,v in enumerate(cell) if i not in remove]
write('tree-cells.gz',trees)
print('Tree cells',len(trees))
