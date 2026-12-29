# Al Dhafra and Gulf development chart

Build a local 103 × 93 cell chart spanning 421.888 × 380.928 km. The
development server can inspect the geographic draft separately. The
Al Dhafra mission loads the [reviewed archive](../../../data/gulf/README.md)
in development and production. Normal builds already have all scenery inputs.

## Dependencies and local inputs

Run commands from the repository root with Node.js 24 and the dependencies
from `npm ci`, including Vite and `@napi-rs/canvas`. Use a filesystem that
supports directory symlinks. The reference build used Python 3.9.6 with
`numpy==2.0.2`, `Pillow==11.3.0`, `Shapely==2.0.7` and `osmium==4.3.2`.

A fresh checkout lacks the ignored `note/` inputs. Restore these local files
before rebuilding, keeping the directory structure and source receipts.

| Input | Purpose |
| --- | --- |
| `note/g-live/raw/gcc.osm.pbf`, `note/adhafra/raw/iran.osm.pbf` | Both shores and islands. [vectors.py](vectors.py) checks both SHA-256 pins before processing. |
| `note/g-live/wide.json`, `note/phase-g/terrain/raw/` | Phase G airport recipe and four zoom 10 tiles named `666-440.png`, `666-441.png`, `667-440.png`, `667-441.png`. |
| `note/region-drafts/wide/current/` | Reuse the reviewed `map.json`, `input.json`, `report.json`, `elevation.json` and `sources.json` together. |
| `note/adhafra/elevation/cache/` | Remaining Terrarium tiles and zoom 11/12 comparison samples. Preserve the hashed directories and receipts. |

If the wide control needs rebuilding, use the [draft importer](../draft/README.md)
with `python3 -B scripts/scenery/draft/prepare.py build note/g-live/wide.json`.
Check that the report resolves OMAM, two physical strips and departure
`13R/31L`. Paths in its source manifest resolve from `note/g-live/`.

## Build and inspect

Keep the source caches in place. Start a changed build with a fresh
`note/adhafra/work/` directory, setting aside prior staging output first.
Packaging inventories every file in that directory, including stale pages.

```sh
python3 -B -m unittest discover -s scripts/scenery/gulf
python3 -B scripts/scenery/gulf/vectors.py
python3 -B scripts/scenery/gulf/elevation.py
node scripts/scenery/gulf/bake.mjs
node scripts/scenery/gulf/compile.mjs
npm start
```

1. **Vectors.** The default stages are `coast`, `layers` and `pack`. To
   resume one stage, pass `--stage` and its name. The compiler resolves
   directed coastline geometry before clipping, spools features by cell and
   writes the land, mixed and sea counts to `vectors/index.json` under
   `note/adhafra/`. Inspect inferred height counts in `vectors/layers.json`.
   The optional `water` stage is for shoreline inspection only. Run `pack`
   again to restore the full feature index.
2. **Elevation.** This step is offline by default. Add `--fetch` to
   `elevation.py` to acquire missing remote terrain tiles. Inspect
   `terrain/sources.json` and `terrain/report.json`. The 6,593 × 5,953
   little-endian Float32 raster has 64 m spacing, interpolated from about
   138 m at the chart centre. Sea and negative land heights are set to
   zero, which can hide real depressions. Revision 2 also flattens all four
   posts of every 64 m square touched by a shoreline. This prevents high
   terrain from lifting narrow channels and lowers some coastal land.
   Before resampling, the compiler interpolates two damaged patches on
   Qeshm from their edges only for the known checksum of tile 10/670/433.
   Both airfield strips already share the wide departure grade.
3. **Terrain packets.** `bake.mjs` writes elevation pages and parents to
   `work/`. Each fine page carries its shoreline classification or an 8 m
   mixed mask. Repeat the bake after changes to heights or coastline.
4. **Assembly.** `compile.mjs` runs `ground`, `map`, `buildings` and
   `package` in order. Pass a stage name as the first argument to rerun it.
   Package only after all layers match. Inspect `compiled.json` for the
   revision, counts and decoded startup bytes. The local `pack` symlink
   selects `revisions/<hash>/gulf/`. Earlier revisions remain on disk.

Open the [local review flight](http://127.0.0.1:5173/3d-plane/?draft=gulf).
For scripted checks, append `&automation=1` and use the
[flight automation API](../../../docs/full-reference.md#machine--agent-controls).
Check both runways, coastal cells, dense cities, mountain passes and a
return to the departure. Stepped inspections wait for coverage. Measure
frame times and streaming holds separately during uninterrupted flight.

## Sources and credits

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL 1.0, via Geofabrik [GCC states](https://download.geofabrik.de/asia/gcc-states.html)
and [Iran](https://download.geofabrik.de/asia/iran.html). Both pinned
extracts have replication timestamp `2026-12-25T21:21:35Z`. Review shoreline
coverage and the airport control before changing either pin.

[Mapzen Terrain Tiles / Tilezen](https://registry.opendata.aws/terrain-tiles/)
provide the Terrarium heights. See the [full provider credits](../../../data/terrain-attribution.md),
including USGS GMTED2010 and SRTM and NOAA ETOPO1. Preserve the generated
`README.md` and `terrain-attribution.md` with each revision.

## Navigation detail

The map stage adds regional levels ahead of the three street grids. The
region metadata lists the extra column counts in `mapLevels`. Regenerate
`map` and `package` together if these levels change. Maximum zoom is half
the number of 512-pixel columns in the finest grid. The Gulf reaches 132×.

| Full map zoom | Columns | Source metres per pixel | Detail |
| --- | ---: | ---: | --- |
| 1× through 4× | Overview | 206 | Whole chart |
| Above 4× through 8× | 8 | 103 | Coast and trunk roads |
| Above 8× through 16× | 16 | 51.5 | Primary roads |
| Above 16× through 33× | 32 | 25.75 | Secondary roads |
| Above 33× through 66× | 66 | 12.48 | Tertiary roads and mapped land cover |
| Above 66× through 99× | 132 | 6.24 | Same features with more pixels |
| Above 99× through 132× | 264 | 3.12 | Local streets and building outlines |

The heading-up Rafale minimap covers 4–24 km across at level 3, the same
detail as a 20× chart. Chart zoom and panning are independent. The
`package` stage uses the 32-column vector pages and the resident airport
to render 512 px tiles with two-pixel gutters. Repackage after changes
to level 3 paint. The region advertises these images with `radarColumns`.
The minimap loads at most nine nearby tiles (9.14 MiB decoded) through
the shared map queue, and renders up to twice its CSS resolution.
While it waits for full coverage it shows the existing ground imagery.
