# Aircraft models and rigs

## Reference and approval

- Before modeling a new aircraft, research the exact variant from multiple
  photographic angles. Check published dimensions, operator, markings and
  configuration. Save sources and credits alongside the references.
- Use ImageGen to prepare a consistent multi-view sheet for user review.
  Resolve discrepancies against photographs and scale drawings. Build from
  the approved sheet and verify the silhouette from matching in-game views.
  Start with `note/aircraft-reference-sheets/README.md` when available.
- For a refresh, capture the existing model before editing it. Show matching
  before-and-after views with the same pose, camera, field of view and light.

## Assets and animation

- Follow [the Blender asset guide](../../public/aircraft/README.md) for the
  relevant airframe. Rebuild only affected assets and preserve manual edits.
  The source sections use metres, +X forward, +Y up and +Z starboard.
- Preserve the exported `airframe` and `joint` properties and the Atlas axis
  conversion. Check `src/aircraft/fleet.js` for binding and `capabilities.js`
  for shared behavior. Keep the procedural fallback usable.
- Check hinges, gear contact, cockpit visibility, markings and moving parts.
  Compare the close and distant silhouettes during approach and departure.
- In `aircraftDetail.js` and `parkedDetail.js`, reuse compatible assets while
  preserving each aircraft's livery, numbers and independent animation. Test
  a switch of aircraft and a reload after eviction. Verify that releasing a
  parked or display copy leaves the active aircraft intact.
