# Saint-Cyr · Versailles scenery

`map.json` contains the processed OpenStreetMap scenery. `elevation.json` contains
the 129 × 129 regional height grid. `cache/` preserves original OSM layer responses,
the source manifest and six Terrarium elevation tiles. Keep original cache files;
only the merged `osm.json.gz` intermediate is regenerable and ignored.

See [shared data documentation](../README.md) and
[elevation attribution](../terrain-attribution.md) for provenance and licenses.

## Reproduce the scenery

From the repository root, merge the cached OSM layers, then rebuild the map and elevation grid. The elevation importer requires Pillow.

```sh
python3 scripts/scenery/download-scenery.py --saint-cyr
python3 scripts/scenery/import-osm.py data/saint-cyr/cache/osm.json.gz --saint-cyr
python3 scripts/scenery/import-elevation.py --saint-cyr
```

The first command reuses existing downloads. Gameplay loads the processed assets from the game’s own site.
