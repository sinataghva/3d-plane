# Paris and Le Bourget

The local flight region spans 48.700–49.040° N and 1.980–2.670° E. Its 50.5 × 37.8 km footprint includes Paris, Versailles, Le Bourget, Charles de Gaulle and Orly. Coordinates are metres east and south of 48.870° N, 2.325° E. Runway surfaces use locally flattened terrain. Scenery and aircraft motion are stylized for the simulator.

## Sources and offline reproduction

Map data and the derived map and urban ground layer are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The input is the [Geofabrik Île-de-France regional extract](https://download.geofabrik.de/europe/france/ile-de-france.html). Keep the original PBF in the ignored regional cache. The manifest records its snapshot, SHA-256, feature counts and counts in four 2 × 2 km samples. The changing latest URL may supply a newer snapshot on a fresh checkout.

The local importer uses pyosmium, Shapely and Pillow. From the repository root, with the original input in place:

```sh
python3 scripts/scenery/import-paris.py data/paris/cache/ile-de-france.osm.pbf --paris
python3 scripts/scenery/import-elevation.py --paris
python3 scripts/scenery/paris-detail.py
python3 scripts/scenery/paris-quays.py
```

The importer clips geometry to the playable rectangle and preserves polygon holes. A local ground image carries the fine road and roof pattern. The regional geometry represents major roads, rail, water, land cover and a subset of the building footprints. Buildings compete within spatial cells using footprint area and estimated height; denser areas have smaller cells. The palace source from the Saint-Cyr cache is available when the regional extract lacks its palace tag. The 8-, 16- and 32-column local cartographic pyramid in `public/paris-detail` carries mapped roofs, streets, footpaths and park edges. Compressed building packs preserve eligible footprints omitted from the regional skyline. The game loads nearby packs, builds small spatial batches and registers their collision footprints while resident. The navigation map reaches 1,600%. These derived cartographic and building layers use the same OpenStreetMap credits and ODbL license. Rendered geometry, building heights and collision envelopes are approximate.

The 257 × 257 elevation grid uses cached zoom-11 Terrarium tiles. [Terrain source credits](../terrain-attribution.md) apply. Only processed assets for the selected flight are served during gameplay.

The central Seine follows its mapped banks and islands. The game uses a nominal 27.92 m water datum in central Paris and an approximate lower promenade. The [Vigicrues Austerlitz gauge reference](https://www.vigicrues.gouv.fr/uploads/RIC/RIC_SPC_SMYL.pdf#page=69) and the [City of Paris river guidance](https://www.paris.fr/pages/travaux-trafic-fermetures-41/) provide the reference. The esplanade tree positions come from the same cached OpenStreetMap extract.

## Landmarks and airport scenery

The Eiffel Tower, Arc de Triomphe, Sacré-Cœur, Les Invalides, Notre-Dame, Grande Arche, Louvre pyramid and Le Bourget museum frontage are original procedural models. The city models replace identified OSM footprints where appropriate. Versailles uses its surveyed palace outline, the gardens and the Grand Canal. Orly and Charles de Gaulle use mapped terminal and runway geometry. The museum and spectator flags are a stylized show setting. The tower uses the [Eiffel Tower operator’s published dimensions](https://www.toureiffel.paris/fr/le-monument/chiffres-cle). The courtyard, long wings and gilded dome at Les Invalides follow the [Musée de l’Armée’s architectural guide](https://www.musee-armee.fr/fileadmin/user_upload/Documents/Support-Visite-Fiches-Presentation/MA_fp-eglise-royale.pdf). The frontage takes inspiration from [the museum’s description of its Art Deco terminal](https://www.museeairespace.fr/wp-content/uploads/sites/2/2016/07/dossier-presse-aerogare-museeairespace-130531.pdf).

The Rafale C and Alpha Jet E are original Three.js models. Scale and silhouettes follow Dassault’s [Rafale](https://www.dassault-aviation.com/en/group/about-us/civil-and-military-aircraft/) and [Alpha Jet](https://www.dassault-aviation.com/fr/defense/soutien-militaire/avions-soutenus/alpha-jet/) references. The single-seat canopy, fin and exhaust placement follow the external profiles in [Dassault’s 2024 annual report, page 26](https://dassault-aviation.publispeak.com/2024-annual-report/assets/files/2024-Annual-Report.pdf#page=26) and [Revell’s Rafale C scale drawings, pages 26–27](https://downloads.revell.com/Manuals-Modelkits/CM_03901.pdf#page=26). The original paint follows [Antonin JLY’s 17 June 2025 Solo Display photograph](https://commons.wikimedia.org/wiki/File:Dassault_Rafale_C_Solo_Display_2025.jpg) and [Kilyann Le Hen’s underside view of 4-IU](https://commons.wikimedia.org/wiki/File:Dassault_Rafale_C_(4-IU)_-_Paris_Air_Show_2025_(1).jpg). The Alpha Jet uses [the team’s Le Bourget formation](https://commons.wikimedia.org/wiki/File:Patrouille_de_France_at_Paris_Air_Show_2025_(26).jpg) as a paint reference. The Rafale uses the game’s jet handling, two exhaust effects and moving canards. The Alpha Jet has a tandem canopy, tricolour paint and individual Athos numerals.

The Patrouille arrives already airborne. The eight aircraft fly a looping *ruban* that changes between the Diamant and Concorde silhouettes. In the lead Alpha Jet, Space or the touch maneuver button calls the Concorde transition and the team returns to Diamant. The route, timing, spacing and interactive command are game choreography. The reference is the team’s [illustrated 2010 programme, page 17](https://www.traditions-air.fr/texte/documents_pdf/plaquette_paf_2010.pdf#page=17).
