"""Resample cached Terrarium data onto the Gulf chart's Phase S lattice.

Run after the vector shoreline and the Phase G departure control are ready.
Defaults to offline. --fetch only acquires missing Terrain Tiles in the cache.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import shutil
import sys

import numpy as np
from PIL import Image
import shapely as sh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'draft'))
from sources import DEM, ROOT, acquire, digest, encode

STEP = 64
MY = 111320
DEFAULT = Path('note/adhafra')
CHECKS = [('Al Dhafra', 24.25, 54.55), ('Hajar', 25.36, 56.12),
          ('Bandar Abbas', 27.17, 56.24), ('Dubai', 25.19, 55.25)]


def read(path):
    return json.loads(path.read_bytes())


def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(encode(data) + '\n')
    tmp.replace(path)


def mx(lat):
    return MY * math.cos(math.radians(lat))


def pixel_axes(lon, lat, zoom):
    # The first Terrarium sample is the centre of pixel zero.
    pixels = 256 << zoom
    return ((lon + 180) * (pixels / 360) - 0.5,
            (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * (pixels / 2) - 0.5)


def blend(values, u, v):
    """Bilinear interpolation including the shared last row and column."""
    if u.min() < 0 or v.min() < 0 or u.max() > values.shape[1]-1 or v.max() > values.shape[0]-1:
        raise ValueError('Missing source pixels')
    i = np.minimum(u.astype(int), values.shape[1]-2)
    j = np.minimum(v.astype(int), values.shape[0]-2)[:, None]
    a, b = u - i, v[:, None] - j
    return ((1-a)*values[j, i] + a*values[j, i+1])*(1-b) + (
        (1-a)*values[j+1, i] + a*values[j+1, i+1])*b


def repair_qeshm(tile, checksum):
    """Interpolate two corrupt coastal patches in this specific source snapshot."""
    if checksum != '6a3377d721356244d89af091bafb55c18f7b699a10ff90d195d8818ad57031ff':
        return
    # Alternating depths and spires (-1745 to +1543 m) also contaminate
    # neighbouring land during resampling. Fill from the intact perimeter
    # before resampling, then let the usual coastline pass set sea level.
    for left, top, right, bottom in [(152, 45, 160, 53), (186, 25, 194, 36)]:
        patch = tile[top-1:bottom+1, left-1:right+1]
        middle = patch[1:-1, 1:-1]
        middle[:] = 0
        # Jacobi relaxation with a fixed one-pixel border. The largest
        # window is 8 by 11 pixels, so 256 iterations suffice at float32.
        for _ in range(256):
            middle[:] = (patch[:-2, 1:-1] + patch[2:, 1:-1] +
                         patch[1:-1, :-2] + patch[1:-1, 2:]) * 0.25


def mosaic(lon, lat, zoom, args, records):
    """Include bilinear neighbours across any source tile edge."""
    u, v = pixel_axes(lon, lat, zoom)
    x0, y0 = int(u.min() // 256), int(v.min() // 256)
    x1, y1 = math.ceil(u.max()) // 256, math.ceil(v.max()) // 256
    keys = [(x, y) for y in range(y0, y1+1) for x in range(x0, x1+1)]
    if len(keys) > 256:
        raise ValueError('Split source mosaic before decoding more than 256 tiles')
    data = np.empty(((y1-y0+1)*256, (x1-x0+1)*256), np.float32)

    def decode(key):
        x, y = key
        release = f'terrarium/{zoom}/{x}/{y}'
        src = dict(url=f'https://s3.amazonaws.com/elevation-tiles-prod/{release}.png', release=release)
        if release in args.control:
            item = args.control[release]
            src.update(file=item['file'], sha256=item['sha256'], retrieved=item.get('retrieved'))
        path, entry = acquire(src, args.control_root, args.cache, args.fetch)
        with Image.open(path) as im:
            if im.size != (256, 256) or im.mode != 'RGB' or im.format != 'PNG':
                raise ValueError(f'Invalid source {release}')
            rgb = np.asarray(im, dtype=np.float32)
        h = (rgb[:, :, 0]-128)*256 + rgb[:, :, 1] + rgb[:, :, 2]/256
        if h.min() < -11000 or h.max() > 9000:
            raise ValueError(f'Invalid height in {release}')
        if release == 'terrarium/10/670/433':
            repair_qeshm(h, entry['sha256'])
        i, j = 256*(x-x0), 256*(y-y0)
        data[j:j+256, i:i+256] = h
        return dict(entry, role='terrain', credit=DEM)

    with ThreadPoolExecutor(max_workers=5) as pool:
        for record in pool.map(decode, keys):
            records[record['release']] = record

    def sample(lon, lat):
        u, v = pixel_axes(lon, lat, zoom)
        return blend(data, u-x0*256, v-y0*256)
    return sample


def runways(control, origin):
    """Use the verified departure's local datum for both complete strips."""
    report = read(control/'report.json')
    airport = report['airport']
    if airport['errors'] or not airport['runways']:
        raise ValueError('A verified departure control is required')
    source = read(control/'input.json')['grid']
    dem = read(control/'elevation.json')
    if source['bounds'] != dem['bounds'] or source['size'] != dem['size']:
        raise ValueError('Control elevation extent mismatch')
    lat, lon = source['origin']
    south, west, north, east = source['bounds']
    departure, = [r for r in airport['runways'] if r['ref'] == report['departure']['runwayRef']]
    x, z = np.mean([departure['start'], departure['end']], axis=0)
    size = dem['size']
    u = (x - (west-lon)*mx(lat)) / ((east-west)*mx(lat)) * (size-1)
    v = (z - (lat-north)*MY) / ((north-south)*MY) * (size-1)
    control_height = blend(np.reshape(dem['values'], (size, size)), np.array([u]), np.array([v]))[0, 0]
    datum = float(np.float32(control_height))

    def convert(point):
        return [((lon-origin[1])+point[0]/mx(lat))*mx(origin[0]), (origin[0]-lat)*MY+point[1]]
    axes = [dict(ref=r['ref'], width=r['widthM'], elevation=datum,
                 points=[convert(r['start']), convert(r['end'])]) for r in airport['runways']]
    return datum, axes


