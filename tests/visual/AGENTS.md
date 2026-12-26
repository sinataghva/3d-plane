# Visual and performance tests

## Reproducible comparisons

- Use the root [Playwright configuration](../../playwright.config.js). Open game
  routes under `/3d-plane/`. Use `?automation=1` for scripted flights and
  wait for both the automation API and the end of scenery loading.
- Match route, inputs, camera, field of view, time, weather, viewport, pixel
  ratio and quality between builds. Verify the actual renderer using
  `canvas[data-backend]`. Report skips and fallback runs separately.
- Inspect screenshots and motion. For LOD changes, descend, bank, climb
  and revisit the area. For mobile UI, exercise touch and both orientations.
  Keep captures and timing traces in ignored output directories.

## Visual quality

Run `npm run test:quality` locally for rendering or mobile changes. It runs
the `@quality` cases sequentially and fails if WebGPU is missing. The regular
visual suite uses the same image checks and can skip unavailable adapters.
Report the quality results alongside timing checks.

- Use `enableTouch(page)` before navigation in Chromium mobile flight tests.
  Verify the coarse pointer and drawing buffer. A narrow desktop window can
  show the same controls. After rotation, measure the projected aircraft
  position once the container catches up with the viewport.
- At LOD transitions compare nearby and distant representations under the
  same light. For mobile clarity compare drawing buffer and display sizes,
  then inspect aircraft, runway and distant buildings at device scale across
  quality settings. Use the HTML interface as a control. Check individual
  markings separately. Recheck crop placement after camera changes.
- For animated effects sample consecutive frames. Isolate wind and camera
  motion with a stationary view and a frozen-wind flight. Keep a known
  good reference and check that reproducing the defect trips the test.

The pixelation and motion review limits are provisional Chromium WebGPU
measurements on Metal. Inspect the captured evidence before adjusting limits.
Keep the limits in both runs when adding new checks.

## Detecting flight stutters

Replay the maneuver in real time from a fresh page. Use
`window.planeAutomation.resume()` and schedule input changes against
`simulationSeconds`. Fast-forwarding with `step()` can skip the expensive
frame. Assert that the flight reached the intended scene and triggered the
event, including the first appearance of a streamed model or effect.

- Measure wall-clock intervals with `performance.now()` on consecutive
  `requestAnimationFrame` callbacks. Record the median and attach the longest
  intervals with their flight times, slowest first. Average FPS and even p99
  can hide a single freeze.
- Test separately for a single pause and repeated slow frames. Combine
  millisecond thresholds with the local frame cadence. Calibrate against
  the affected route. For a regression, verify failure on the original code
  and success on the fix.
- Run timing tests in isolation on desktop and mobile WebGPU profiles.
  Keep screenshots and profiling overhead outside the timed interval.
  Distinguish an emulated mobile profile from measurements on a real phone.

The departure tests replay both turns in all four regions. They check the
detailed Paris A400M, Tehran parked airliners on desktop and Luxeuil shore
reflections. Each run attaches frame timings and event times.

```sh
npm run test:visual -- tests/visual/departureFrameTime.spec.js --workers=1
```
