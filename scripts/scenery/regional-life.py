"""Generate local scenery supplements from existing caches. Run from repo root.
Requires shapely 2 and pyosmium. © OpenStreetMap contributors, ODbL 1.0.
"""
import gzip
import heapq
import json
import math
import random
import sys
from collections import defaultdict
from pathlib import Path

import osmium as osm
from shapely import LineString, Point, Polygon, STRtree, box, contains_xy, prepare


def routes(region, ways, xy, bounds):
    """Route along original shared node IDs. Include invisible tunnel links."""
    if region not in ('luxeuil','saint-cyr','tehran'):
        return []
    adj = defaultdict(list)
    pos = {}
    for way in ways:
        tags = way.get('tags', {})
        if tags.get('railway') != 'rail' or way['type'] != 'way':
            continue
        hidden = int(tags.get('location') == 'underground' or any(
            tags.get(k, 'no') != 'no' for k in ('tunnel', 'covered')))
        for i, g in zip(way['nodes'], way['geometry']):
            if g:
                pos[i] = xy(g['lat'], g['lon'])
        for a, b in zip(way['nodes'], way['nodes'][1:]):
            if a not in pos or b not in pos:
                continue
            length = math.dist(pos[a], pos[b])
            if not length:
                continue
            cost = length * (1.7 if tags.get('service') else 1)
            for u, v in ((a, b), (b, a)):
                adj[u].append((v, cost, hidden))
    left, top, right, bottom = bounds

    def trace(start, edge):
        queue = [(0, start, 0)]
        seen = set()
        parent = {}
        while queue:
            cost, a, prev = heapq.heappop(queue)
            if a in seen:
                continue
            seen.add(a)
            x, z = pos[a]
            outside = [x < left, z < top, x > right, z > bottom]
            if any(outside):
                if outside[edge]:
                    break
                continue
            for b, weight, hide in adj[a]:
                if b in seen:
                    continue
                if prev:
                    dot = sum((p-q)*(t-p) for p, q, t in zip(pos[a], pos[prev], pos[b]))
                    if dot < 0:
                        continue
                key = (b, a)
                if key not in parent:
                    parent[key] = (prev, hide)
                    heapq.heappush(queue, (cost+weight, b, a))
        else:
            raise ValueError('No exit')
        path = []
        while prev:
            before, hide = parent[a, prev]
            path.append([*pos[a], hide])
            a, prev = prev, before
        path.append([*pos[start], 0])
        path.reverse()
        # Terminate on the exact boundary, even when a way extends kilometres past it.
        p, q = path[-2:]
        axis = edge % 2
        t = (bounds[edge]-p[axis])/(q[axis]-p[axis])
        q[:2] = [round(u + (v-u)*t, 2) for u, v in zip(p[:2], q[:2])]
        return path

    def service(name, anchor, exit_edge, entry=None):
        for node in sorted(adj, key=lambda a: math.dist(pos[a], anchor)):
            if math.dist(pos[node], anchor) > 160:
                raise ValueError(name)
            try:
                outbound = trace(node, exit_edge)
                inbound = trace(node, entry) if entry is not None else []
            except ValueError:
                continue
            if inbound and (outbound[1][:2] == inbound[1][:2] or
                            sum((u-v)*(w-v) for u,v,w in zip(inbound[1][:2],pos[node],outbound[1][:2]))>0):
                continue
            lead = [[*p[:2], q[2]] for p,q in zip(inbound,inbound[1:])][::-1]
            path = ([[*inbound[-1][:2],0]]+lead+outbound[1:]) if lead else outbound
            stop = sum(math.dist(a[:2],b[:2]) for a,b in zip(inbound,inbound[1:]))
            print(name, pos[node], len(path), path[0], path[-1], round(stop))
            return {'id': name, 'path': path, 'stop': round(stop,2)}

    if region == 'luxeuil':
        return [service('luxeuil', (192,-2754), 3, 1)]
    if region == 'saint-cyr':
        return [service('chantiers',(3700,1644),0,2),
                service('rive-droite',(3690,33),2)]
    return [service('rah-ahan',(1645,1944),3)]


