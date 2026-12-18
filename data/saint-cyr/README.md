# Saint-Cyr · Versailles scenery

`map.json` contains the processed OpenStreetMap scenery. `elevation.json` contains
the 129 × 129 regional height grid. `cache/` preserves original OSM layer responses,
the source manifest and six Terrarium elevation tiles. Keep original cache files;
only the merged `osm.json.gz` intermediate is regenerable and ignored.

See [shared data documentation](../README.md) and
[elevation attribution](../terrain-attribution.md) for provenance and licenses.

## Château and gardens

Saint-Cyr and Paris use the same [château](../../src/scenery/parisChateaux.js),
[gates](../../src/scenery/parisGates.js) and
[garden layout](../../src/scenery/versaillesGardens.js). Keep future Versailles
changes in these shared models. Each flight projects the site from its own map
origin and fits the terraces to its local elevation grid.

The garden follows the cached OpenStreetMap pool and avenue outlines. The
planting patterns, fountain sculptures and jets are simplified, with the
[estate’s guide to the parterres](https://en.chateauversailles.fr/discover/estate/gardens/parterres-and-paths)
as a visual reference. The simulator draws them locally.

## Reproduce the scenery

From the repository root, merge the cached OSM layers, then rebuild the map and elevation grid. The elevation importer requires Pillow.

```sh
python3 scripts/scenery/download-scenery.py --saint-cyr
python3 scripts/scenery/import-osm.py data/saint-cyr/cache/osm.json.gz --saint-cyr
python3 scripts/scenery/import-elevation.py --saint-cyr
```

The first command reuses existing downloads. Gameplay loads the processed assets from the game’s own site.

## Estate and suburban scenery

The [regional supplement](../README.md#regional-trees-land-cover-and-trains) adds
mapped tree candidates from the cached Paris extract, seeded planting and two
rail services. One crosses Versailles-Chantiers toward Saint-Cyr and
Saint-Quentin. The second runs out of Versailles Rive Droite through Montreuil.

The two flights share local plans for the [stables](https://www.chateauversailles.fr/decouvrir/domaine/grande-ecurie),
[Orangerie](https://en.chateauversailles.fr/discover/estate/gardens/orangery)
and [Trianon estate](https://en.chateauversailles.fr/discover/estate/estate-trianon).
Positions are reprojected to each origin and fitted to the local terrain.
Courts, roofs, façades, planting and statues are original simplified interpretations.
The station studies use the [Versailles-Chantiers project description](https://www.garesetconnexions.sncf/sites/default/files/field_files/2014-12/dp_15_10_2014_versailles_chantiers1.pdf)
and the venue uses the [regional inventory](https://inventaire.iledefrance.fr/dossier/IA78002334).
