"""Generate local Paris cartography and nearby building packs from the cached OSM extract."""
import gzip
import json
import math
import tempfile
from pathlib import Path

import osmium
from PIL import Image, ImageDraw
from shapely import from_wkb

from paris_buildings import underground_station

ROOT = Path('data/paris')
OUT = Path('public/paris-detail')
OUT.mkdir(parents=True, exist_ok=True)
data = json.loads((ROOT / 'map.json').read_text())
lat, lon = data['origin']
south, west, north, east = data['bounds']
mx = 111320 * math.cos(math.radians(lat))
xmin, zmin = (west - lon) * mx, (lat - north) * 111320
span = (east - west) * mx / 32
rows = math.ceil((north - south) * 111320 / span)
classes = {'motorway': 14, 'trunk': 13, 'primary': 11, 'secondary': 9, 'tertiary': 8,
           'residential': 6, 'unclassified': 5, 'living_street': 4, 'service': 3,
           'footway': 2, 'pedestrian': 4, 'path': 2, 'cycleway': 2}
palette = {'dry':'#b6a482','urban':'#aaa79a','field':'#aaa773','grass':'#74975d','forest':'#345d3f',
           'airfield':'#899e67','water':'#4b8d9b','rail':'#756e63','waterway':'#4b8d9b','taxiway':'#9b9c8b','runway':'#647078'}
area_kinds = list(palette)[:7]
line_kinds = list(palette)[7:]
factory = osmium.geom.WKBFactory()
resident = {f['id'] for f in data['features'] if f['kind']=='building'}
road_names = {}
region = {}
def tile(x,z):
    return math.floor((x-xmin)/span), math.floor((z-zmin)/span)
def cells(points):
    xs,zs=zip(*points)
    ax,az=tile(min(xs)-8,min(zs)-8); bx,bz=tile(max(xs)+8,max(zs)+8)
    return [(x,z) for z in range(max(0,az),min(rows-1,bz)+1) for x in range(max(0,ax),min(31,bx)+1)]
def coords(seq):
    return [(round((x-lon)*mx), round((lat-y)*111320)) for x,y in seq]
def number(raw, default):
    try:
        v=float((raw or '').split(';')[0].removesuffix(' m'))
        return v if math.isfinite(v) else default
    except ValueError:
        return default

