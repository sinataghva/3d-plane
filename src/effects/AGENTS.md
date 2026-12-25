# Flight and environmental effects

## When an effect should appear

- Use the weather state in `src/flight/weather.js`. Random weather is chosen
  for a new flight. Preserve it on resume and let settings changes blend.
  Check transitions below, inside and above clouds, including an oblique
  view across the horizon for horizontal bands.
- Keep commanded display smoke, engine heat, wing condensation and contrails
  independent. Check engine power, humidity, altitude and maneuver conditions
  in `engineHeat.js` and `condensation.js`. Test when each effect should stop.
- Check timing across pause, resume, retry and aircraft changes. Repeated
  triggers should stay within the effect's particle and object limits.

## First use and cleanup

- Use `aircraftReflection.js` and `shoreReflection.js` for the separate water
  passes. Check a brief glimpse of distant water and a sustained low pass
  with aircraft, buildings and terrain in view. Keep partial reflections
  hidden until the first complete frame is available.
- Bound offscreen work and restore render targets, visibility and camera
  layers after a pass, including interrupted draws. Check desktop, touch
  and fallback paths when changing `cloudVolume.js` or `clouds.js`.
- For impacts, measure the first crash from the chase camera and retry in
  the same session. `wreckage.js` borrows intact geometry from the live
  aircraft. Dispose only resources owned by the wreck. Verify the aircraft
  reappears intact and repeat the crash to check for leaks.
