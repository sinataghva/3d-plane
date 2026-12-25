# Scenery and regional streaming

## Adding or changing a region

- Start with [data/README.md](../../data/README.md), the region's
  `data/*/region.json` and `src/scenery/loadRegion.js`. Check which layers the
  provider supplies. Keep missing optional layers safe and preserve attribution.
- Base shared decisions on coverage, density, projected size and available
  memory. Keep regional features such as `mehrabad.js` and `tehranLandmarks.js`
  separate from loading policy. Keep distant areas cheap as map extent grows.
- Reuse cached sources. Restart Vite after changing source maps or pack
  generation. Check both the 3D world and the navigation map.

## Detail and memory

- Use `projectedDetail.js` to account for zoom and drawing-buffer size. Keep
  coarse coverage until its replacement is ready. Allow for fast turns, rapid
  climbs and a camera following an object away from the pilot.
- In `treeDetail.js`, keep tree positions and silhouettes stable while adding
  detail. Blend road overlays in `groundDetail.js` into the underlying map.
  Trace shared ground textures through `groundTextureDetail.js` and
  `src/map/detailMap.js`. Check forest edges, city limits and tile boundaries
  for abrupt changes.
- Use `sceneryBudget.js` for replaceable pages and district geometry. Account
  for temporary decode memory and release reservations on cancellation, failure
  and eviction. These estimates cover part of memory use. Measure GPU and
  browser memory separately.
- For shared changes, check all four regions. Fly toward and away from dense
  scenery, then return to exercise eviction and reload. Check terrain against
  wheel contact, runway markings and bridge approaches at low angles. Check
  `geography.js` and `terrain.js` together if contact and rendering disagree.
  `tests/visual/regionPortability.spec.js` covers local providers. Exercise
  Paris and Tehran through their own mission tests.