def grade(values, x, z, axes):
    """Match terrainPack.mjs including the triangle halo and smooth 200 m shoulder."""
    for axis in axes:
        (a, b), (u, v) = axis['points']
        radius = axis['width']/2 + STEP*math.sqrt(2)
        margin = radius + 200
        ii = (x >= min(a,u)-margin) & (x <= max(a,u)+margin)
        jj = (z >= min(b,v)-margin) & (z <= max(b,v)+margin)
        if not ii.any() or not jj.any():
            continue
        dx, dz = u-a, v-b
        px, pz = x[ii]-a, z[jj, None]-b
        f = np.clip((px*dx+pz*dz)/(dx*dx+dz*dz), 0, 1)
        t = np.clip((np.hypot(px-f*dx, pz-f*dz)-radius)/200, 0, 1)
        region = np.ix_(jj, ii)
        h = axis['elevation']
        values[region] = h + (values[region]-h) * t*t*(3-2*t)


def coastal_posts(land, width, depth):
    """Mark all corners of fine terrain squares crossed by the shoreline.

    A dry vertex does not imply a dry triangle. Each segment visits a cell
    at an endpoint or when crossing a grid line. Include both neighbours
    at exact edges, including all four cells at grid corners. Ignore the
    artificial edges where clipping cut through the mainland.
    """
    cells = np.zeros((depth, width), dtype=bool)
    lines = sh.get_parts(sh.boundary(land))
    points, ring = sh.get_coordinates(lines, return_index=True)
    points /= [STEP, -STEP]
    a, b = points[:-1], points[1:]
    border = (a == b) & ((a == 0) | (a == [width, depth]))
    keep = (ring[1:] == ring[:-1]) & ~np.any(border, axis=1)
    a, b = a[keep], b[keep]

    def mark(points):
        # A tiny tolerance includes either side of a rounded intersection.
        for dx in (-1e-8, 1e-8):
            for dz in (-1e-8, 1e-8):
                x, z = np.floor(points + [dx, dz]).astype(int).T
                cells[np.clip(z, 0, depth-1), np.clip(x, 0, width-1)] = True

    mark(a)
    mark(b)
    for axis in (0, 1):
        lo = np.floor(np.minimum(a[:, axis], b[:, axis])).astype(int)+1
        hi = np.ceil(np.maximum(a[:, axis], b[:, axis])).astype(int)
        counts = np.maximum(hi-lo, 0)
        segment = np.repeat(np.arange(len(a)), counts)
        line = lo[segment] + np.arange(len(segment)) - np.repeat(np.cumsum(counts)-counts, counts)
        start = a[segment]
        delta = b[segment]-start
        t = (line-start[:, axis])/delta[:, axis]
        mark(start + delta*t[:, None])
    mask = np.zeros((depth+1, width+1), dtype=bool)
    for dz in (0, 1):
        for dx in (0, 1):
            mask[dz:dz+depth, dx:dx+width] |= cells
    return mask


def compare(args, records, base):
    checks = []
    for name, lat, lon in CHECKS:
        # Compare heights on the same square 64 m lattice without sea or
        # runway corrections. The finest source is not a survey reference.
        offset = np.arange(-38, 39)*STEP
        xx = lon+offset/mx(lat)
        yy = lat-offset/MY
        samples = [base(xx, yy)]
        for zoom in (11, 12):
            samples.append(mosaic(xx, yy, zoom, args, records)(xx, yy))
        checks.append(dict(name=name, samples=samples[0].size,
                           rangeM=[[round(float(a.min()), 2), round(float(a.max()), 2)] for a in samples],
                           p95AbsVs12M=[round(float(np.percentile(abs(a-samples[2]), 95)), 2)
                                        for a in samples[:2]]))
    return checks


