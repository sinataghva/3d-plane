# Prepare a region without registering a flight

Use this offline compiler from the repository root with Node 24 and the normal
`npm ci` dependencies. Use Python 3.9+ with Pillow and Shapely 2. Install
`osmium>=4` for XML or PBF and `pyarrow` for GeoParquet. Use a virtual
environment outside the tracked source tree.

## Try a complete build from the checked-in source cache

```sh
python3 -m pip install Pillow 'shapely>=2' 'osmium>=4'
python3 -B scripts/scenery/draft/prepare.py plan scripts/scenery/draft/examples/local.json
python3 -B scripts/scenery/draft/prepare.py build scripts/scenery/draft/examples/local.json
python3 -B scripts/scenery/draft/prepare.py check scripts/scenery/draft/examples/local.json
npm run dev
```

[View the draft camera](http://127.0.0.1:5173/3d-plane/scripts/scenery/draft/viewer.html?id=sample-local&renderer=webgpu).
Change the `id` to match another recipe. The viewer uses local assets and
requires WebGPU for the 3D pass. Use the slider to revisit a junction and
compare lighting. Inspect the map, the low pass and motion for surface
discontinuities or flicker. A compiled chart still requires visual review.

## Write a recipe

Copy [the sample](examples/local.json) to a new file in `note/`. File paths
resolve relative to the recipe. Use a unique lowercase, hyphenated `id` and
the real airport name and four-character code. Supply geographic bounds in
degrees, south, west, north, east. The origin defaults to the midpoint. Use
`origin: [latitude, longitude]` to keep multiple extents aligned. The
simulator uses local metres east and south. Margin defaults to 100 m.

* Choose `landscape` as `temperate` or `arid`. Explicit pavement or land
  tags take precedence. Untagged taxiways connected to known paved runways
  can inherit pavement within the selected airport. Review the list in
  `airport.inferredPavement`.
* Set `spacingM` to the maximum requested interval. The smallest 129, 257
  or 513 square grid satisfying both axes is selected. `zoom` controls
  Terrarium source detail independently. Review `sourceSpacingM` to avoid
  mistaking interpolated density for survey detail. Split large areas into
  charts before importing. A chart is limited to 100 km per side, 512
  intervals and 256 elevation tiles. The compiler holds a chart and the
  source reader's indexes in memory.
* Specify `departure` as `"longest"` or `{"runwayRef":"12/30","reverse":false}`.
  Omit it for a single verified strip. The reference selects the physical
  runway. Reverse swaps the ends relative to the west-to-east direction
  (south-to-north for a straight north/south strip). Check the resolved
  labels. If the boundary lacks an ICAO tag, supply its reviewed
  `airfieldId`. Ambiguous or missing runway data produces a map-only report
  with exit code 2. No default runway or aircraft is added.
* Optional `corrections` points to a JSON array, for example
  `[{"id":"w1-0","key":"surface","was":null,"value":"grass","reason":"Reviewed field survey"}]`.
  Corrections to surface, ICAO or runway reference require a matching source
  feature and original value. Keep the evidence and recipe together.

## Choose and pin geographic inputs

* Set `osm` to an array such as
  `[{"file":"area.osm.pbf","release":"2026-06-01"}]`. Use a complete
  extract covering the requested margin. XML, PBF and complete Overpass
  JSON with geometry (also .json.gz) can be combined. An existing layer
  manifest is supported as in the sample. Manifest hashes cover uncompressed
  responses. The draft lock additionally covers exact stored bytes.
* For a small query, set `osm` to `"overpass"` and supply a UTC
  `snapshot` such as `"2026-06-01T00:00:00Z"`. Queries use at most
  16 bounded cells. Use a regional extract for larger areas. Respect the
  upstream service's usage policy. Requesting every cell does not establish
  completeness of the underlying map. Review empty or skipped features.
* Optional `buildings` accepts a single source descriptor with a release
  and `credit` including all applicable attribution. Supply an Overture
  WGS84 GeoJSON FeatureCollection or GeoParquet with WKB geometry and stable
  IDs. OSM wins conflicts. Inspect the merge and provenance counts.
* A descriptor can replace `file` with a public HTTPS `url`. Use trusted,
  versioned sources only and optionally supply the expected `sha256`.
  Preserve source retrieval dates with `retrieved` for local inputs.
  `tileCache` can reuse existing x-y.png tiles **only at the stated zoom**.
  Omit it for a new area. New cache keys include zoom, release, URL and
  query. The [terrain credits](../../../data/terrain-attribution.md) travel
  with each chart.
* Builds are offline by default. Pass `--fetch` to download missing
  sources. Rerun after interruption to reuse completed responses. A failed
  query or missing required file stops the build. Inspect changes to
  `lock.json` before using `--repin` to accept new inputs. For a new remote
  snapshot change its release. Use `--minimal` for a geometry comparison
  without buildings and their contacts. Rebuild without the flag to include
  them. Use a second ID for side-by-side comparisons.

## Check the result

The ignored `note/region-drafts/<id>/current/` directory holds normalized
data, credits, the resolved input, source record, compiler output under
`pack/<id>/`, inventory and report. The previous revision stays available
under `previous/`. Run `check` to compare source pins, corrections, local
data, page references, contact checksums, ground coverage and file hashes.
Inspect `report.json` for skipped crossings, confidence, repair counts,
inferred properties and unresolved features. Reported bytes describe
storage or decompression. WebP pixel dimensions are listed separately.
Measure browser and GPU usage during a real pass.

Rebuild a second time without network access and compare both inventories.
Test another ID and a wider extent. Compare draw distance, page turnover,
contact, navigation map and both WebGPU profiles. Follow
[the visual regression guide](../../../tests/visual/AGENTS.md).
Run the offline importer tests with
`python3 -B -m unittest discover -s scripts/scenery/draft`.
Optional format tests skip when their libraries are absent.

This tool has no publish operation. It never writes to the production
catalog, assigns aircraft or copies a draft to the distribution. A later
decision to ship a region requires a separate reviewed definition and
source attribution following [the regional guide](../../../data/README.md).

## Prepare a large continuous chart

Keep one coordinate frame for the chart. Individual cells need no airports.
Use the draft importer to prepare the departure and normalized features.
For a paged build, stage the following files under a fresh
`note/region-drafts/example/build-flight/` directory.

- `example/map.json` contains the normalized map, including the complete
  departure runway. Keep stable feature IDs across source partitions.
- `example/elevation.json` is a small overview of the same bounds, at most
  513 samples on a side. Flight contact inside the chart uses the graded
  full-resolution pages.
- `example/ground.f32` is the high-resolution raster. Supply absolute
  elevations in metres as little-endian Float32, west to east, then north
  to south. Include both outer edges. There are `columns * 64 + 1` posts
  per row and `rows * 64 + 1` rows of posts.
- `input.json` retains the draft's `grid`, `icao` and `departure` fields.
  Add a `terrain` field like this one. Derive the outer grid's geographic
  bounds from the metric corners using the same reference frame. The two
  origins and chart extents must agree.

```json
{
    "raster": "ground.f32",
    "grid": {
        "version": 1,
        "origin": [46, 4],
        "minX": -32768,
        "minZ": -32768,
        "columns": 264,
        "rows": 16,
        "step": 64,
        "datum": 200,
        "revision": 1
    }
}
```

The example spans 1,081.344 × 65.536 km. Set `datum` to departure runway
elevation. The compiler grades complete runway axes, subtracts that datum,
and supplies adjacent samples for normals. Each parent covers up to 8 × 8
cells. Use a new build folder and a unique 16-digit hexadecimal input hash
for each complete build. The separate delivery command below computes the
published content version.

```sh
node scripts/scenery/prepare-cities.mjs 0123456789abcdef example build-flight
node scripts/scenery/delivery.mjs note/region-drafts/example/build-flight/pack/example note/scenery example
```

For terrain iteration only, pass a standalone recipe with the same grid,
raster, complete runway axes (`points`, `width`, `elevation`) and optional
coast mask to `node scripts/scenery/terrainPack.mjs recipe.json staging`.
Raster and mask paths are relative to the recipe. A `dirty` array of
zero-based [column, row] pairs refreshes changed tiles, neighbours and
parents in an existing staging folder with an unchanged grid. Include the
full footprint of any changed grading or coastline. Rebuild dependent
geometry, contacts and ground images before publishing a new version.

The raster reader is bounded. The offline vector builder still reads the
normalized source as a whole. Partition dense input before preparation.
The compiler limits the decoded region JSON to 8 MiB for paged builds,
including permanent features such as airfields and structural roads.
Rolling terrain uses flush tunnel entrances. Existing authored cutouts
and ordinary single-sheet charts keep their original terrain path.

## Coastal terrain and static delivery

Work from a complete, reviewed OSM PBF snapshot with directed coastline
ways. Install Shapely 2 and pyosmium (`osmium`) in the importer environment.
Use the terrain grid JSON with `origin` as latitude and longitude,
`minX` east and `minZ` south in metres, `columns`, `rows`, `step` of 64
and `coverage` as the reviewed south, west, north, east extent in degrees.
The compiler handles up to 65,536 cells of 4,096 metres each.

```sh
python3 -B scripts/scenery/draft/coast.py --source snapshot.osm.pbf --grid grid.json --output note/coast
```

Set the terrain recipe's `coast` path to the resulting `coast.json`.
The compiler resolves land on the left of the ways before clipping tiles.
It rejects missing evidence, open ends within the window and inconsistent
directions. Review source completeness separately since omitted islands may
leave no dangling geometry. Pure cells use a label. Mixed cells keep land
polygons and holes in decimetres. Reruns reuse unchanged masks and sectors.
Coastal ground packs store a checksummed bit per 4,096 m tile in
the departure data, capped at 8 KiB. Only verified sea tiles and parent
tiles composed exclusively of them omit WebP images. Mixed cells retain
islands and holes. Unknown tiles follow the ordinary image path.
Keep the source hash, date and
[OpenStreetMap attribution and ODbL notice](https://www.openstreetmap.org/copyright)
with derived data.

After checking a complete pack, create a separate static directory locally.

```sh
node scripts/scenery/delivery.mjs note/region-drafts/example/current/pack/example note/scenery example
```

The command creates `<output>/<version>/<region-id>/` and prints its
revision. It skips existing revisions. Verify the output before serving
it and treat released revisions as immutable. Serve the output over
HTTPS with CORS for the app origin on a separate host, immutable caching
and ordinary binary responses for `.bin` files. Retain prior revisions
while older clients are active. A reviewed region's `delivery` object takes
the base URL in `root` without a trailing slash and the printed SHA-256
in `version`. Set `terrain` to true only for paged terrain packs.
No upload or catalog change occurs during packaging.

Ground WebP and road gzip pages use 2×2 blocks up to 128 KiB. An explicit
overflow entry can reference a separate member up to 256 KiB. Split larger
members upstream. The browser shares requests and retains up to 64 blocks
or 1 MiB within the scenery budget. Missing or corrupt data fails the
request. The source pages and map, elevation and contact formats remain
independent of this transport.
