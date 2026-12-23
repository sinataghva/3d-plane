"""Public scenery bounds and cache destinations shared by offline import tools."""
import sys
import json
from pathlib import Path
DEFINITIONS = {path.parent.name: json.loads(path.read_text())
               for path in sorted(Path('data').glob('*/region.json'))}
REGIONS = {name: spec['import'] for name, spec in DEFINITIONS.items()}
requested = [arg[2:] for arg in sys.argv[1:] if arg.startswith('--')]
if len(requested) > 1 or any(name not in REGIONS for name in requested):
    raise SystemExit('Select one region: ' + ', '.join('--' + name for name in REGIONS))
REGION = requested[0] if requested else 'saint-cyr'
SOURCES = DEFINITIONS[REGION]['sources']
CONFIG = REGIONS[REGION]
BOUNDS = CONFIG['bounds']
ORIGIN = CONFIG.get('origin', [(BOUNDS[0]+BOUNDS[2])/2, (BOUNDS[1]+BOUNDS[3])/2])
OUTPUT = Path('data') / REGION
CACHE = OUTPUT / 'cache'
OUTPUT.mkdir(parents=True, exist_ok=True)
MAP_FILE = OUTPUT / SOURCES['map']
DEM_FILE = OUTPUT / SOURCES['elevation']
if DEFINITIONS[REGION].get('provider') in ('overture', 'seine'):
    CACHE.mkdir(parents=True, exist_ok=True)
    recipe = dict(region=REGION, **CONFIG)
    recipe_file = CACHE / 'region.json'
    if recipe_file.exists() and json.loads(recipe_file.read_text()) != recipe:
        raise SystemExit('Cached region bounds/resolution differ. Preserve the old cache and use a separate cache before changing the region.')
    if not recipe_file.exists():
        recipe_file.write_text(json.dumps(recipe, indent=2) + '\n')