def build(args):
    coast = read(args.vectors/'coast.json')
    if coast['cell'] != STEP*64:
        raise ValueError('Invalid coastline grid')
    if not 1 <= args.revision <= 0xffffffff:
        raise ValueError('Invalid terrain revision')
    grid = {k: coast[k] for k in ('origin', 'minX', 'minZ', 'columns', 'rows')}
    lat, lon = grid['origin']
    x = grid['minX'] + STEP*np.arange(grid['columns']*64+1)
    z = grid['minZ'] + STEP*np.arange(grid['rows']*64+1)
    xx, yy = lon+x/mx(lat), lat-z/MY
    bounds = coast['bounds']
    if not np.allclose([yy[-1], xx[0], yy[0], xx[-1]], bounds, rtol=0, atol=1e-10):
        raise ValueError('Terrain and coast frames differ')
    landfile = args.vectors/'land.wkb'
    land = sh.from_wkb(landfile.read_bytes())
    if not land.is_valid or land.is_empty or abs(land.area/1e6-coast['landKm2']) > .001:
        raise ValueError('Invalid or mismatched coastline')
    sh.prepare(land)
    datum, axes = runways(args.wide, grid['origin'])
    for axis in axes:
        for i, j in axis['points']:
            if not (x[0] <= i <= x[-1] and z[0] <= j <= z[-1]):
                raise ValueError('Runway outside chart')
    grid.update(version=1, revision=args.revision, datum=datum, step=STEP)
    args.control = {s['release']:s for s in read(args.wide/'sources.json') if s['role']=='terrain'}
    # Source paths in wide's manifest were relative to the original recipe.
    records = {}
    base = mosaic(xx, yy, 10, args, records)
    count = len(records)
    reused = len(set(records) & set(args.control))
    checks = compare(args, records, base)
    target = args.output
    target.mkdir(parents=True, exist_ok=True)
    save(target/'sources.json', list(records.values()))
    save(target/'grid.json', grid)
    save(target/'runways.json', axes)
    shutil.copyfile(ROOT/'data/terrain-attribution.md', target/'terrain-attribution.md')
    print('Tiles', count, 'control', reused, 'comparisons', len(records)-count,
          'datum', datum, flush=True)
    tmp = target/'ground.f32.tmp'
    coast_posts = coastal_posts(land, len(x)-1, len(z)-1)
    sea = below = flattened = 0
    with tmp.open('wb') as f:
        for j in range(0, len(z), 64):
            rows = z[j:j+64]
            h = base(xx, yy[j:j+64])
            # Coastline resolves land in east/north metres relative to NW.
            # Keep sea flat and avoid interpolating bathymetry below reclaimed land.
            dry = sh.intersects_xy(land, x-x[0], z[0]-rows[:, None])
            sea += int(np.count_nonzero(~dry))
            below += int(np.count_nonzero(dry & (h < 0)))
            shore = coast_posts[j:j+64]
            flattened += int(np.count_nonzero(dry & shore & (h > 0)))
            h[~dry | shore] = 0
            np.maximum(h, 0, out=h)
            grade(h, x, rows, axes)
            if not np.all(np.isfinite(h)) or np.any(h[~dry | shore] != 0):
                raise ValueError('Invalid elevation or runway crosses sea')
            h.astype('<f4').tofile(f)
    if tmp.stat().st_size != len(z)*len(x)*4:
        raise ValueError('Missing terrain posts')
    raster = target/'ground.f32'
    tmp.replace(raster)
    arr = np.memmap(raster, dtype='<f4', mode='r', shape=(len(z), len(x)))
    size = 257
    overview = blend(arr, np.linspace(0, len(x)-1, size), np.linspace(0, len(z)-1, size))
    save(target/'elevation.json', dict(bounds=bounds, size=size, source=DEM,
                                       values=np.round(overview, 1).ravel().tolist()))
    save(target/'recipe.json', dict(grid=grid, raster=raster.name))
    report = dict(tiles=count, reused=reused, tileBytes=sum(r['bytes'] for r in records.values()
                  if r['release'].startswith('terrarium/10/')), comparisonTiles=len(records)-count,
                  comparison=checks, sourceSpacingM=mx(lat)*360/(256 << 10),
                  bytes=raster.stat().st_size, sha256=digest(raster), coastSha256=digest(landfile),
                  coastCredit=coast['credit'], seaPosts=sea, landRaisedToZero=below,
                  coastalPostsLowered=flattened, posts=arr.size, minimumM=float(arr.min()), maximumM=float(arr.max()),
                  controlElevationSha256=digest(args.wide/'elevation.json'), datumM=datum)
    save(target/'report.json', report)
    print(encode(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--wide', type=Path, default=Path('note/region-drafts/wide/current'))
    parser.add_argument('--control-root', type=Path, default=Path('note/g-live'))
    parser.add_argument('--vectors', type=Path, default=DEFAULT/'vectors')
    parser.add_argument('--cache', type=Path, default=DEFAULT/'elevation/cache')
    parser.add_argument('--output', type=Path, default=DEFAULT/'terrain')
    parser.add_argument('--revision', type=int, default=2)
    parser.add_argument('--fetch', action='store_true')
    build(parser.parse_args())