def generate(region):
    folder = Path('data',region)
    sources = json.loads((folder/'region.json').read_text())['sources']
    data = json.loads((folder/sources['map']).read_text())
    lat, lon = data['origin']
    south,west,north,east = data['bounds']
    mx = math.cos(math.radians(lat))*111320

    def xy(y,x):
        return [round((x-lon)*mx,2),round((lat-y)*111320,2)]
    bounds = xy(north,west)+xy(south,east)
    raw = json.load(gzip.open(folder/'cache/osm.json.gz'))['elements']
    services = routes(region,raw,xy,bounds)
    tags = {f['type'][0]+str(f['id']):f['tags'] for f in raw if 'tags' in f}
    del raw
    cells = defaultdict(list)
    rng = random.Random(116)
    exclusions, seeds, fixed, uses, land, buried = [], [], [], {}, {}, []
    rural = region=='luxeuil'
    arid = region=='tehran'
    rect = box(*bounds)
    for f in data['features']:
        kind, key = f['kind'], f['id'].split('-')[0]
        t = tags.get(key,{})
        if t.get('location')=='underground':
            buried.append(f['id'])
            continue
        if t.get('tunnel','no')!='no' or t.get('covered','no')!='no':
            continue
        if kind=='building':
            if 'height' in t or 'building:levels' in t:
                fixed.append(key)
            if not arid and t.get('building','yes')!='yes':
                uses[key]=t['building']
        if kind in ('grass','urban','field'):
            land[key]=t.get('leisure') or t.get('landuse','')
        if kind in ('building','rail','road','runway','taxiway','airfield','water','waterway'):
            shape = LineString(f['points']) if f['line'] else Polygon(f['points'],f['holes'])
            margin = (f.get('width',4)/2 if f['line'] else 0)+(3 if kind=='road' else 4)
            exclusions.append(shape.buffer(margin,quad_segs=2))
            if kind=='road' and (f.get('class') in ('residential','living_street','tertiary','secondary','primary')) and not f.get('bridge') and f['line']:
                # Plant at varying setbacks, leaving vehicular and pedestrian clearances.
                interval = 25 if not arid else 44
                if 'ولیعصر' in f['name'] or 'ولی‌عصر' in f['name']:
                    interval = 11
                for d in range(rng.randrange(interval),int(shape.length),interval):
                    a,b = shape.interpolate(d),shape.interpolate(d+2)
                    angle = math.atan2(b.y-a.y,b.x-a.x)
                    for sign in (-1,1):
                        if interval>11 and rng.random() < (.61 if rural else .48):
                            continue
                        k = sign*(margin+rng.uniform(1,5))
                        seeds.append((a.x-k*math.sin(angle),a.y+k*math.cos(angle),1))
            if rural and kind=='waterway' and f['line'] and f.get('waterwayType') in ('river','stream'):
                for d in range(0,int(shape.length),26):
                    a=shape.interpolate(d)
                    seeds.append((a.x+rng.uniform(-18,18),a.y+rng.uniform(-18,18),0))
            continue
        if f['line']:
            continue
        use=land.get(key)
        if kind=='forest':
            spacing = 21 if rural else 19 if arid else 17
        elif use in ('park','garden','orchard','cemetery'):
            spacing = 26 if use=='park' else 32
        else:
            continue
        poly=Polygon(f['points'],f['holes']).buffer(0).intersection(rect)
        if poly.is_empty:
            continue
        prepare(poly)
        a,b,c,d=poly.bounds
        for i in range(math.floor(a/spacing), math.ceil(c/spacing)):
            for j in range(math.floor(b/spacing), math.ceil(d/spacing)):
                x,z=(i+rng.random())*spacing,(j+rng.random())*spacing
                if contains_xy(poly,x,z):
                    seeds.append((x,z,0 if kind=='forest' else 1))

    if region=='saint-cyr':
        source=Path('data/paris/cache/ile-de-france.osm.pbf')
        surveyed = []
        for n in osm.FileProcessor(source).with_filter(osm.filter.EntityFilter(osm.osm.NODE)).with_filter(osm.filter.KeyFilter('natural')):
            if n.tags.get('natural')=='tree' and west<n.location.lon<east and south<n.location.lat<north:
                surveyed.append((*xy(n.location.lat,n.location.lon),1))
        seeds=surveyed+seeds
    block=STRtree(exclusions)
    taken=set()
    for x,z,kind in seeds:
        x,z=round(x),round(z)
        if not bounds[0]<x<bounds[2] or not bounds[1]<z<bounds[3]:
            continue
        # Reserve the reconstructed forecourt and stepped gardens.
        if arid and math.hypot(x-4910,z-9940)<53:
            continue
        k=x//8,z//8
        if k in taken or block.query(Point(x,z),predicate='intersects').size:
            continue
        taken.add(k)
        cells[f'{x//400},{z//400}'].append(x%400+400*(z%400)+160000*kind)
    result=dict(source='© OpenStreetMap contributors',license='ODbL-1.0',trees=cells,
                services=services,fixed=fixed,uses=uses,land=land,buried=buried)
    print(region,len(taken),len(cells),len(fixed),len(uses),len(buried))
    (folder/sources.get('life', 'life.json')).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')


if __name__=='__main__':
    for name in sys.argv[1:] or ('saint-cyr','luxeuil','tehran'):
        generate(name)
