# Flight assets

The active flight and display aircraft use painted Blender airframes. The game keeps its own flight dynamics, instruments, weapons, gear animations, lights and formation identifiers. Procedural aircraft remain available for scenery, the original-model comparison and failed asset loads.

| Asset | Airframe | Moving parts on the Blender model |
| --- | --- | --- |
| `mirage.glb` | Mirage 2000-5F, EC 1/2 Cigognes | Elevons and rudder |
| `phantom.glb` | IIAF F-4E Phantom II | Trailing-edge panels |
| `f5.glb` | Golden Crown F-5E | Ailerons, stabilators and rudder |
| `alpha.glb` | Patrouille de France Alpha Jet E | The simulation attaches the individual Athos numbers and landing gear |
| `robin.glb` | Robin DR400/140B | Propeller, flaps, ailerons, stabilator and rudder |
| `atlas.glb` | Airbus A400M Atlas | Four independently rotating propellers |
| `rafale.glb` | Rafale C Solo Display 2025 | Canards, elevons and rudder |

The Rafale and the generated equirectangular sky `day.webp` are separate outputs of the original aircraft study. Environment rotation and intensity change with the time of day.

## Regenerating the six airframes

Start the Vite development server on port 5173. From the project root, use Node 24, Playwright Chromium and Blender 5.

```sh
node scripts/aircraft/paint.mjs
blender --background --factory-startup --python-exit-code 1 --python scripts/aircraft/build.py
```

Append `-- mirage` or a space-separated list of asset names without extensions to the Blender command for a selective rebuild. The first script bakes the project's own canvas liveries and insignia into local PNGs. The second builds the geometry from dimensional sections, saves editable projects with packed textures in `note/fleet-redesign/models/` and replaces the corresponding GLBs. Save manual Blender edits separately before regenerating.

The source sections use metres with +X forward, +Y up and +Z starboard. Each exported mesh stores its aircraft ID in `airframe` and its animation target in `joint`. Keep both custom properties on export. The simulator binds the meshes by joint name, including a quarter turn for the Atlas. Check control deflection, propeller movement, view switching and formation markings after changing pivots.

See the [Paris aircraft and display references](../../data/paris/README.md#aircraft-and-air-show) and the [main project](../../README.md).
