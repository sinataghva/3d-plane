# Paris and Le Bourget

The local flight region spans 48.700–49.040° N and 1.980–2.670° E. Its 50.5 × 37.8 km footprint includes Paris, Versailles, Le Bourget, Charles de Gaulle and Orly. Coordinates are metres east and south of 48.870° N, 2.325° E. Runway surfaces use locally flattened terrain. Scenery and aircraft motion are stylized for the simulator.

[Sources and reproduction](#sources-and-offline-reproduction) · [Cartography and terrain](#cartography-and-terrain) · [Landmarks and airport scenery](#landmarks-and-airport-scenery) · [Aircraft and air show](#aircraft-and-air-show)

## Sources and offline reproduction

Map data and the derived map and urban ground layer are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licensed under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The input is the [Geofabrik Île-de-France regional extract](https://download.geofabrik.de/europe/france/ile-de-france.html). Keep the original PBF in the ignored regional cache. The manifest records its snapshot, SHA-256, feature counts and counts in four 2 × 2 km samples. The changing latest URL may supply a newer snapshot on a fresh checkout.

The local importer uses pyosmium, Shapely and Pillow. From the repository root, with the original input in place:

```sh
python3 scripts/scenery/import-paris.py data/paris/cache/ile-de-france.osm.pbf --paris
python3 scripts/scenery/import-elevation.py --paris
python3 scripts/scenery/paris-detail.py
python3 scripts/scenery/paris-quays.py
python3 scripts/scenery/paris-river.py
python3 scripts/scenery/paris-streets.py
python3 scripts/scenery/paris-life.py
```

## Cartography and terrain

The importer clips geometry to the playable rectangle and preserves polygon holes. A local ground image carries the fine road and roof pattern. The regional geometry represents major roads, rail, water, land cover and a subset of the building footprints. Buildings compete within spatial cells using footprint area and estimated height; denser areas have smaller cells. The palace source from the Saint-Cyr cache is available when the regional extract lacks its palace tag. The 8-, 16- and 32-column local cartographic pyramid in `public/paris-detail` carries mapped roofs, streets, footpaths and park edges. Compressed building packs preserve eligible footprints omitted from the regional skyline. The game loads nearby packs, builds small spatial batches and registers their collision footprints while resident. The navigation map reaches 1,600%. These derived cartographic and building layers use the same OpenStreetMap credits and ODbL license. Rendered geometry, building heights and collision envelopes are approximate.

Both importers skip station buildings explicitly tagged `location=underground` before drawing roofs or generating 3D geometry. This keeps underground platforms out of the regional skyline, local street fronts and collision checks. A negative layer alone can also indicate a surface hall below another structure, so it does not disqualify a building.

The regional importer also skips underground, tunnelled and covered rail segments before generating the ground imagery and navigation tiles. Open tracks, including those in cuttings below street level, remain visible.

At low altitude, the game streams separate surfaces for mapped at-grade streets, service alleys and pedestrian paths across the region. The ODbL street mesh packs in `public/paris-detail/streets` come from the same cached OSM extract. The offline builder uses Node.js 24 and the project dependencies to fit ribbons to the terrain grid. Nearby packs fade to the regular ground image with distance.

The 257 × 257 elevation grid uses cached zoom-11 Terrarium tiles. [Terrain source credits](../terrain-attribution.md) apply. Only processed assets for the selected flight are served during gameplay.

The regional `seine.json` layer joins the mapped Seine reaches into a single terrain cut with island holes. It uses the same Geofabrik extract and ODbL attribution as the map. The offline builder samples mapped bridge outlines across their long axis and falls back to tagged road and rail lines for missing spans. Deck clearance, pier spacing, arch profiles and boat silhouettes are approximate. Vessel IDs preserve the original OSM building tags for moored boats in both the regional and local building layers. Other waterfront structures retain their mapped footprints.

The Seine follows its mapped banks and islands. The game uses a nominal 27.92 m water datum in central Paris and an approximate lower promenade. The [Vigicrues Austerlitz gauge reference](https://www.vigicrues.gouv.fr/uploads/RIC/RIC_SPC_SMYL.pdf#page=69) and the [City of Paris river guidance](https://www.paris.fr/pages/travaux-trafic-fermetures-41/) provide the reference. The esplanade tree positions come from the same cached OpenStreetMap extract.

### Trees and moving trains

The local `life.json` layer derives from the same OpenStreetMap extract.
[The importer](../../scripts/scenery/paris-life.py) keeps mapped tree positions,
supplements woodland using seeded samples inside forest polygons and packs the
positions into 400 m cells. The renderer loads nearby cells, checks the ground
for obstructions and tapers the crowns at the edge of the visible range.
IGN aerial views informed the planting review. The game uses no aerial imagery.

Seven simulated services follow connected rail ways between the Paris terminals
and the map edge. The imported routes retain hidden links through tunnels and
covered sections. Trains slow at platforms, wait 18 seconds and reverse. After
clearing the map they remain offstage for 32 seconds before returning. The
elevated Métro trains use the modelled track positions and grades on the Viaduc
d’Austerlitz and Pont de Bercy. The service patterns are illustrative.

## Landmarks and airport scenery

[The additional sites](../../src/scenery/parisAdditions.js) include Accor Arena,
the Maison de la Radio, the Palais de Tokyo and the Chappe tower at 103 rue de
Grenelle. The [courtyard photograph](https://commons.wikimedia.org/wiki/File:T%C3%A9l%C3%A9graphe_de_Chappe_Paris_7e_001.jpg)
served as a visual reference for the tower. The [Place du Trocadéro](../../src/scenery/foch.js)
adds the equestrian monument to Marshal Foch on the city side of Chaillot.

The [civic models](../../src/scenery/parisCivic.js) cover the Assemblée
nationale, Quai d’Orsay, Sénat, Élysée, Matignon, Hôtel de Ville, Palais-Royal,
Palais de Justice and Conciergerie, Bercy finance ministry and Tribunal de Paris.
They replace the corresponding regional and streamed buildings. The [gardens
and courts](../../src/scenery/parisCivicGardens.js) follow the terrain. Smaller
ornaments and planting fade with distance. The models use simplified exterior
dimensions and contact shapes for flight.

The original Sainte-Chapelle remains inside the Palais de Justice complex.
The [Bercy ministry](https://www.economie.gouv.fr/files/files/2024/brochure_patrimoine_Bercy.pdf)
has open spans above the quay and rue de Bercy, separate from the Line 6
viaduct. The [Tribunal de Paris](https://www.tribunal-de-paris.justice.fr/sites/default/files/2018-03/DOSSIER%20DE%20PRESSE%20du%20Tribunal%20de%20Paris.pdf)
uses the setbacks of its mapped building parts for the planted terraces.

The [station models](../../src/scenery/parisStations.js) replace the mapped
buildings at Gare du Nord, Gare de l’Est, Saint-Lazare, Montparnasse, Lyon,
Austerlitz and Bercy. The halls and platform canopies follow the axes of the
cached tracks. Roof profiles, platform lengths and contact volumes are
simplified for flight.

The river importer preserves track centrelines on rail and mixed-use decks.
It reads elevated Métro and tram crossings separately, excluding underground,
tunnelled and covered ways. The [rail bridge models](../../src/scenery/parisRailBridges.js)
include the [Line 5 approach through Austerlitz](https://www.ratp.fr/decouvrir/patrimoine/histoire-station-gare-austerlitz),
the [Line 6 viaduct at Bercy](https://www.ratp.fr/decouvrir/patrimoine/le-metro-aerien)
and the [metal arch at Pont Rouelle](https://www.afgc.asso.fr/history-heritage/pont-rouelle-a-paris/).
The game draws the tracks locally and fades the rails and sleepers with distance.

The Eiffel Tower, Arc de Triomphe, Sacré-Cœur, Les Invalides, Notre-Dame, Grande Arche, Arc de Triomphe du Carrousel, Louvre pyramid and Le Bourget museum frontage are original procedural models. The city models replace identified OSM footprints where appropriate. Versailles uses its surveyed palace outline, the gardens and the Grand Canal. Orly and Charles de Gaulle use mapped terminal and runway geometry. The museum and spectator flags are a stylized show setting. The tower uses the [Eiffel Tower operator’s published dimensions](https://www.toureiffel.paris/fr/le-monument/chiffres-cle). The courtyard, long wings and gilded dome at Les Invalides follow the [Musée de l’Armée’s architectural guide](https://www.musee-armee.fr/fileadmin/user_upload/Documents/Support-Visite-Fiches-Presentation/MA_fp-eglise-royale.pdf). The frontage takes inspiration from [the museum’s description of its Art Deco terminal](https://www.museeairespace.fr/wp-content/uploads/sites/2/2016/07/dossier-presse-aerogare-museeairespace-130531.pdf).

The glass pyramid and its three smaller neighbours follow their mapped footprints between the fountain basins. The Grande Arche faces the Arc de Triomphe along the game’s historic axis. The Arc du Carrousel has an enlarged central opening for the playable aircraft. Its three arches, pink columns and rooftop quadriga follow the [Louvre’s architectural description](https://www.louvre.fr/en/support-the-louvre/become-a-patron/the-campaigns/arc-de-triomphe-du-carrousel).

## Aircraft and air show

The Rafale C and Alpha Jet E are original Three.js models. Scale and silhouettes follow Dassault’s [Rafale](https://www.dassault-aviation.com/en/group/about-us/civil-and-military-aircraft/) and [Alpha Jet](https://www.dassault-aviation.com/fr/defense/soutien-militaire/avions-soutenus/alpha-jet/) references. The single-seat canopy, fin and exhaust placement follow the external profiles in [Dassault’s 2024 annual report, page 26](https://dassault-aviation.publispeak.com/2024-annual-report/assets/files/2024-Annual-Report.pdf#page=26) and [Revell’s Rafale C scale drawings, pages 26–27](https://downloads.revell.com/Manuals-Modelkits/CM_03901.pdf#page=26). The original paint follows [Antonin JLY’s 17 June 2025 Solo Display photograph](https://commons.wikimedia.org/wiki/File:Dassault_Rafale_C_Solo_Display_2025.jpg) and [Kilyann Le Hen’s underside view of 4-IU](https://commons.wikimedia.org/wiki/File:Dassault_Rafale_C_(4-IU)_-_Paris_Air_Show_2025_(1).jpg). The belly chevron and wing leading edges also follow [Warbird Aviation’s 23 May 2025 photographs of aircraft 116 at Orléans](https://warbirdaviation.co.uk/aircraft/dassault-rafale-c/). The Alpha Jet uses [the team’s Le Bourget formation](https://commons.wikimedia.org/wiki/File:Patrouille_de_France_at_Paris_Air_Show_2025_(26).jpg) as a paint reference. The Rafale uses the game’s jet handling, two exhaust effects and moving canards. The Alpha Jet has a tandem canopy, tricolour paint and individual Athos numerals. The placement and spacing of its side exhausts follow the [Alpha Jet E side and underside drawings in Revell’s Patrouille de France guide, page 7](https://downloads.revell.com/Manuals-Modelkits/CM_04014.pdf#page=7).

The Patrouille starts airborne in an eight-ship ruban. The scripted display and the player’s Space or touch command open a tricolour fan with two white aircraft in the center. Six aircraft diverge and return to the leader. A fresh command becomes available after all seven followers settle into formation. The routes and timing are game choreography based on the [14 July 2024 éclatement](https://www.defense.gouv.fr/air/tous-nos-dossiers/14-juillet-aux-cotes-aviateurs/14-juillet-revisite) and the [illustrated 2010 programme](https://www.traditions-air.fr/texte/documents_pdf/plaquette_paf_2010.pdf#page=17). [Aircraft-switch insignia credits](../../public/textures/paris/README.md)

Behind the historic terminal, the museum tarmac displays six original scale models including the Air France 747, Airbus A380 and two Ariane replicas. The neighbouring show apron groups the F-35A, F-15E, C-17 and Falcon 6X in a fictional visitor layout. The French A400M Atlas follows a repeating flying display past the apron. Its green A400M radar contact follows its position and heading from either playable aircraft. The regional map labels it A400M Atlas. The stand positions and flypast timing are game staging. [Museum collection and tarmac photographs](https://www.museeairespace.fr/wp-content/uploads/sites/2/2023/10/Livret-pedagogique-10-2023.pdf#page=11) · [USAF Paris 2025 apron photograph](https://www.dvidshub.net/image/9124209/airpower-display-paris-airshow-2025) · [Dassault show photographs](https://www.dassault-aviation.com/en/group/news/a-retrospective-of-images-from-the-2025-paris-air-show/) · [Airbus A400M exterior drawings, page 13](https://image.contactad.airbus.com/lib/fe2d1171756404747c1678/m/1/7f52cf78-0b6e-49b2-8028-4cc0b85158bd.pdf#page=13)
