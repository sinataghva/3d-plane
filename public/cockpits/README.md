# Pilot interiors

Run `blender --background --factory-startup --python-exit-code 1 --python scripts/cockpits/build.py` from the repository root. Add `-- mirage` to rebuild one seat. The script writes the runtime GLBs here and editable Blender files to the ignored `note/cockpit-review/models/` folder.

Each local origin is at eye height. Blender uses metres, X to the right, Y forward and Z up. The glTF export looks along negative Z. The Robin uses the cabin centreline with a left-seat eye offset. The renderer scales the interior around the eye to keep the exterior shell out of the footwell. It only submits the current cabin to the main flight camera.

Painted parts share vertex colours. Keep the object names for the stick, throttle quadrant and pedals. The display meshes store their ordered tile names in glTF extras. The game paints live instruments into the corresponding UV regions in `src/aircraft/cockpitDisplays.js`. An unavailable GLB leaves the original instruments in place.

In the Al Dhafra Rafale, the left screen shows the aircraft’s radar and the centre screen shows the shared L16 picture. The head-up display carries the search and lock cues. Keep the two screens distinct when editing the cockpit. See the [interception controls](../../docs/full-reference.md#al-dhafra-interception).

In either Rafale, drag up and slightly right to look down at the left knee. The French flight card shows Provence Six and runway 31 L at Al Dhafra, or a solo display at Le Bourget. The `kneeboard` flag on the `Markings` mesh reserves the five rows below the four panel labels. Both share a static canvas that updates only when the card changes. The switch caps, worn key edges and recessed fasteners use the existing cabin paint material.

## Layout references

These are original game models. The sources below informed instrument placement and proportions. Panel spacing, secondary systems and the simplified sights are illustrative. No source photographs are embedded in the models.

- Mirage 2000-5F · [Mirage 2000-5F walkaround](https://master194.com/en/2026/07/17/dassault-mirage-2000-5f-cockpit-walkaround/)
- Rafale C · [Rafale cockpit photograph](https://am.arts-et-metiers.asso.fr/manifestation_cr/cr_3787.pdf#page=10)
- Alpha Jet E · [Alpha Jet school aircraft](https://www.traditions-air.fr/texte/documents_pdf/CP_Alphajet_EAC.pdf#page=1)
- A400M Atlas · [A400M flight deck presentation](https://www.fzt.haw-hamburg.de/pers/Scholz/dglr/hh/text_2005_11_03_A400M.pdf#page=14)
- F-5E Tiger II · [F-5E flight manual](https://usaf-sig.org/index.php/references/downloads/4-technical-orders/38-type-specific/52-f-5-tiger-ii-northrop?download=111%3At-o-1f-5e-1-flight-manual-for-the-f-5e-f#page=20)
- F-4E Phantom II · [Alexander Z. · Phantom II cockpit](https://commons.wikimedia.org/wiki/File%3APhantom_II_Cockpit.jpg)
- Robin DR400 · [Robin DR400 flight manual](https://aeroclubjeanbertin.fr/wp-content/uploads/2020/12/manuel-robin-dr400-140.pdf#page=18)
