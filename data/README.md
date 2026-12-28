# Cached geographic scenery

Geographic sources are downloaded during data preparation and reused from
preserved caches. Development scripts can download missing source files;
gameplay never calls external map or elevation APIs. Vite packages five
regions, including the Gulf’s paged chart, the Paris ground layer, Tehran’s
POIs and elevation credits. Players load these bundled files from the game’s
own website. This is not a guarantee of browser caching or offline play: the app
does not include an offline cache.

## Preparing a new region

Start with the [isolated region importer](../scripts/scenery/draft/README.md).
It can build and inspect a geographic draft from cached sources without adding a flight.
Only put a region definition in this directory when it is intended to ship.

## Regional data

| Region | Cached map source | Reproduction |
| --- | --- | --- |
| Saint-Cyr · Versailles | Overpass layers | [Saint-Cyr cache and import commands](saint-cyr/README.md) |
| Luxeuil · Haute-Saône | Overpass layers | [Luxeuil cache and import commands](luxeuil/README.md) |
| Tehran · Mehrabad | Overpass, OSM API, Overture and ESA WorldCover | [Tehran sources and reproduction](tehran/README.md#sources-and-reproduction) |
| Paris Air Show · Le Bourget | Geofabrik Île-de-France PBF | [Paris sources and offline reproduction](paris/README.md#sources-and-offline-reproduction) |
| Al Dhafra · UAE | Geofabrik GCC states and Iran PBF | [Gulf chart and offline build](gulf/README.md) |

## Adding a prepared region

Vite discovers `data/<id>/region.json` at startup. Use a lowercase, hyphenated
directory name and restart the dev server after changing a definition or its
inputs. The catalog contains flight metadata. Only the selected map is loaded.
The offline import scripts read the same bounds, origin and resolution.

```json
{
    "id": "sample-valley",
    "title": "Sample Valley",
    "airport": "Valley Field",
    "icao": "ZZZZ",
    "import": {
        "bounds": [47, 1, 47.02, 1.08],
        "origin": [47.005, 1.04],
        "zoom": 11,
        "size": 129
    },
    "sources": {
        "map": "map.json",
        "elevation": "elevation.json",
        "credits": "README.md"
    }
}
```

- Supply a prepared local map with runway geometry, a matching square elevation
  grid (129, 257 or 513 samples per side) and source credits. Bounds run south,
  west, north, east. Coordinates are metres east and south of the latitude and
  longitude origin. Keep original downloads in `cache/`.
- A single runway is selected automatically. For multiple runways use
  `"departure": "longest"` or a runway reference and direction as in
  [Paris](paris/region.json). The latter needs an airport boundary with the
  declared ICAO code.
- The default flight uses the region ID and the Robin. Add `flights` to offer
  multiple aircraft on one map. Each entry needs a unique URL `id`, a display
  `name` and an `aircraft` key. The existing region files show supported choices
  and optional picker images. A custom loading slideshow is optional.
- Each flight starts in its declared primary aircraft. An optional ordered
  `companions` list supplies airborne takeovers. Omitting it keeps the
  flight solo even on a chart shared with another flight. The Tehran and
  Paris entries bind their existing display routines. Only the Phantom
  flight with `"range": "southern"` starts the Southern Range scenario.
  Keep authored routes and targets on compatible terrain. Aircraft behavior
  and model keys live in [capabilities](../src/aircraft/capabilities.js).
  Parked aircraft belong to scenery and do not enter the switch order.
- Add a prepared `sources.life` for tree points, building tags and rail services.
  All providers derive vegetation and ground detail from the available map
  features. A local region can use woodland polygons alone.
  The Seine and Overture providers use additional region-specific datasets.
  Streamed providers default to compact iOS startup. Set `compact` explicitly
  to select this policy independently of provider.
- To replace one ordinary building visually, use a landmark entry such as
  `"landmarks": {"hall": {"feature": "w12345-0"}}`. Supply `hall-far.glb` and
  `hall.glb` under `public/scenery/` with a mesh named `base` in local metres,
  centered at the mean of the exterior ring vertices at foundation height.
  The original footprint and height still govern collision. Use an optional
  numeric `size` in metres to override projected size from the footprint mesh.
  Numeric entries without feature IDs belong to existing authored sites.
- Run `npm run build` on Node.js 24 to validate the inputs and compile assets.
  Open `/3d-plane/?mission=<flight-id>` to verify the mapped departure and
  surfaces. Building contacts travel separately from visual detail. The 32 MiB
  decoded limit applies to each contact page. The compiler also preserves the
  legacy whole index for comparison when it fits that limit.

### Local coverage and streaming

The geographic reference uses east for positive X, south for positive Z and
metres relative to the chart elevation for Y. A shared departure uses a single
containing chart for its entire flight. Add `&coverage=shared` to a mission URL
to select the smallest larger chart enclosing its full extent. If no such chart
exists, the original chart remains active. Check runway coverage before using
a new chart as a host. Independent height grids are never spliced in flight.

WebGPU selects ground detail at roughly 1, 3, 9 and 32 metres per pixel.
Larger grids also have a moving 128 m/pixel parent. Keep the parent available
while finer pages load. Source elevation sheets remain local to each chart.
The shared height cache uses 32-cell blocks and preserves the terrain mesh
diagonals even after eviction.

Flight scenery and map browsing have separate directory caches. Keep the
versioned catalog, page files, and departure assets together when deploying.
If a required contact page fails validation, the simulation waits for a retry.
Visual detail can arrive later. Run `tests/visual/contactCoverage.spec.js`
to exercise a failed page and recovery on the shared Saint-Cyr route.

For large continuous charts use the [paged terrain and static delivery
workflow](../scripts/scenery/draft/README.md#prepare-a-large-continuous-chart).
It keeps detailed heights near the pilot and camera, and reuses a fixed pool
of terrain meshes. Run `npm run test:visual -- tests/visual/terrainReturn.spec.js --workers=1`
to check eviction of distant pages on a synthetic 1,003 km route in both
WebGPU profiles.

### Verifying a new local region

Run `npm test` to compile the synthetic mixed landscape in a temporary
directory. It exercises automatic vegetation, a river crossing, building
and traffic packages, and collision without optional scenery files.

With the prepared region in `data/<id>/`, restart Vite and run
`npm run test:visual -- tests/visual/regionPortability.spec.js`. The test
discovers every local flight, including flights sharing one map. It checks
the region and collision requests, elevation source, map caption and download
link on WebGL 2 and WebGPU. A host without a WebGPU adapter skips that case.
Review the runway and map screenshots in `test-results/`.

Check runway references against the original data. In particular, a way tagged
`runway=displaced_threshold` represents pavement adjoining a runway. Preserve
that pavement as an unnumbered surface when preparing the map. Treating it as
a separate runway duplicates painted threshold bars and numbers.

For regions with optional enrichment, compare a base build using only the map,
elevation and credits with the enriched build. Use the same runway and route.
Check the terrain and collision at a distant building before its local meshes
load and after returning. Review bridge approaches and runway paint from a
low angle in motion. Check mobile browser recovery separately on real hardware.

### Roads and crossings

The compiler paints the complete road network on the ground before splitting
ordinary streets into 500 m cells in 2 km packages. It builds separate traffic
packages and keeps structure connections available for height and lane queries.
New local regions use this automatically. An optional `supplementalStreets`
path under `public/` points to a separate index and 32 × 32 grid in the format
produced by `pack-paris-streets.mjs`. Only include streets absent from the
ordinary ribbon layer.

Local and Seine maps derive short bridge decks from tagged roads crossing
mapped water with unambiguous approaches. Only verified underground links
get new terrain cuts. Inspect `crossings.json` in the region's build cache
under `node_modules/.cache/open-skies/<version>/<id>/` for selections and
skipped candidates. Review clearance, road joins and traffic in flight.
Use optional `crossings` entries in `region.json` for surveyed or visually
reviewed exceptions. Each row is `[approachId, deckId, departureId, riseM]`
using exact source feature IDs and a rise greater than zero and at most
3.4 metres. See Luxeuil for examples. The Overture provider retains its dedicated interchange rules.

### Building coverage

The compiler automatically assigns ordinary buildings to 500 m districts,
grouped into 2 km packages. It keeps major silhouettes, airfield structures,
landmark sources, departure buildings and sparse skyline anchors in the base
map. Exact obstacle footprints, courtyard openings and roof heights are
available independently of visual downloads.

On WebGPU, distant shapes load in 6 km pages. Each 2 km block has a local origin
and height datum. A 128 × 128 district window follows the camera. Dense groups
use compact extrusions until facade details become visible. Small groups use
one local mesh. The Seine provider retains its dedicated local building worker
and receives no additional distant layer. WebGL loads nearby building packages
without the WebGPU skyline layer.

## Saint-Cyr · Versailles

- `saint-cyr/map.json`: simplified, projected OpenStreetMap-derived database.
  © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright).
- `saint-cyr/elevation.json`: 129 × 129 regional elevation samples in meters ASL.
- `terrain-attribution.md`: original Terrain Tiles attribution and source licenses.
- `saint-cyr/cache/`: original successful OSM layer responses (lossless `.json.gz`) and six Terrarium PNG tiles.
  Preserve these files: the downloader skips existing layers.

The generated sightseeing control sequence is stored separately in
`tests/fixtures/flights/scenic-tour.json`; it is a local validation fixture, not
scenery loaded during normal play.

The processed OSM database is linked from the full-screen map. Geometry is
simplified and reprojected; building heights may be estimated. Elevation is
resampled and runway corridors are flattened in the runtime representation.
Source snapshot timestamps are stored separately from the download date.
See the import scripts in `scripts/scenery/` and [project README](../README.md) for
processing details.

## Luxeuil

`luxeuil/map.json` and `luxeuil/elevation.json` use the same formats and licenses.
The larger region is approximately 25.4 × 22.3 km, with a 257 × 257 DEM. Original
Overpass responses and nine zoom-11 Terrarium tiles live in `luxeuil/cache/`.
Run the three scenery scripts with `--luxeuil` to reproduce this region. The
merged `osm.json.gz` is regenerable and ignored, while original layer responses
are kept. Gameplay never downloads map data from third-party services.

## Tehran / Mehrabad

The playable [Tehran / Mehrabad region](tehran/README.md) covers
**35.53–35.85 N, 51.10–51.66 E**, approximately **50.6 × 35.6 km**, including
Darband and the full mapped Saadabad complex. Its OSM base map contains
**231,214 features: 71,208 building features, 144,660 road segments** and other
scenery, plus **953 place labels**. Road segments do not represent distinct
named streets. The default streamed build incorporates Overture, derived ground
and roof colors and sports sites. It has 420,780 building features. The 513 × 513
elevation grid uses the original twelve cached Terrarium tiles.
Use `--tehran` with the scenery scripts; the region README documents the
source cache, reproduction steps and measurement procedure.

## Paris Air Show / Le Bourget

The Paris region covers 50.5 × 37.8 km. It uses a cached regional extract, a local ground image and distance-based building meshes. The three airports, city and Versailles share one projection. [Bounds, sources and reproduction instructions](paris/README.md)

## Al Dhafra / Gulf

The [Gulf chart](gulf/README.md) spans 421.888 × 380.928 km. The map beside
the region definition covers the departure area. The [archive](gulf/cache/)
contains the full regional pages and the index used by development and
production builds. Keep the road permissions in `traffic.json` on the same
revision as the chart. The civilian [shipping routes](../src/scenery/gulfShipping.js)
and drone assignments are fictional game data.

## Surface buildings

The Saint-Cyr, Luxeuil and Tehran importer omits building footprints explicitly
tagged `location=underground`. A negative layer alone can also describe an
exposed structure. Surface buildings above underground spaces remain visible
and retain their collisions, including the Sud Canal shopping center.
The importer keeps `building=boat` as a building type so the restaurant on
Tehran’s Chitgar Lake uses the same low hull and cabin as moored boats in Paris.
The model and its 4.1 m collision height are approximations.

## Railway and water detail

Processed surface features retain bridge/tunnel/covered tags, waterway type,
intermittency, railway gauge, and width metadata from the existing caches. Railway
and waterway line coordinates preserve the original geometry at decimetre projected
precision for nearby rendering. Missing waterway widths use conservative estimates:
river 12 m, stream 2 m, canal 4 m, ditch 0.7 m, drain 0.5 m; `widthEstimated` records
this distinction. These are visual approximations, not measured channel widths.

The Saint-Cyr, Luxeuil and Tehran OSM importers read cached sources without network requests
and retain these fields and line coordinates. For Saint-Cyr and Luxeuil,
`python3 scripts/scenery/upgrade-surface-cache.py` also provides a targeted
offline update of existing processed files, preserving unrelated features and
source dates. Tehran includes this metadata directly through `import-osm.py`.

## Airfield detail

`python3 scripts/scenery/upgrade-airfield-cache.py` restores allowlisted aviation tags
(`aeroway`, `surface`, `lit`, building type and roof shape) from the Saint-Cyr and
Luxeuil caches, without downloads or changing source timestamps. It also restores missing
explicitly mapped hangar, shelter and tower footprints, plus landing-light rows.
The Luxeuil cache includes 27 shelter footprints, one tower and one landing-light
row identified by aviation tags rather than a general `building` tag. Structures
participate in ordinary building collision checks. The offline OSM importer
retains these categories and tags for Saint-Cyr, Luxeuil and Tehran.

Only tagged aviation buildings inside the mapped airfield boundary receive the
special facade treatment. Roof shapes and door placement are illustrative when
not provided by OSM; door facades face the nearest mapped taxiway/apron. Estimated
heights retain the existing collision envelope. Unknown apron surfaces are treated
as paved; unknown taxiways use the mission's paved/grass default. Light spacing
within a mapped row is illustrative. None of this depicts current base operations.

## Regional trees, land cover and trains

The three regional `life.json` files are derived databases under ODbL 1.0.
They use © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
data from the existing regional caches. Regenerate them from the repository root
with Python 3, Shapely 2 and pyosmium installed.

```sh
python3 scripts/scenery/regional-life.py saint-cyr luxeuil tehran
```

Each argument can also be used alone. Saint-Cyr additionally reads the cached
[Île-de-France PBF](paris/README.md) for individual tree locations. The script
makes no network requests. Run it again after changing the corresponding
processed map or OSM source. Preserve the credits with any redistribution.

Tree keys identify 400 m cells in the local east/south projection. Values encode
`x + 400 * z` within the cell, plus 160000 for the smaller crown class.
Lanes, woodland and garden plantings are illustrative, except for the selected
mapped points at Saint-Cyr. A coordinate is a candidate. The renderer also checks
runways, modeled grounds, water and buildings. Crowns and small roof accessories
are decorative. The quality setting controls their display range.

The build groups six by six cells into 2.4 km pages before splitting streets
and buildings into separate assets. Existing points take precedence over
generated woodland samples. The same placements drive tree shapes and the
canopy texture. Road, runway, water and building masks protect the ground.
The browser reads small local indexes and fetches nearby tree pages separately
from roads. WebGPU blends a distant canopy with a moving grid of ground pages
for woodland, grass and field detail. The grid holds at most 16 pages. Neither
region names nor a manually chosen forest resolution control this layer.

The supplements preserve source heights and levels via an exclusion list,
classify parcels and filter explicitly underground lines. Untagged buildings
with the eight-metre fallback can receive estimates based on footprint and use.
The resulting shell height also drives collision. Architectural models replace
their named source IDs in both rendering and collision. Open passages and
elevated canopies use separate volumes, with small ornaments omitted.

Train paths follow connected OSM rail nodes. Each point stores east and south
metres and whether the incoming segment is hidden. Through services stop at a
distance along the line. Terminal services reverse after a dwell. Rolling stock,
intervals, landscape details and bridge elevations are visual interpretations.
The scenery does not represent live services or operational railway information.
