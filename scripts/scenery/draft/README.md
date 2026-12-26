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
