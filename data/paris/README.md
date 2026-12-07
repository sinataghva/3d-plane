# Paris and Le Bourget

The local flight region spans 48.700–49.040° N and 1.980–2.670° E. Its 50.5 × 37.8 km footprint includes Paris, Versailles, Le Bourget, Charles de Gaulle and Orly. Coordinates are metres east and south of 48.870° N, 2.325° E. Runway surfaces use locally flattened terrain. Scenery and aircraft motion are stylized for the simulator.

## Sources and offline reproduction

Map data and the derived map and urban ground layer are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The input is the [Geofabrik Île-de-France regional extract](https://download.geofabrik.de/europe/france/ile-de-france.html). Keep the original PBF in the ignored regional cache. The manifest records its snapshot, SHA-256, feature counts and counts in four 2 × 2 km samples. The changing latest URL may supply a newer snapshot on a fresh checkout.

The local importer uses pyosmium, Shapely and Pillow. From the repository root, with the original input in place:

```sh
python3 scripts/scenery/import-paris.py data/paris/cache/ile-de-france.osm.pbf --paris
python3 scripts/scenery/import-elevation.py --paris
python3 scripts/scenery/paris-detail.py
```

The importer clips geometry to the playable rectangle and preserves polygon holes. A local ground image carries the fine road and roof pattern. The regional geometry represents major roads, rail, water, land cover and a subset of the building footprints. Buildings compete within spatial cells using footprint area and estimated height; denser areas have smaller cells. The palace source from the Saint-Cyr cache is available when the regional extract lacks its palace tag. The 8-, 16- and 32-column local cartographic pyramid in `public/paris-detail` carries mapped roofs, streets, footpaths and park edges. Compressed building packs preserve eligible footprints omitted from the regional skyline. The game loads nearby packs, builds small spatial batches and registers their collision footprints while resident. The navigation map reaches 1,600%. These derived cartographic and building layers use the same OpenStreetMap credits and ODbL license. Rendered geometry, building heights and collision envelopes are approximate.

The 257 × 257 elevation grid uses cached zoom-11 Terrarium tiles. [Terrain source credits](../terrain-attribution.md) apply. Only processed assets for the selected flight are served during gameplay.