with tempfile.TemporaryDirectory() as work:
    tmp=Path(work)
    handles={}
    def write(cell,record):
        if cell not in handles: handles[cell]=(tmp/f'{cell[0]}-{cell[1]}').open('a')
        print(json.dumps(record,separators=(',',':')),file=handles[cell])
        if len(handles)>160: handles.pop(next(iter(handles))).close()
    for f in data['features']:
        if f['kind'] not in palette: continue
        # Match the runtime surface filter. The Canal Saint-Martin passes
        # underground at Bastille, including its mapped water polygons.
        if f['kind'] in ('water', 'waterway') and any(
            f.get(tag, 'no') != 'no' for tag in ('tunnel', 'covered')
        ): continue
        for cell in cells(f['points']): region.setdefault(cell,[]).append(f)
    processor=osmium.FileProcessor(ROOT/'cache/ile-de-france.osm.pbf').with_locations().with_areas().with_filter(osmium.filter.KeyFilter('building','highway'))
    for obj in processor:
        if obj.is_way() and obj.tags.get('highway'):
            kind=obj.tags.get('highway').split('_link')[0]
            if kind not in classes or obj.tags.get('tunnel')=='yes' or len(obj.nodes)<2: continue
            raw=[(n.lon,n.lat) for n in obj.nodes]
            if not any(west-.01<x<east+.01 and south-.01<y<north+.01 for x,y in raw): continue
            pts=coords(raw)
            for cell in cells(pts): write(cell,['road',classes[kind],pts])
            if obj.tags.get('name'): road_names[f'w{obj.id}']=obj.tags['name']
        elif obj.is_area() and obj.tags.get('building') not in (None,'no'):
            if underground_station(obj.tags): continue
            ring=next(iter(obj.outer_rings()),None)
            if not ring: continue
            loc=ring[0].location
            if not (west-.01<loc.lon<east+.01 and south-.01<loc.lat<north+.01): continue
            for i,poly in enumerate(from_wkb(bytes.fromhex(factory.create_multipolygon(obj))).geoms):
                if poly.area*mx*111320<30: continue
                poly=poly.simplify(1/111320,preserve_topology=True)
                outer=coords(poly.exterior.coords)
                inside=[coords(h.coords) for h in poly.interiors]
                ident=('w' if obj.from_way() else 'r')+str(obj.orig_id())+'-'+str(i)
                xs,zs=zip(*outer)
                cx,cz=(min(xs)+max(xs))/2,(min(zs)+max(zs))/2
                height=round(max(3,min(250,number(obj.tags.get('height'),3*number(obj.tags.get('building:levels'),4 if abs(cx)<6000 and abs(cz)<4500 else 2)+2))))
                for cell in cells(outer):
                    extra=ident not in resident and tile(cx,cz)==cell
                    write(cell,['roof',height,outer,inside,ident if extra else ''])
    for h in handles.values(): h.close()
    print('Source extraction complete',flush=True)
    for z in range(rows):
        for x in range(32):
            cell=(x,z); x0=xmin+x*span; z0=zmin+z*span
            image=Image.new('RGB',(1024,1024),'#859467')
            draw=ImageDraw.Draw(image)
            def pixels(points): return [((px-x0)*1024/span,(pz-z0)*1024/span) for px,pz in points]
            def footprint(points,holes,color):
                if not holes: draw.polygon(pixels(points),fill=color); return
                mask=Image.new('1',image.size); pen=ImageDraw.Draw(mask)
                pen.polygon(pixels(points),fill=1)
                for hole in holes: pen.polygon(pixels(hole),fill=0)
                image.paste(color,(0,0,1024,1024),mask)
            fs=region.get(cell,[])
            for kind in area_kinds:
                for f in fs:
                    if f['kind']==kind and not f['line']: footprint(f['points'],f['holes'],palette[kind])
            p=tmp/f'{x}-{z}'
            records=[json.loads(line) for line in p.open()] if p.exists() else []
            buildings=[]
            for row in records:
                if row[0]!='roof': continue
                _,height,outer,holes,ident=row
                footprint(outer,holes,'#888a89' if height<14 else '#858a90')
                if ident: buildings.append([ident,height,outer,holes])
            for row in records:
                if row[0]=='road': draw.line(pixels(row[2]),fill='#b9b2a1' if row[1]<4 else '#c9c1ad',width=max(1,round(row[1]*1024/span)),joint='curve')
            for kind in line_kinds:
                for f in fs:
                    if f['kind']!=kind: continue
                    if f['line']: draw.line(pixels(f['points']),fill=palette[kind],width=max(1,round(f.get('width',4)*1024/span)))
                    else: footprint(f['points'],f['holes'],palette[kind])
            image.save(OUT/f'32-{x}-{z}.webp',quality=84,method=3)
            if buildings:
                raw=json.dumps(buildings,separators=(',',':')).encode()
                (OUT/f'b-{x}-{z}.gz').write_bytes(gzip.compress(raw,compresslevel=7,mtime=0))
        print('Row',z+1,'of',rows,flush=True)
    for level in (16,8):
        for z in range(math.ceil(rows*level/32)):
            for x in range(level):
                mosaic=Image.new('RGB',(1024,1024),'#859467')
                for dx in (0,1):
                    for dz in (0,1):
                        path=OUT/f'{level*2}-{2*x+dx}-{2*z+dz}.webp'
                        if path.exists():
                            with Image.open(path) as child: mosaic.paste(child.resize((512,512),Image.Resampling.LANCZOS),(512*dx,512*dz))
                mosaic.save(OUT/f'{level}-{x}-{z}.webp',quality=84,method=3)
    for f in data['features']:
        if f['kind']=='road' and not f['name']: f['name']=road_names.get(f['id'],'')
    (ROOT/'map.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False)+'\n')
    (OUT/'buildings.json').write_text(json.dumps(sorted(p.stem[2:] for p in OUT.glob('b-*.gz')),separators=(',',':')))
