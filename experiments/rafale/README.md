# Rafale C render study

Start the [local development server](../../README.md#run-locally) with Node 24 and open
[the comparison](http://127.0.0.1:5173/3d-plane/experiments/rafale/).
This standalone viewer stays outside the production Vite entry points.

Use **A** through **D** to switch in place. Drag to orbit, scroll or pinch to zoom,
and use the camera menu for matching views. **R** resets the camera and **H**
hides or restores the interface. Tap the image to restore hidden controls.

| Key | Aircraft | Lighting and renderer |
| --- | --- | --- |
| A | Game geometry and paint | WebGL 2 with the Paris daytime light preset |
| B | Same as A | WebGL 2 with a different sun angle, sky reflections and adjusted exposure |
| C | Blender GLB | Same settings as B |
| D | Same GLB | WebGPU with optional ambient occlusion, bloom, vignette and FXAA |

Switch off **Effects** in D for the closest comparison with C. D checks the
actual renderer backend. An unsupported browser keeps the last working WebGL view
or opens C for a direct D link. All views share the same fixed panorama and
aircraft-scale shadow camera. The three-quarter view banks the jet. The other
presets level it for inspection.

FPS counts browser animation frames. First frame estimates the time from the first
selection of each view through the next two animation frames, including any
asset downloads and shader setup. Shared resources are cached. Reload with a
specific hash (for example `#D`) to start with that variant. This is a static
flight-pose model study. City rendering, flight physics, animated controls,
landing gear and live weather are outside the comparison.

## Rebuild the aircraft

With Vite on port 5173, run these from the repository root. The paint step uses
Playwright Chromium. Set the Blender executable path for your platform if needed.

```sh
node experiments/rafale/paint.mjs
blender --background --factory-startup --python-exit-code 1 --python experiments/rafale/build.py
```

The Python script starts from an empty scene in its own Blender process.
It creates a packed editable project in `note/rafale-poc/Rafale-C.blend`
and exports `rafale.glb` beside this README. Save manual edits under another
name before regenerating. Tested with Blender 5.3.1. The model uses the
[Paris aircraft references](../../data/paris/README.md#aircraft-and-air-show)
and reuses the project's [display artwork](../../src/aircraft/parisJetPaint.js).
Small panel details and cockpit fittings are illustrative.

## Rebuild the sky

The included WebP is a local equirectangular cloud panorama. Its offline
generator uses a C++17 compiler and the libwebp command line encoder.

```sh
mkdir -p note/rafale-poc
c++ -O3 -std=c++17 -pthread experiments/rafale/sky.cpp -o note/rafale-poc/sky
note/rafale-poc/sky > note/rafale-poc/sky.ppm
cwebp -quiet -q 96 note/rafale-poc/sky.ppm -o experiments/rafale/sky.webp
```
