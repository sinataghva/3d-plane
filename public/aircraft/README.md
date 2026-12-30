# Flight assets

The active flight and display aircraft use painted Blender airframes. The game keeps its own flight dynamics, instruments, weapons, gear animations, lights and formation identifiers. Procedural aircraft remain available for scenery, the original-model comparison and failed asset loads.

To fly an existing model, choose its [aircraft ID](../../src/aircraft/capabilities.js) in a [mission definition](../../missions/README.md#aircraft-and-activities). The [roster](../../src/aircraft/roster.js) checks which aircraft can launch or take over. A parked model stays part of the scenery.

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

## Al Dhafra

The six EC 1/7 Provence Rafales use two original interpretations of
escadrille markings, three aircraft in each. The references for A and B
are [SPA 15 Casque de Bayard](https://www.traditions-air.fr/unit/photo/015.htm)
and [III/7(6) Tête de Furie](https://www.traditions-air.fr/unit/photo/003-7-6.htm),
respectively. Provence Six flies B. The Paris display Rafale keeps its own
model and paint.

The local Blender exports under `provence/` serve the following roles.

| Directory | In flight |
| --- | --- |
| `rafale/` | `b-full.glb` and `b-compact.glb` share the player’s station layout. |
| `parking/` | The five teammates use `near.glb` and `far.glb` from the taxi queue through airborne patrol. |
| `mica/` | The generic arcade missile uses two levels of detail. Keep `stations.json` aligned with the wing stores when changing the rig. |
| `shahed/` | `full.glb` and `compact.glb` supply the drone models. |

### Player Rafale finishing pass

The Solo Display and Provence player exports have separate paint, crew and
markings. Both use a simplified version of the original Mistral studio pilot
with a helmet inspired by the [LA100 reference collection](https://www.flightgear.ch/ch-la100).
The name and patch are fictional. Paris keeps its white helmet, gold harness
and display livery. Only the player models contain the close-up crew. Leave
the teammate and missile assets on their existing distance tiers.

The finished GLBs are self-contained. To repeat the offline process, use the
original unweathered exports from revision `458126ed` as `baseline/rafale.glb`,
`baseline/b-full.glb` and `baseline/b-compact.glb` under a working directory
named by `$work`. The conversion also requires the separate Blender studio
source `Mistral.blend`, which is outside the public distribution. Retain the
converted pilot fragments when iterating on paint alone.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/aircraft/rafalePilot.py -- Mistral.blend "$work"
for model in "$work"/baseline/{rafale,b-full,b-compact}.glb; do
    node scripts/aircraft/rafalePaint.mjs "$model" "$work/paint"
done
node scripts/aircraft/rafaleRefresh.mjs "$work" public/aircraft public/aircraft/provence/rafale
```

This last step replaces the three player exports. The final argument preserves
the finished Provence fin and fuselage textures from each current model,
including the swept rudder seam and roundels on the curved intake shoulders.
Omit it only to regenerate the original paint. The script combines the nozzle
parts and fits the glazing seal. The shared flight rig animates the rudder
between the fixed root and the antenna housing. Teammates use static meshes
with the markings baked into both distance tiers.
The build derives the compact Solo Display textures from the full model.
The [cockpit](../cockpits/README.md) is a separate load.
