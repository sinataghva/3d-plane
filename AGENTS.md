# Project guidance

## Public repository

This is a public, open-source repository. Treat everything committed as publicly
visible. Before committing, inspect the staged diff and file list for secrets,
credentials, tokens, private information, machine-specific paths, and unintended
artifacts. Never commit those items. Preserve source credits and license notices.
Do not commit or push unless the user requests it.

Keep temporary plans, session notes, and working decisions in the ignored
`note/` directory. Keep durable, user-facing documentation in README files.
This file contains shared project guidance and is intended to be tracked.

## Project structure

Open Skies is a Three.js/Vite browser flight simulator with four experiences:
Saint-Cyr/Versailles with a light aircraft, Luxeuil with a Mirage 2000, and
Tehran/Mehrabad with an IIAF F-4 and Golden Crown F-5s, and Paris/Le Bourget
with a Rafale C and Patrouille de France Alpha Jets.
Read `README.md` for current controls, setup, map sources, and automation APIs.

- `src/main.js`: application setup and simulation/render loop.
- `src/ui/missions.js`: scenario selection and mission definitions.
- `src/flight/physics.js`, `src/aircraft/airplane.js`: light aircraft and shared state.
- `src/flight/jetPhysics.js`, `src/flight/jetAttitude.js`, `src/aircraft/mirage.js`: jet handling/model.
- `src/scenery/geography.js`, `src/scenery/terrain.js`, `src/scenery/groundDetail.js`: scenery and surfaces.
- `src/aircraft/phantom.js`, `src/scenery/mehrabad.js`, `src/scenery/tehranLandmarks.js`: Tehran aircraft, airfield and landmarks.
- `src/map/detailMap.js`, `src/scenery/groundTextureDetail.js`: Tehran-only local map/ground texture refinement.
- `src/flight/input.js`, `src/ui/experience.js`, `src/flight/jetControls.js`: flight controls/UI.
- `src/map/worldMap.js`, `src/map/mapViewport.js`, `src/map/destination.js`: map/navigation.
- `data/`: processed scenery and preserved source caches.

Reuse cached geographic data; do not repeatedly download existing source layers.
Gameplay should load local map assets without third-party map API calls.
Respect the Vite `/3d-plane/` base path when referencing assets.

## Parallel subagents

Use parallel subagents proactively when they can meaningfully
improve development speed or quality.

- Split substantial tasks across independent modules, features
  or areas of responsibility.
- Prefer parallel work when changes can be isolated to
  different files with clearly defined interfaces.
- Delegate independent research, implementation, testing
  and review when beneficial.
- Establish shared design decisions before parallel
  implementation to maintain architectural and visual consistency.
- Use successive batches when tasks have dependencies.
- Avoid unnecessary delegation for small, straightforward
  or tightly coupled changes.
- The primary agent is responsible for coordination,
  integration, resolving conflicts and final validation
  against project requirements.

## Aircraft reference sheets

Before modeling a new aircraft, research the variant from several photographic
angles and use ImageGen to make a multi-view reference sheet for the user to
review. Use the approved sheet to build the model and verify its silhouette
from the same angles in the game. For a refresh, capture matching in-game
before-and-after pictures. The local workflow and saved sheets live in
`note/aircraft-reference-sheets/`; start with its README when available.

## Changes and validation

Preserve existing user changes. Keep mobile-only requests scoped to mobile;
do not change desktop layout or behavior unless requested. Check touch controls
and responsive layouts when changing UI. Browser emulation does not establish
that native iOS Safari or Home Screen behavior is correct; report that limitation.

Use Node.js 24, matching deployment. For code changes, run relevant tests plus:

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Always check rendered scenery for z-fighting, including during motion, at low
viewing angles and from a distance. Inspect overlapping surfaces and decals.

For rendering, layout, or input changes, run the affected Playwright tests in
`tests/visual/` and inspect screenshots. Install Chromium with
`npx playwright install chromium` if needed. Update screenshot baselines only
for intentional visual changes, after reviewing the results. Documentation-only
changes do not require the full test suite.

Keep generated test output and build artifacts out of commits. Run checks locally;
GitHub Actions is intentionally limited to building and deploying, without added
lint/test jobs. Check staged contents again before an authorized commit.

### Detecting flight stutters

For changes that can cause frame stalls, replay the affected maneuver in real
time from a fresh page. Include the first appearance of streamed assets and
effects. Assert that the flight reached the intended scene and triggered the
event under test. Fast-forwarding with `step()` can skip the expensive frame.

- Measure wall-clock time between consecutive `requestAnimationFrame` callbacks.
  Record the median and the longest intervals with their flight times. Average
  FPS and even p99 can hide a single freeze.
- Test separately for one long pause and for repeated slow frames. Use both
  millisecond thresholds and the local frame cadence. For a reported regression,
  verify the test fails on the original code and passes with the fix.
- Run timing tests in isolation on desktop and mobile profiles. Verify that
  WebGPU is active and report skipped cases. Keep input, weather, camera and
  quality settings consistent between builds.

Use the Paris departure as a reference and add coverage for other affected
routes or events as needed.

```sh
npm run test:visual -- tests/visual/parisFrameTime.spec.js --workers=1
```
