"""Build the Paris flight region offline from a cached Geofabrik OSM PBF.
Run with osmium, Shapely and Pillow installed. See data/paris/README.md.
"""
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path

import osmium
from PIL import Image, ImageDraw
from shapely.errors import GEOSException
from shapely import from_wkb
from shapely.geometry import box

from paris_buildings import underground_station
from scenery_regions import BOUNDS, MAP_FILE, ORIGIN, OUTPUT, REGION

if REGION != 'paris':
    raise SystemExit('Pass the cached regional PBF path and --paris')
source = Path(sys.argv[1])
south, west, north, east = BOUNDS
lat, lon = ORIGIN
mx, my = 111320 * math.cos(math.radians(lat)), 111320
extent = box(west, south, east, north)
width = 4096
height = round(width * (north-south)*my / ((east-west)*mx))
roof_mask = Image.new('L', (width, height))
road_mask = Image.new('L', (width, height))
roofs, roads = ImageDraw.Draw(roof_mask), ImageDraw.Draw(road_mask)
factory = osmium.geom.WKBFactory()
major = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
features, places, blocks = [], [], {}
counts = Counter()
skipped = Counter()
samples = [(2.44,48.96), (2.337,48.862), (2.36,48.92), (2.13,48.76)]
inventory = [Counter() for _ in samples]

def project(x, y):
    return [round((x-lon)*mx, 1),round((lat-y)*my, 1)]

def pixels(ring):
    return [((x-west)*width/(east-west),(north-y)*height/(north-south)) for x,y in ring]

def category(t):
    air = t.get('aeroway')
    if t.get('building') not in (None, 'no'): return 'building'
    if air == 'runway': return 'runway'
    if air == 'aerodrome': return 'airfield'
    if air in ('taxiway', 'apron'): return 'taxiway'
    if t.get('natural') == 'water' or t.get('waterway') == 'riverbank': return 'water'
    if t.get('waterway') in ('river','canal','stream'): return 'waterway'
    if t.get('highway') in major | {'residential','unclassified','living_street','motorway_link','trunk_link'}: return 'road'
    if t.get('railway') == 'rail': return 'rail'
    use = t.get('landuse')
    if use == 'forest' or t.get('natural') == 'wood': return 'forest'
    if use in ('farmland','orchard'): return 'field'
    if use in ('residential','industrial','commercial','retail'): return 'urban'
    if use in ('grass','meadow') or t.get('leisure') in ('park','garden'): return 'grass'
    return None

def number(tags, key, fallback):
    try:
        n = float(tags.get(key, '').split(';')[0].removesuffix(' m'))
        return n if math.isfinite(n) else fallback
    except ValueError:
        return fallback

def add(g, t, kind, ident):
    if g.is_empty: return
    if g.geom_type.startswith('Multi') or g.geom_type == 'GeometryCollection':
        for i, sub in enumerate(g.geoms): add(sub,t,kind,f'{ident}-{i}')
        return
    line = g.geom_type == 'LineString'
    if not line and g.geom_type != 'Polygon': return
    if line and kind not in ('road','rail','waterway','runway','taxiway'): return
    x0,y0,x1,y1=g.bounds
    x,y=(x0+x1)/2,(y0+y1)/2
    area=g.area*mx*my
    counts[kind]+=1
    for (sx,sy),counter in zip(samples,inventory):
        if abs(x-sx)*mx <= 1000 and abs(y-sy)*my <= 1000: counter[kind]+=1
    # Rail tunnels would otherwise be painted into every ground tile and zoom.
    # A negative layer alone can be an open cutting or a track under a bridge.
    if kind == 'rail' and (
        t.get('location') == 'underground'
        or t.get('tunnel', 'no') != 'no'
        or t.get('covered', 'no') != 'no'
    ):
        return
    # Draw the complete urban fabric once at import. Model selected footprints in
    # 3D as well, retaining a bounded number even in dense central districts.
    h = number(t,'height',number(t,'building:levels',3 if abs(x-2.34)<.1 and abs(y-48.86)<.06 else 2)*3+2)
    if kind=='building':
        if line or area<30 or underground_station(t): return
        roofs.polygon(pixels(g.exterior.coords),fill=140)
        for hole in g.interiors: roofs.polygon(pixels(hole.coords),fill=0)
        px,pz=project(x,y)
        dense = (abs(x-2.34)<.062 and abs(y-48.86)<.031) or any(abs(x-sx)*mx<1000 and abs(y-sy)*my<1000 for sx,sy in samples)
        cell = 72 if dense else 160
        key=(cell,math.floor(px/cell),math.floor(pz/cell))
        score=min(h,100)*math.sqrt(area)
        important=t.get('aeroway') in ('terminal','hangar') or t.get('wikidata')=='Q2946'
        if not important and key in blocks and blocks[key][0]>=score: return
    if kind=='road' and line:
        if t.get('tunnel')!='yes': roads.line(pixels(g.coords),fill=175,width=1)
        if t.get('highway') not in major and not any(abs(x-sx)*mx<1000 and abs(y-sy)*my<1000 for sx,sy in samples): return
    # Small lawns define the radial forecourt at Les Invalides and the
    # terraces below Sacré-Cœur. Keep their path edges at walking-map scale.
    garden = kind == 'grass' and (
        (2.3110 < x < 2.3145 and 48.8570 < y < 48.8585) or
        (2.3410 < x < 2.3450 and 48.8838 < y < 48.8875)
    )
    if kind in ('field','urban','grass','forest') and area<2500 and not garden: return
    tolerance = 0.4 if garden else 1 if kind in ('building','taxiway','runway') else 4
    g=g.simplify(tolerance/my,preserve_topology=True)
    ring=g.coords if line else g.exterior.coords
    f=dict(id=ident,kind=kind,name='',points=[project(*p) for p in ring],holes=[],line=line)
    if not line: f['holes']=[[project(*p) for p in hole.coords] for hole in g.interiors]
    if kind in ('airfield','water','waterway','runway') or t.get('wikidata')=='Q2946': f['name']=t.get('name','')
    for tag in ('icao','aeroway','surface','bridge','tunnel','layer','ref'):
        if tag in t: f[tag]=t[tag]
    if line: f['width']=number(t,'width',{'runway':45,'taxiway':16,'road':9,'waterway':12}.get(kind,4))
    if kind=='water' and t.get('water'): f['waterType']=t['water']
    if kind=='road':
        f['class']=t.get('highway')
        if f['class']=='trunk' and t.get('name') in ('Boulevard Périphérique Extérieur', 'Boulevard Périphérique Intérieur'):
            f['name']='Boulevard périphérique'
    if kind=='building':
        f['height']=round(max(3,min(250,h)),1)
        f['buildingType']=t.get('building','yes')
        if t.get('wikidata')=='Q2946': f['palace']=True
        if not important:
            blocks[key]=(score,f)
            return
    features.append(f)

