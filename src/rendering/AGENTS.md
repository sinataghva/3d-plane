# Rendering

## Renderer and quality

- Use WebGPU for visual reviews and performance comparisons. Confirm
  `canvas[data-backend]` reports `webgpu`. Check the WebGL 2 fallback separately
  when changing shared materials, startup or device recovery.
- Start with `src/rendering/scene.js` for render order and lighting,
  `flightQuality.js` for automatic tier selection and `renderQuality.js` for
  resolution limits. Pin the tier during comparisons. Test Auto separately.
- Preserve the user's quality preference across fallback and recovery. Check
  `backend.js`, `runtimeFallback.js` and `src/flight/recovery.js` together.

## Keeping frames smooth

- In `flightNodes.js`, reuse shader graphs across equivalent materials. Read
  each object's changing values through uniforms, material references or
  instance attributes. Check two aircraft at different fade levels together.
- Profile first use as well as steady flight. A small number of GPU pipelines
  can still involve many expensive Three.js node builds. Time the main draw,
  shadow pass and reflections separately when narrowing down a stall.
- Track the lifetime of render targets, textures, bindings and instance buffers.
  Release owned resources on eviction, resize and restart. Keep shared resources
  alive until the last consumer releases them.
- For lighting and shadow changes, inspect a low pass, a bank and a climb at
  different sun angles. Look for moving shadow boundaries, shimmer and seams.
  Check `tests/visual/graphicsMigration.spec.js` for renderer transitions.
