# Cached geographic scenery

Geographic sources are downloaded during data preparation and reused from
preserved caches. Development scripts can download missing source files;
gameplay never calls external map or elevation APIs. Vite packages all four
regions’ processed map, elevation and scenery JSON files, the Paris ground layer, Tehran's POIs and elevation credits
in the production build. Players load these bundled files from the game's own
website. This is not a guarantee of browser caching or offline play: the app
does not include an offline cache.

## Regional data

| Region | Cached map source | Reproduction |
| --- | --- | --- |
| Saint-Cyr · Versailles | Overpass layers | [Saint-Cyr cache and import commands](saint-cyr/README.md) |
| Luxeuil · Haute-Saône | Overpass layers | [Luxeuil cache and import commands](luxeuil/README.md) |
| Tehran · Mehrabad | Overpass, OSM API, Overture and ESA WorldCover | [Tehran sources and reproduction](tehran/README.md#sources-and-reproduction) |
| Paris Air Show · Le Bourget | Geofabrik Île-de-France PBF | [Paris sources and offline reproduction](paris/README.md#sources-and-offline-reproduction) |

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
