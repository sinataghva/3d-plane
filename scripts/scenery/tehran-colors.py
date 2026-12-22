"""Bake filtered land colors and roof estimates from the WorldCover crop.
Input: 2021 N35E051 RGBNIR geographic GeoTIFF covering Tehran plus 150 m.
Run after tehran-buildings.py. Pillow, NumPy, rasterio, shapely 2.
"""
import gzip
import json
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import rasterio
from rasterio.windows import from_bounds
import shapely as sh

root = Path('data/tehran')
width, height = 6720,3840
with rasterio.open(sys.argv[1]) as ds:
    assert ds.crs.to_epsg()==4326
    bands=ds.read(window=from_bounds(51.10,35.53,51.66,35.85,ds.transform),
                  out_shape=(4,height,width))
mx = 111320*math.cos(math.radians(35.675))
def pixels(p):
    return [(x*12000/mx+3360, z*12000/111320+2100) for x,z in p]

# The masks are at source resolution. A street narrower than a pixel still
# contributes to its color, so mask that pixel for the soil estimate.
mask = Image.new('L',(width,height),255)
draw = ImageDraw.Draw(mask)
merge = json.load(gzip.open(root/'buildings.gz'))
buildings=[]
def unpack(r):
    return list(zip([x/10 for x in r[::2]],[z/10 for z in r[1::2]]))
for f in json.loads((root/'map.json').read_text())['features']:
    if f['kind'] not in ('building','taxiway','runway','water','waterway','road','rail'):
        continue
    pts,holes = f['points'],f['holes']
    if f['id'] in merge['replace']:
        pts,*holes=map(unpack,merge['replace'][f['id']])
    if f['line']:
        draw.line(pixels(pts),fill=0,width=max(1,round(f.get('width',5)/8)))
    else:
        draw.polygon(pixels(pts),fill=0)
    if f['kind']=='building':
        buildings.append((f['id'],pts,holes))
for key,rings,_,_ in merge['add']:
    pts,*holes=map(unpack,rings)
    draw.polygon(pixels(pts),fill=0)
    buildings.append(('o'+str(key)+'-0',pts,holes))
del merge
r,g,b,n = bands.astype('float32')
ndvi=(n-r)/np.maximum(1,n+r)
rgb=bands[:3].transpose(1,2,0)
green=np.clip((ndvi-.15)/.31,0,1)
def smooth(a,radius):
    return np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.BoxBlur(radius)),dtype='float32')

weights=np.asarray(mask,dtype='float32')/255*(r>600)*(r<3000)
visible=smooth(weights*255,7)
vegetation=smooth(green*255,2)/255
tints=[]
for channel,balance,leaf in zip(rgb.transpose(2,0,1),(1,1.015,1.06),(80,118,63)):
    tone=255*np.clip((channel.astype('float32')-240)/3270,0,1)**.66
    soil=np.clip(tone,88,199)
    mineral=(smooth(soil*weights,7)*255+12*smooth(soil,6))/(visible+12)
    tint=mineral*balance*(1-vegetation)+(leaf+.29*(smooth(tone,1)-94))*vegetation
    tints.append(np.clip(tint,0,255).astype('uint8'))
Image.fromarray(np.stack(tints,axis=2)).resize((2048,1170),Image.Resampling.LANCZOS).save(root/'land.png')
del mask, draw, tints, visible, weights, vegetation, green
usable=(ndvi<.14)&(r>850)
# Cache a robust neighborhood median per 5 x 4 pixel block. Direct samples
# must be 5 m inside every boundary including courtyard edges.
cache={}
def sample(pts,holes):
    xy=pixels(pts)
    xs,zs=zip(*xy)
    if max(xs)-min(xs)>1.3 and max(zs)-min(zs)>1.1:
        l=max(0,int(min(xs)));u=min(width,math.ceil(max(xs)))
        t=max(0,int(min(zs)));d=min(height,math.ceil(max(zs)))
        if u-l>=2 and d-t>=2:
            poly=sh.Polygon(pts,holes).buffer(-5)
            if not poly.is_empty:
                valid=sh.contains_xy(poly,(np.arange(l,u)+.5-3360)*mx/12000,
                                      (np.arange(t,d)[:,None]+.5-2100)*111320/12000)
                values=rgb[t:d,l:u][valid & usable[t:d,l:u]]
                if len(values)>=3:return np.median(values,axis=0),True
    x=int((max(xs)+min(xs))/10)*5+2
    z=int((max(zs)+min(zs))/8)*4+2
    if (x,z) not in cache:
        window=np.s_[max(0,z-8):max(0,z+8),max(0,x-10):max(0,x+10)]
        values=rgb[window][usable[window]]
        cache[x,z]=np.median(values,axis=0) if len(values)>=12 else None
    return cache[x,z],False
direct=0
colors={}
for key,pts,holes in buildings:
    a,inside=sample(pts,holes)
    if a is None:continue
    direct+=inside
    # Bit 24 identifies a direct sample. Keep the final blend in the style
    # adapter so explicit materials and authored exceptions win.
    cr,cg,cb=np.clip(255*np.clip((a*[.93,1.02,1.19]-290)/3270,0,1)**.65,104,224).astype(int).tolist()
    colors[key]=(int(inside)<<24)+(cr<<16)+(cg<<8)+cb
(root/'roofs.gz').write_bytes(gzip.compress(json.dumps(colors,separators=(',',':')).encode(),mtime=0))
print(len(buildings),len(colors),'available,',direct,'direct')
