# Tehran / Mehrabad scenery

Tehran · Mehrabad is a locally cached flight region with a playable IIAF-liveried
F-4 Phantom, city and desert scenery, landmarks, parked aircraft and road traffic.
During flight, **Fly Golden Crown** hands control to the leader of the six F-5Es.
[Formation controls and display notes](../../docs/full-reference.md#fly-golden-crown-at-mehrabad)

Gameplay loads bundled assets from the game's own website, without calls to
external map or elevation APIs. The repository includes processed inputs for offline builds and selected source caches.
These are distinct from the player's browser cache. Network access is needed to
load the app and its assets unless already browser-cached; offline play is not
provided by the app.

## Coverage and map data

Bounds: **35.53–35.85 N, 51.10–51.66 E**, approximately **50.6 × 35.6 km**.
Coverage includes Mehrabad toward the west, central Tehran, the full mapped
Saadabad estate, Darband / Sarband Square, northern foothills, Rey and dry
terrain to the southeast. The northern edge is about 2.4 km beyond Sarband
Square. The airport is not the map center, and the region does not cover the
entire Tehran metropolitan area.

| OSM base and original elevation | Value |
| --- | --- |
| Geographic features | 231,214 |
| Building features | 71,208 |
| Road segments | 144,660 |
| Place labels | 953 |
| Curated map-only civic/public POIs | 40 |
| Map JSON | 49.67 MB; approximately 9.32 MB gzip |
| Elevation JSON | 0.46 MB |

Road segments are source-derived geometry features, not distinct named streets.
Building features describe mapped geometry, not a surveyed inventory. Coverage
is uneven: sparse source data does not necessarily mean empty city blocks.

The coordinate origin is **35.675 N, 51.38 E**. Mapped points use meters east
(+X) and south (+Z). Terrain and edge aprons use the geographic bounds rather
than assuming that the coordinate origin is the rectangle's center.
The flat distant backdrop exists only beyond the mapped terrain and its 3 km
transition border, so lower-elevation neighborhoods are not covered by it.
The default streamed region uses a **513 × 513** grid, bilinearly resampled
from twelve cached zoom-11 Terrarium tiles at roughly 99 × 70 m spacing.
Samples range from 984 to 3,016 m above sea level. The original 257 × 257
grid remains available. Both represent approximate regional relief.

Mapped sand, rock, scree, scrub and heath share a stylized dry-land category.
Filtered satellite colors modulate the terrain before runways, roads and water
are painted. Roof tints use the local palette where individual roofs are too small
for direct sampling. Explicit roof colors and materials take priority.

## Aircraft and airfield

Departure is from the western end of Mehrabad runway **11R/29L**. Connected
source segments form one continuous runway. Runtime flattening covers the
terrain vertices supporting the runway footprint, with a smooth outer
transition. Neighboring airfields use their own locally sampled elevations.
Untagged airfield surfaces default to pavement; explicit surface tags, including
grass, take precedence. The overview and nearby surface detail share this default.

The F-4 has a continuous framed two-seat canopy, twin exhausts, retractable gear
and airbrakes, with a locally generated, era-inspired IIAF livery. It uses arcade
jet handling, shared camera modes, instruments and jet audio. It has **no gun in
this game**: Space produces neither gunfire nor gun audio. Six visible procedural
Mk-82 bombs release individually with Space or the mobile Drop bomb button,
only at least 10 m above local ground (a configurable game parameter).
The last release starts a 30-simulation-second full-loadout reload, continuing
on the ground; the HUD shows remaining stores and the countdown. A predicted
terrain-draped crosshair scales with distance for screen readability and tracks impacts on terrain and static building
collision envelopes, is hidden below the release limit, remains dimmed while
reloading, and disappears if the impact is off-screen or no intersection is found. Solid
impacts create large arcade fire-to-smoke effects lasting six simulation seconds;
water impacts create splashes and lingering ripples, and
neither causes damage or destruction. All motion, prediction and effects are
local, with bounded work and resources. See [bomb controls and limits](../../docs/full-reference.md#f-4e-phantom--iiaf).

Eight static F-5 Tigers occupy mapped military apron way 28670023. Three generic
Airbus-style airliners occupy civilian apron ways 1044518738 and 1044507318.
These are procedural, non-playable decorations with fictional placements, not
an inventory of current airport operations. No external aircraft models, airline
logos or runtime network services are used.

Parking respects apron edges, holes, buildings, traffic routes, slopes and other
aircraft, using clearance radii of 8.5 m for fighters and 24 m for airliners.
Mapped airfield buildings within 100 m of the military apron receive military
hangar styling; other airfield buildings retain civilian styling.

## Landmarks, navigation and traffic

The original eight landmarks include Azadi Tower,
Milad Tower, Golestan Palace, Tabiat Bridge, Saadabad's White Palace, Niavaran
Palace, the University of Tehran gate and Azadi Stadium. The expanded civic district includes the National Garden Gate, Shahrbani Palace and Foreign Affairs Building No. 2. Gold full-map/minimap
markers identify them. The Saadabad model represents the White Palace, not a
detailed reconstruction of every building in the estate. The distant Alborz and Damavand use a separate, non-colliding backdrop.
[alborz.json](alborz.json) contains downsampled [Terrarium elevation data](https://registry.opendata.aws/terrain-tiles/)
from zoom 11, columns 1313–1321 and rows 803–805. Heights use 20 m increments
with finer horizontal spacing around Damavand. Snow and lighting are illustrative.
Run `python3 scripts/scenery/import-alborz.py` from the repository root with Pillow to rebuild it.
See the [terrain credits](../terrain-attribution.md) for attribution.

The Tehran card shows the F-4 at Azadi Tower. Selecting it reveals the
stadium menu background. See the [flight preview images](../../public/previews/README.md) and [landmark references and modeling limits](LANDMARKS.md).

The full map has four display levels: a 2,048-pixel-wide overview through **400%**,
4,096-pixel-equivalent detail above **400–800%**, 8,192-pixel-equivalent detail
above **800–1,200%**, and 16,384-pixel-equivalent detail above **1,200–1,600%**,
with a hard **1,600%** cap. Detail tiles show building
footprints, roads and available street names. Forty curated civic/public POIs,
including Sarband Square, appear progressively
as zoom and label space permit. They exclude businesses and the eight modeled
landmarks. Detail generation is incremental, with a shared 24-tile limit across
all three detail levels, including an in-progress tile; there
are no live map-service requests. See [map rendering and data notes](MAP-DETAIL.md).
The 3D ground retains its 4,096-pixel-wide regional texture (about 12.4 m/pixel),
with locally generated, label-free 8,192 intermediate detail (~6.2 m/pixel)
and 16,384 close detail (~3.1 m/pixel) near the aircraft on Balanced and High.
See the [three-level distance table](../../docs/full-reference.md#tehran-ground-detail-levels). Its altitude/distance transitions are
independent of map zoom. Low uses only the regional texture. Roads, waterways and
land-cover boundaries become sharper; terrain geometry and source coverage do not change.

Decorative cars follow mapped roads, including supported bridges and tunnels,
and preserved one-way routes. Cars share bridge/approach heights with scenery
and continue invisibly underground between tunnel entrances. Explicit cached
car-access restrictions are respected. Balanced
supports up to 120 nearby active cars and High up to 240; Low disables traffic.
Camera-view filtering limits the cars submitted to the instanced drawing batch.
Generic bridges use an estimated 4.5 m underside clearance at mapped vehicle-road
crossings, including stacked levels. Short bridges can extend gradual raised
approaches onto connected source roads. These are scenery estimates rather than
surveyed bridge heights; missing crossings/tags cannot be inferred.

Bridge decks and tunnel entrances are generated only nearby: 1.7 km / 24 active
500 m tiles on Balanced, 2.4 km / 48 on High, disabled on Low, with at most 64
resident completed tiles. Preparation resumes across frames with a 2 ms target;
individual steps can exceed it. Completed geometry and terrain cuts become
visible together. Distant roads retain their original appearance. Geometry uses
estimated heights and generic entrances; aircraft/bomb collision is unchanged.
See [structure behavior and limits](../../docs/full-reference.md#tehran-bridges-and-tunnel-entrances).
Birds are not enabled.

## Rendering and performance

Building batches use 3 / 6 / 10 km draw ranges on Low / Balanced / High, with a
screen-door fade starting at 58% of each range. Building shadows are
limited to nearby batches, approximately 1.5 km. Culling reduces rendering work,
not the memory needed to load the region or its collision data.

Parked aircraft share baked geometry by type in 500 m instance batches, with
700 / 1,400 / 2,500 m visibility ranges on Low / Balanced / High. Ground detail,
traffic and parked-aircraft caches have bounded budgets.

Performance depends on the device and graphics backend. Local benchmark
reports belong in ignored `note/`, not in the runtime specification. Desktop
browser tests and mobile-sized layouts do not establish native phone or iOS
Safari performance; real-phone performance remains unverified.

For scenery measurements, start Vite and run with Node.js 24:

```sh
HEADED=1 node scripts/scenery/measure-region.mjs tehran luxeuil saint-cyr
node scripts/flight/benchmark-map.mjs
```

The scenery probe records loading, construction, asset sizes, sampled JavaScript
heap, draw calls, triangles and frame times. It includes parked aircraft but
excludes the playable aircraft and traffic. Heap measurements exclude GPU memory
and do not represent peak process memory. Outputs are kept in ignored `note/`.

Deterministic views include `?mission=tehran&visual=tehran-city`,
`visual=tehran-desert` and `visual=tehran-north`, alongside landmark, card,
cockpit and exhaust views. Automated checks cover runway render/physics alignment,
takeoff and landing, map controls, all four map display levels, desktop/mobile-sized layouts,
quality settings, lighting and audio.

## Streamed Tehran

The default build resolves 420,780 building features. It starts with the OSM
base, omits twelve bus platforms, updates 34,970 matched footprints, adds
349,603 footprints and replaces 19 building features with sports geometry.
The 29 modeled sports grounds include two outside the municipal boundary.
Eleven use tiered stands. Four sites with uncertain stands get only the mapped
playing surface. The main Azadi Stadium keeps its separate custom model.
Heights for untagged structures, seating tiers and field dimensions are estimates.

The map footer offers the combined database as gzip-compressed JSON. The
`features` array uses local meter coordinates, closed `points` rings, optional
`holes` and above-ground `height` in meters. OSM keys keep the way or relation
prefix and part suffix. New keys use `o`, the first 52 bits of the Overture
identifier in decimal, and a part suffix. The importer checks key uniqueness.
`sports` uses local meter coordinates about each venue's center and a rotation
in radians. Terrain, vegetation and derived tints remain separate build inputs.
The city generator also creates the startup collision index, streamed geometry
and navigation map detail. A missing visual pack never removes its obstacles.

To compare builds, set `TEHRAN_LAYERS` before starting Vite or building.
The default is `buildings,land,roofs,sports,terrain`. Omit `terrain` to use
the original grid. Use `buildings,pilot` for the Azadi–Mehrabad trial.
An empty value uses the OSM inventory with the platform correction. Restart
Vite after any change. All variants use the local city stream.

## Sources and reproduction

- [Overture Maps Foundation Buildings 2026-11-18.0](https://stac.overturemaps.org/2026-11-18.0/buildings/building/collection.json)
  includes © OpenStreetMap contributors and [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints)
  in this region. The [combined geographic database](https://docs.overturemaps.org/attribution/#buildings)
  uses [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  `buildings.gz` stores matched replacements and new rings as flattened
  decimeter pairs. `tree-cells.gz` updates affected vegetation cells.
  `bus-platforms.json` lists typed OSM IDs classified from
  `public_transport=platform` and `bus=yes`.
- `sports.json` contains processed OpenStreetMap pitch, track and stand
  geometry with fitted sections, including supplemental Overpass results from
  December 22, 2026. Preserve the OpenStreetMap attribution and ODbL.
- [ESA WorldCover annual composite](https://esa-worldcover.org/en/data-access),
  N35E051 RGBNIR v200. © ESA WorldCover project 2021 / Contains modified
  Copernicus Sentinel data (2021) processed by ESA WorldCover consortium,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  `land.png` is a filtered and resampled color field. `roofs.gz` maps feature
  IDs to adjusted RGB medians. Bit 24 identifies an interior sample. Other
  estimates use neighborhood colors. No original satellite image is streamed.
- The Vite build needs only the supplied processed files. To refresh them,
  prepare the OSM cache first. Use Python with NumPy, Shapely 2, PyArrow,
  Rasterio and Pillow. The pinned Buildings subset has 482,342 bounding
  boxes intersecting the regional bounds from partition 00420. Supply it
  and a geographic RGBNIR crop with at least 150 m of padding separately.
  The importer verifies the input checksum before writing. Run from the
  project root with paths to those inputs and a local audit directory.

```sh
python3 scripts/scenery/tehran-buildings.py "$BUILDINGS_PARQUET" "$AUDIT_DIR"
python3 scripts/scenery/tehran-colors.py "$SENTINEL_CROP"
python3 scripts/scenery/tehran-relief.py
```

### Original map and terrain inputs

- `map.json`: simplified geometry derived from **© OpenStreetMap contributors**,
  licensed under [ODbL 1.0](https://www.openstreetmap.org/copyright).
- `map-pois.json`: a curated OSM-derived public-place database under the same
  license, with source IDs and approximate centers rather than surveyed entrances.
- `structure-access.json`: OSM-derived explicit car-access exclusions, regenerated
  offline with `python3 scripts/scenery/structure-access.py`.
- `portal-junctions.json`: OSM-derived original junction vertices for Niayesh
  approach way 375989964, restored from `cache/roads.json.gz` after simplification.
  Coordinates use the origin above. Both supplements retain ODbL attribution and
  are bundled into the application; they require no runtime external requests.
- `elevation.json`: resampled [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).
  Source URLs are embedded. Preserve the shared
  [terrain attribution](../terrain-attribution.md), including USGS SRTM/GMTED2010 credits.
- `cache/`: lossless Overpass responses, official OSM API XML and original terrain
  PNGs. `manifest.json` records queries, source timestamps and SHA-256 checksums.
  Public sources include `overpass-api.de`, `maps.mail.ru` and
  `api.openstreetmap.org/api/0.6`.

The OSM merge uses 58 cached inputs. The normalized official-API input is derived
from twelve bounded map responses and eight complete polygon-relation responses,
with their URLs and checksums preserved. Its timestamp identifies assembly time,
not a single Overpass snapshot. Geographic source snapshots do not describe
current airport operations.

`cache/region.json` records bounds, origin and elevation resolution. Import
scripts reject conflicting settings. Successful source files are reused;
`SCENERY_LAYERS` selects a comma-separated subset for targeted requests, and
`OVERPASS_ENDPOINT` selects a public endpoint for missing Overpass layers.
A full merge requires every required layer to be cached.

Run from the repository root with Python/Pillow and Node.js 24:

```sh
python3 scripts/scenery/download-north-api.py --tehran
python3 scripts/scenery/download-scenery.py --tehran
python3 scripts/scenery/import-osm.py data/tehran/cache/osm.json.gz --tehran
python3 scripts/scenery/import-elevation.py --tehran
node scripts/scenery/import-map-pois.mjs
python3 scripts/scenery/structure-access.py
```

The merged `cache/osm.json.gz` is an ignored intermediate that can be regenerated
offline from the preserved sources. Vite packages the processed JSON under
`/3d-plane/data/tehran/`.

## Civic districts and railway

See the [regional supplement](../README.md#regional-trees-land-cover-and-trains)
for offline generation, and [landmarks](LANDMARKS.md#rey) for the distinction
between historical and contemporary Rey. The Rah Ahan train uses a connected
surface route toward the southern boundary. Western station tracks are modeled
separately. Decorative planting and the rolling stock are illustrative.
