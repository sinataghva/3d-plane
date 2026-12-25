# Flight simulation

## Timing and state

- Keep simulation updates independent of rendering. Use the fixed 60 Hz
  clock in `simulationClock.js` and preserve aircraft-specific substeps.
  Check the same maneuver at different display refresh rates.
- Check units before changing speeds, lift or instruments. The Robin uses
  arcade speed units. Jet speed is stored in metres per 60 Hz tick. Reuse
  `flightMetrics.js` for conversions and altitude above terrain.
- Start with `physics.js` for shared state, Robin handling and mesh sync.
  Jet handling spans `jetPhysics.js`, `jetAttitude.js` and `rafale.js`.
  Check callers under `src/display/` before changing shared attitude math.
- Keep keyboard, touch and automation inputs consistent. For new state,
  decide what resets on retry, aircraft handoff and recovery. Check
  `recovery.js` and the automation snapshot in `src/automation/automation.js`.

## Ground contact and takeoff

- Scale ground pitch limits with each aircraft's takeoff speed. Check that
  full back pressure at taxi speed keeps the nose down, rotation occurs about
  the main wheels and braking settles the nose again.
- Verify wheel, tail and store clearance on the rendered model, including
  sloped terrain and the first frames after liftoff. Keep visual pivot
  corrections separate from simulated altitude and collision state.
- For shared handling changes, exercise the Robin, Mirage, Phantom and Rafale.
  Extend `groundRotation.test.mjs` for ground behavior. Check normal takeoff,
  aborted takeoff, landing and crash recovery where affected.
