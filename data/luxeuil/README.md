# Luxeuil – Saint-Sauveur scenery

- `map.json`: projected and simplified OSM geometry, **© OpenStreetMap
  contributors**, [ODbL 1.0](https://www.openstreetmap.org/copyright).
- `elevation.json`: 257 × 257 resampled Terrain Tiles heights. Source URLs are
  embedded; provider credits and licenses are in the [elevation attribution](../terrain-attribution.md).
- `cache/`: 21 original successful Overpass responses and nine original zoom-11
  Terrarium PNG tiles. The five building areas overlap only at their boundaries;
  import deduplicates OSM element identifiers. Dense queries were split to avoid
  public-service timeouts. Successful source files are never fetched again.
- `cache/manifest.json`: source query bodies, SHA-256 checksums of the decoded
  responses, element counts and OSM snapshot timestamps. Responses came from the
  public overpass-api.de, Private.coffee (legacy kumi.systems), and VK Maps
  endpoints listed on the [OSM Overpass wiki](https://wiki.openstreetmap.org/wiki/Overpass_API).

The source snapshots span **2026-07-28 to 2026-09-19**; download date is not the
same as every source snapshot date. This is not live operational airbase data.
Bounds are 47.69–47.89 N, 6.20–6.54 E. The importer keeps building footprints of
at least 30 m² after simplification. When OSM supplies neither height nor floor
count, footprints below 35 m² are drawn at an estimated 5 m and larger buildings
at 8 m. Missing widths use category defaults. Terrain is flattened around
runways by the runtime. The same data drives scenery, map and collision queries.

From the repository root, reproduce entirely from this cache:

```sh
python3 scripts/scenery/download-scenery.py --luxeuil
python3 scripts/scenery/import-osm.py data/luxeuil/cache/osm.json.gz --luxeuil
python3 scripts/scenery/import-elevation.py --luxeuil
```

Pillow is needed for elevation import. The merged `cache/osm.json.gz` is an ignored,
regenerable intermediate; all original source layers remain preserved.

For the playable Mirage and its controls, see the [Luxeuil flight overview](../../README.md#luxeuil--haute-saône).

## Map and ground detail

The full map uses a 2,048-pixel overview through 400% zoom. Above 400% and
up to the 800% cap, it redraws visible tiles at 4,096-pixel equivalent width
(6.21 m/pixel). Labels come from local place and street names. The radar
keeps the overview.

The 3D ground uses separate, label-free textures. On approach or descent,
the distances below run from the start of a blend to full detail. Horizontal
distance and altitude above local ground both affect the blend. The aircraft
is the reference point during flight and the camera is used in Photo mode.

| Layer | Equivalent width | Ground resolution | Balanced distance | High distance | Altitude |
| --- | ---: | ---: | ---: | ---: | ---: |
| Regional | 4,096 px | 6.21 m/pixel | Everywhere | Everywhere | All |
| Intermediate | 8,192 px | 3.10 m/pixel | 1,200 → 900 m | 1,500 → 1,250 m | 950 → 550 m |
| Close | 16,384 px | 1.55 m/pixel | 800 → 400 m | 1,180 → 600 m | 500 → 250 m |

Low uses the regional texture alone. Balanced and High generate nine
intermediate tiles and one moving close window from the existing geometry,
with a shared upload budget. Coarser detail remains visible while new areas
load. The two local layers together account for about 39 MiB of texture and
canvas storage once active.

## Roads and river crossings

The preserved OpenStreetMap road cache supplies one-way, junction and lane
tags. Closed roundabouts retain their entry and exit vertices and render as
roads around a central island. Cars follow mapped directions. Lane counts
are retained as metadata. Traffic still uses a single path per permitted
direction, with up to 10 cars on Balanced, 20 on High and none on Low.

Eight road crossings have raised decks and carry traffic on Balanced and
High. Each uses a continuous 65 m approach on both banks. The modeled rise
above local terrain is 2.2 m, except for the crossing north of the airfield,
where 2.4 m keeps the underside clear of sloping terrain. These heights are
visual estimates. Distant crossings and Low use the flat map.

| River or location | OpenStreetMap bridge ways |
| --- | --- |
| Lanterne | 224445052, 224990868 |
| Durgeon | 860060043, 323801489 |
| North of the airfield | 113117397 |
| Planey | 251124285 |
| Combeauté | 309534293, 309522970 |

Other bridge and tunnel segments remain excluded from traffic.

## Town, countryside and railway

The [regional supplement](../README.md#regional-trees-land-cover-and-trains) adds
woodland, fields, streamside planting and a local train that stops at
Luxeuil-les-Bains. Carriages disappear individually inside the mapped tunnel.
The Breuchin crossing uses the same elevation for rail ribbons and wheels.
The Lac des Sept Chevaux shoreline follows the level of its water surface.

Local silhouettes draw on the [basilica](https://www.luxeuil-vosges-sud.fr/sit/basilique-saint-pierre),
[heritage walk](https://hautesaonetourisme.com/sinspirer/patrimoine-de-haute-saone/balades-en-ville/balade-patrimoniale-a-luxeuil/),
[thermal establishment](https://patrimoine.bourgognefranchecomte.fr/dossiers-inventaire/etablissement-thermal-ia70001126)
and [thermal park](https://patrimoine.bourgognefranchecomte.fr/dossiers-inventaire/parc-thermal-ia70001136).
Roof profiles and attached wings are estimated. The spa follows the mapped
complex by the pool. Its main relation has a generic retail classification.
