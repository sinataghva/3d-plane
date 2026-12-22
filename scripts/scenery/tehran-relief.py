"""Resample the existing Terrarium cache without changing the source grid."""
import json
import math
from pathlib import Path
from PIL import Image

root = Path('data/tehran')
dem = json.loads((root/'elevation.json').read_text())
south,west,north,east = dem['bounds']
images = {}
def pixel(x,y):
    tile = (x//256,y//256)
    if tile not in images:
        images[tile]=Image.open(root/'cache'/('%d-%d.png'%tile)).convert('RGB')
    r,g,b = images[tile].getpixel((x%256,y%256))
    return r*256+g+b/256-32768

def height(lon,lat):
    scale=256*2**11
    x=(lon+180)/360*scale-.5
    y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*scale-.5
    i,j=int(x),int(y)
    u,v=x-i,y-j
    return round((1-v)*((1-u)*pixel(i,j)+u*pixel(i+1,j))+
                 v*((1-u)*pixel(i,j+1)+u*pixel(i+1,j+1)),1)

n=512
dem.update(size=n+1, values=[height(west+(east-west)*i/n,north-(north-south)*j/n)
                            for j in range(n+1) for i in range(n+1)])
assert all(-500<h<9000 for h in dem['values'])
(root/'relief.json').write_text(json.dumps(dem,separators=(',',':'))+'\n')
