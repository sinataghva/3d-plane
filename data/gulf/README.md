# Al Dhafra · UAE

The 421.888 × 380.928 km Gulf chart covers both shores of the Strait of Hormuz. It uses a single geographic frame with a 257 × 257 elevation overview and 4,096 m streamed cells. The overview stores one height sample about every 1.65 km east–west and 1.49 km north–south. Nearby cells supply finer terrain, roads and buildings as you fly. The overview allows distant relief to remain visible without loading the entire detailed map.

Flight and aviation details are illustrative. The interception flight uses runway 31L, the reverse direction of 13R.

## Source credits

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL 1.0, via Geofabrik [GCC states](https://download.geofabrik.de/asia/gcc-states.html)
and [Iran](https://download.geofabrik.de/asia/iran.html). Both source snapshots have replication timestamp 2026-12-25T21:21:35Z. The chart includes inferred building heights and graded runway surfaces.

Two small areas on the south coast of Qeshm use heights interpolated from surrounding samples to remove spikes in the source tile.

Elevation from Mapzen Terrain Tiles / Tilezen, including USGS GMTED2010, SRTM and NOAA ETOPO1. See [terrain attribution](../terrain-attribution.md).

## Local build

Use Node.js 24 and run `npm run dev` from the repository root. Open
`/3d-plane/?mission=al-dhafra`. The checked-in pack supports local play
without rerunning the importer. Run `npm run build` for static hosting.

The adjacent `map.json` and `elevation.json` preserve the departure map
and elevation overview for local scenery tools. The game loads those
layers and the rest of the chart from versioned pages. The separate
`traffic.json` contains road direction data.

The cache directory contains the complete reviewed delivery pack.
`index.json.gz` lists each page and its length, grouped into binary
parts no larger than 32 MiB. The build verifies the chart version and
SHA-256 of each part. Vite serves individual pages from the indexed
parts during development. A production build restores individual files
under `dist/cities/<version>/gulf/` for ordinary static hosting. The
browser requests only the pages it needs.

## Replacing the chart

To regenerate the source pack, use the [Gulf importer](../../scripts/scenery/gulf/README.md).
After reviewing the immutable revision, run the following from the repository root.

```sh
node scripts/scenery/gulf/archive.mjs note/adhafra/pack
```

The input is a directory ending in `<version>/gulf` or a symlink to one.
The command updates the archive, departure map and elevation overview.
Set the delivery version in `region.json` to the new revision. Preserve
the matching grid, departure, credits and provenance. Restart the Vite
server after changing the archive. Keep the existing chart available to
older clients until the release transition is complete.

## Road traffic

After setting the revision, use the importer’s Python environment to run
`python3 scripts/scenery/gulf/traffic.py` from the repository root.
This joins the cached GCC and Iran road permissions to the same compiled
ground feature IDs. It writes the direction index to `data/gulf/traffic.json`.
The game uses that index only with its matching chart revision. Geometry
comes from the streamed ground pages. Unverified roads, bridges, tunnels,
restricted routes and the Al Dhafra airfield perimeter are excluded.
