"""Resample public Terrarium elevation data for Tehran's non-flight backdrop.

Run from the repository root with Pillow. Reuse Tehran's original zoom-11
cache and keep additional raw tiles in the local build cache.
"""
import json
import math
from pathlib import Path
from urllib.request import urlopen

from PIL import Image

root = Path('data/tehran')
cache = Path('node_modules/.cache/open-skies/alborz')
cache.mkdir(parents=True, exist_ok=True)
tiles = {}
zoom = 11
west, north, east, south = 50.81, 36.17, 52.38, 35.75
step = 20  # metres per level, relative to 600 m above sea level


def elevation(x, y):
    tx, ty = x // 256, y // 256
    if (tx, ty) not in tiles:
        name = f'{tx}-{ty}.png'
        path = root / 'cache' / name
        if not path.exists():
            path = cache / name
        if not path.exists():
            url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png'
            path.write_bytes(urlopen(url, timeout=45).read())
        tiles[tx, ty] = Image.open(path).convert('RGB')
    r, g, b = tiles[tx, ty].getpixel((x % 256, y % 256))
    return r * 256 + g + b / 256 - 32768


def axis(start, peak, end, outer, inner):
    """Use finer spacing near Damavand, keeping the overall mesh small."""
    result = []
    for a, b, intervals in [(start, peak - inner, round((peak - inner - start) / outer)),
                            (peak - inner, peak + inner, 48),
                            (peak + inner, end, round((end - peak - inner) / outer))]:
        result.extend(round(a + (b-a)*i/intervals, 6) for i in range(intervals))
    return result + [end]


longitudes = axis(west, 52.109, east, 0.0059, 0.045)
latitudes = axis(south, 35.951, north, 0.0065, 0.037)[::-1]
values = []
for lat in latitudes:
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2**(zoom + 7))
    for lon in longitudes:
        x = int((lon + 180) / 360 * 2**(zoom + 8))
        fine = abs(lon - 52.109) <= 0.045 and abs(lat - 35.951) <= 0.037
        # Preserve narrow summits on the coarse grid without aliasing valleys.
        r = 1 if fine else 3
        samples = [elevation(x + u, y + v) for u in range(-r, r+1) for v in range(-r, r+1)]
        height = 0.6 * max(samples) + 0.4 * sum(samples) / len(samples)
        values.append(round((height - 600) / step))

assert 0 <= min(values) <= max(values) <= 255
grid = dict(longitudes=longitudes, latitudes=latitudes, offset=600, step=step, values=values)
(root / 'alborz.json').write_text(json.dumps(grid, separators=(',', ':')) + '\n')
print(len(tiles), 'tiles, peak', 600 + step * max(values), 'm')
