# Open Skies scenery assets

The two Tehran practice sheds share a segmented building. Four vehicles share one tracked model. Their damaged versions use separate meshes. The live range supplies the positions, patrol paths, damage and reset events. The procedural objects remain available when loading fails.

The nine landmark pairs use the existing regional geometry and map coordinates. Each GLB adds vertex paint and architectural details in Blender. In-game placement, collision and the separate gardens, approaches and flags remain in the scenery code. Model origins are local to the existing landmark transforms. The three formation proxies use the current F-5, Alpha Jet and A400M airframes.

## Rebuilding

Run from the repository root with Node 24, the project dependencies and Blender 5 on the command path.

```sh
node scripts/scenery/landmark-source.mjs
blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/build_assets.py
blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/distance.py
```

Append `-- shed rubble armor wreck` to the second command to rebuild only the practice targets. The generators write intermediate data and editable Blender scenery files under the ignored `note/graphics-migration/refresh/` folder. Rebuilding replaces generated files. Save any manual Blender edits separately.

The runtime reads painted meshes from this folder. Each landmark must retain its `base` mesh in both exports. Keep metre scale and the original local origin. Sheds use `wall1`, `wall-1`, `gable1`, `gable-1`, `roof1` and `roof-1` for collapse. Test new exports with the scene asset tests and inspect moving views on both renderers.

## Sources

Scenery uses © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. See the [map sources and reproduction notes](../../data/README.md), [terrain attribution](../../data/terrain-attribution.md) and [aircraft asset notes](../aircraft/README.md). The practice props are original game geometry. No reference photographs are distributed with these meshes.
