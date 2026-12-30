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

Open Skies is a reusable Three.js/Vite browser flight simulation engine.
Saint-Cyr, Luxeuil, Tehran, Paris and Al Dhafra showcase its capabilities.
Keep shared behavior in engine modules and select it through
[mission definitions](missions/README.md). Keep geography in region files.
Aim for realistic visuals, gradual detail transitions and smooth flight on
Mac and mobile. Keep memory bounded as the mapped area grows.

Read [README.md](README.md) for controls, setup and map sources. See the
[flight automation API](docs/full-reference.md#machine--agent-controls) for
scripted flights. Run commands from the repository root. In directory guides,
resolve bare filenames locally and paths starting with a directory from the
repository root.

Read the relevant directory guides before editing their code. For work
spanning several areas, apply each guide to its part of the change.

| Area | Local guidance |
| --- | --- |
| [Rendering](src/rendering/AGENTS.md) | WebGPU, shaders, quality and recovery |
| [Scenery](src/scenery/AGENTS.md) | Regional data, streaming and level of detail |
| [Aircraft](src/aircraft/AGENTS.md) | Reference sheets, models, rigs and parked aircraft |
| [Flight](src/flight/AGENTS.md) | Simulation timing, handling and ground contact |
| [Effects](src/effects/AGENTS.md) | Weather, reflections, particles and impacts |
| [Visual tests](tests/visual/AGENTS.md) | Playwright, comparisons and frame stalls |

### Entry points

- `src/main.js`: application setup and simulation/render loop.
- `missions/*/mission.json`, `scripts/missions.mjs`, `src/missions/catalog.js`: flight definitions, validation and lookup.
- `src/launch.js`, `src/ui/missionPicker.js`: startup and selection.
- `data/*/region.json`, `src/scenery/regions.js`: regional metadata and pack paths.
- `src/display/`: formation flights, aircraft handoff and Atlas controls.
- `src/flight/input.js`, `src/ui/experience.js`, `src/flight/jetControls.js`: flight controls/UI.
- `src/map/worldMap.js`, `src/map/mapViewport.js`, `src/map/destination.js`: map and navigation.
- `data/`: processed scenery and preserved source caches.

Reuse cached geographic data; do not repeatedly download existing source layers.
Gameplay should load local map assets without third-party map API calls.
Respect the Vite `/3d-plane/` base path when referencing assets.

Before modeling a new aircraft, get user approval of a multi-view reference
sheet. Follow the [aircraft workflow](src/aircraft/AGENTS.md) for new models
and refreshes, including work in `scripts/aircraft/` and `public/aircraft/`.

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
`tests/visual/` and inspect screenshots. For rendering or mobile changes, run
[`npm run test:quality`](tests/visual/AGENTS.md#visual-quality) and report
unresolved findings before handing off for review. Install Chromium with
`npx playwright install chromium` if needed. Update screenshot baselines only
for intentional visual changes, after reviewing the results. Documentation-only
changes do not require the full test suite.

Keep generated test output and build artifacts out of commits. Run checks locally;
GitHub Actions is intentionally limited to building and deploying, without added
lint/test jobs. Check staged contents again before an authorized commit.

For changes that can cause frame stalls, follow the
[real-time replay checks](tests/visual/AGENTS.md#detecting-flight-stutters)
on desktop and mobile WebGPU profiles. Check single pauses and repeated slow
frames, including the first time an asset or effect appears.
