"""Export local OSM streets in the regional projection for the offline mesh builder."""
import json
import math
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import osmium
from shapely.geometry import LineString

root = Path('data/paris')
data = json.loads((root / 'map.json').read_text())
south, west, north, east = data['bounds']
lat, lon = data['origin']
mx, my = 111320 * math.cos(math.radians(lat)), 111320
resident = {f['id'].split('-')[0] for f in data['features'] if f['kind'] == 'road'}
widths = {'residential': 6, 'unclassified': 5, 'living_street': 4, 'service': 3,
          'pedestrian': 4, 'footway': 1.8, 'steps': 2.8, 'path': 1.6, 'cycleway': 2,
          'motorway_link': 7, 'trunk_link': 7, 'primary_link': 6, 'secondary_link': 6,
          'tertiary_link': 5}
walks = {'pedestrian', 'footway', 'steps', 'path', 'cycleway'}
xmin, zmin = (west-lon)*mx, (lat-north)*my
sx, sz = (east-west)*mx/32, (north-south)*my/32
counts = Counter()

with tempfile.TemporaryDirectory() as work:
    files = {}
    processor = (osmium.FileProcessor(root / 'cache/ile-de-france.osm.pbf')
                 .with_locations().with_filter(osmium.filter.KeyFilter('highway')))
    for obj in processor:
        if not obj.is_way() or len(obj.nodes) < 2: continue
        tags = obj.tags
        kind = tags.get('highway')
        if kind not in widths or 'w'+str(obj.id) in resident: continue
        if (tags.get('area') == 'yes' or tags.get('indoor') == 'yes' or
            tags.get('location') == 'underground' or
            any(tags.get(k, 'no') != 'no' for k in ('tunnel', 'covered', 'bridge')) or
            tags.get('layer', '0') != '0'): continue
        coords = [((n.lon-lon)*mx, (lat-n.lat)*my) for n in obj.nodes]
        line = LineString(coords)
        x0,z0,x1,z1 = line.bounds
        if x1<xmin or z1<zmin or x0>xmin+32*sx or z0>zmin+32*sz: continue
        try: width = float(tags.get('width', '').removesuffix(' m'))
        except ValueError: width = widths[kind]
        if not math.isfinite(width) or not 0.6 <= width <= 30: width = widths[kind]
        points = [[round(x,1),round(z,1)] for x,z in line.simplify(.35).coords]
        # Include the verge of a way at a tile border. The compiler assigns
        # each terrain-clipped triangle to exactly one tile.
        record = json.dumps([int(kind in walks),width,points],separators=(',',':'))+'\n'
        for z in range(max(0,math.floor((z0-width-zmin)/sz)),min(31,math.floor((z1+width-zmin)/sz))+1):
            for x in range(max(0,math.floor((x0-width-xmin)/sx)),min(31,math.floor((x1+width-xmin)/sx))+1):
                key = f'{x}-{z}'
                if key not in files: files[key] = (Path(work)/key).open('a')
                files[key].write(record)
                if len(files)>128: files.pop(next(iter(files))).close()
        counts[kind] += 1
    for f in files.values(): f.close()
    print('Local ways:', counts, flush=True)
    subprocess.run(['node','scripts/scenery/pack-paris-streets.mjs',work],check=True)
