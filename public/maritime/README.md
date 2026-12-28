# Civilian ships

Solaire and Sirocco Bay are original Open Skies designs. The Gulf flight uses the two local glTF libraries as above-water scenery. Each library includes three overlapping meshes named LOD0, LOD1 and LOD2. Show one level at a time or use complementary coverage during a transition. Units are metres, +X points forward, +Y points up and the loaded waterline is at zero.

| Model | Length × beam | Close triangles | Medium | Far |
| --- | --- | ---: | ---: | ---: |
| Solaire · container.glb | 300 × 46 m | 74,754 | 5,712 | 586 |
| Sirocco Bay · tanker.glb | 330 × 60 m | 61,714 | 3,124 | 350 |

Rebuild from the repository root with Blender 5.3. The first two commands create editable studies locally. The third exports all six meshes with indexed geometry and vertex colours.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/maritime/container.py
blender -b --factory-startup --python-exit-code 1 -P scripts/maritime/tanker.py
blender -b --factory-startup --python-exit-code 1 -P scripts/maritime/export_lods.py
```

The game shares meshes across the fleet. Camera distance, altitude, zoom and rendering resolution determine the detail level for each vessel. The fictional routes are defined in `src/scenery/gulfShipping.js`. With the Gulf chart built locally, run `node scripts/maritime/checkShipping.mjs` to check spacing and shoreline clearance.