tags=('place','building','landuse','natural','leisure','waterway','highway','railway','aeroway')
processor=osmium.FileProcessor(source).with_locations().with_areas().with_filter(osmium.filter.KeyFilter(*tags))
for obj in processor:
    if obj.is_node():
        if obj.tags.get('place') not in ('city','town','village','suburb') or not obj.tags.get('name'): continue
        x,y=obj.location.lon,obj.location.lat
        if west<=x<=east and south<=y<=north:
            places.append(dict(id=obj.id,name=obj.tags['name'],kind=obj.tags['place'],point=project(x,y)))
        continue
    if obj.is_relation(): continue
    kind=category(obj.tags)
    if not kind: continue
    if obj.is_way():
        if kind not in ('road','rail','waterway','runway','taxiway') or (obj.nodes.is_closed() and kind not in ('road','rail')): continue
        if len(obj.nodes)<2: continue
        convert=factory.create_linestring
        ident='w'+str(obj.id)
    else:
        if kind in ('road','rail','waterway'): continue
        convert=factory.create_multipolygon
        ident=('w' if obj.from_way() else 'r')+str(obj.orig_id())
        # Reject distant single footprints before constructing Python geometry.
        if kind=='building':
            ring=next(iter(obj.outer_rings()),None)
            if ring is None: continue
            loc=ring[0].location
            if not (west-.002<loc.lon<east+.002 and south-.002<loc.lat<north+.002): continue
    try:
        g=from_wkb(bytes.fromhex(convert(obj)))
        x0,y0,x1,y1=g.bounds
        if x1<west or x0>east or y1<south or y0>north: continue
        if x0<west or x1>east or y0<south or y1>north:
            if not g.is_valid: g=g.buffer(0)
            g=g.intersection(extent)
        add(g,dict(obj.tags),kind,ident)
    except (osmium.InvalidLocationError, GEOSException, RuntimeError) as error:
        skipped[type(error).__name__] += 1
        continue
features.extend(f for _,f in blocks.values())
# Reproject the existing surveyed palace geometry if the French extract changes
# the tagging of the palace complex.
cached=json.loads(Path('data/saint-cyr/map.json').read_text())
slat,slon=cached['origin']
smx=111320*math.cos(math.radians(slat))
for f in cached['features']:
    if not f.get('palace'): continue
    if any(v.get('palace') for v in features): break
    def relocate(r): return [project(slon+x/smx,slat-z/my) for x,z in r]
    features.append(dict(f,points=relocate(f['points']),holes=[relocate(r) for r in f['holes']]))
features.sort(key=lambda f:(f['kind'],f['id']))
places.sort(key=lambda p:p['id'])
stamp=processor.header.get('osmosis_replication_timestamp')
data=dict(origin=ORIGIN,bounds=BOUNDS,features=features,places=places,source='© OpenStreetMap contributors',license='ODbL-1.0',sourceUrl='https://www.openstreetmap.org/copyright',timestamp=stamp)
MAP_FILE.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
# Lossless alpha lets the cartography canvas retain underlying land and water.
fabric=Image.new('RGBA',(width,height),(198,189,174,0))
fabric.putalpha(road_mask)
buildings=Image.new('RGBA',(width,height),(145,140,132,0))
buildings.putalpha(roof_mask)
fabric.alpha_composite(buildings)
fabric.save(OUTPUT/'fabric.png',optimize=True)
report=dict(source='https://download.geofabrik.de/europe/france/ile-de-france-latest.osm.pbf',sha256=hashlib.sha256(source.read_bytes()).hexdigest(),timestamp=stamp,sourceFeatures=counts,invalidGeometries=skipped,retained=Counter(f['kind'] for f in features),samples=[dict(center=[y,x],sizeMeters=2000,counts=c) for (x,y),c in zip(samples,inventory)])
(OUTPUT/'cache'/'manifest.json').write_text(json.dumps(report,indent=2)+'\n')
print(report,flush=True)
