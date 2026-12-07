"""Cut the central Seine reach out of the existing 256-square terrain grid."""
import json
import math
from pathlib import Path
from shapely.geometry import Polygon
import osmium

path=Path('data/paris/map.json')
data=json.loads(path.read_text())
river=next(f for f in data['features'] if f['id']=='r2191006-0')
for f in data['features']:
    if f['kind']=='water' and f['name']=='La Seine': f['waterType']='river'
outline=Polygon(river['points'],river['holes']).buffer(0)
lat,lon=data['origin']
s,w,n,e=data['bounds']
mx=111320*math.cos(math.radians(lat))
xmin,zmin=(w-lon)*mx,(lat-n)*111320
dx,dz=(e-w)*mx/256,(n-s)*111320/256
def rings(poly):
    return [[[round(x,3),round(z,3)] for x,z in r.coords[:-1]] for r in [poly.exterior,*poly.interiors]]
def polygons(g):
    if g.geom_type=='Polygon': return [g] if g.area>0.001 else []
    return [p for sub in getattr(g,'geoms',[]) for p in polygons(sub)]
cut=[]
for iz in range(256):
    z=zmin+iz*dz
    if z+dz<outline.bounds[1] or z>outline.bounds[3]: continue
    for ix in range(256):
        x=xmin+ix*dx
        if x+dx<outline.bounds[0] or x>outline.bounds[2]: continue
        a,b,c,d=(x,z),(x,z+dz),(x+dx,z+dz),(x+dx,z)
        for i,tri in enumerate([[a,b,d],[b,c,d]]):
            t=Polygon(tri)
            if t.intersection(outline).area<0.001:continue
            cut.append([(iz*256+ix)*2+i,[rings(p) for p in polygons(t.difference(outline))]])
trees=[]
for node in osmium.FileProcessor('data/paris/cache/ile-de-france.osm.pbf').with_filter(osmium.filter.EntityFilter(osmium.osm.NODE)).with_filter(osmium.filter.KeyFilter('natural')):
    if node.tags.get('natural')!='tree':continue
    x,y=node.location.lon,node.location.lat
    if 2.3100<x<2.3158 and 48.8585<y<48.8631:trees.append([round((x-lon)*mx,1),round((lat-y)*111320,1)])
data['esplanadeTrees']=trees
data['centralSeine']={'id':river['id'],'cut':cut}
path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
