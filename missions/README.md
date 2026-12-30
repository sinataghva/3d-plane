# Showcase missions

A mission combines an existing region and aircraft with optional activities, a guide and preview images. Each folder contains a `mission.json` definition and a player guide. The folder name is the public URL ID. Keep that ID stable when changing the title or aircraft.

| Example | What it configures | Definition |
| --- | --- | --- |
| [Saint-Cyr](saint-cyr/README.md) | Solo Robin with a local chart and optional shared coverage | [JSON](saint-cyr/mission.json) |
| [Luxeuil](luxeuil/README.md) | Solo Mirage with a circuit guide | [JSON](luxeuil/mission.json) |
| [Tehran](tehran/README.md) | Phantom, Southern Range and Golden Crown takeover | [JSON](tehran/mission.json) |
| [Paris](paris/README.md) | Rafale, Patrouille de France and Atlas handoffs | [JSON](paris/mission.json) |
| [Al Dhafra](al-dhafra/README.md) | Provence scenario, taxi instructions and a custom Rafale theme on the Gulf chart | [JSON](al-dhafra/mission.json) |

## Add a mission

To try a solo departure at Le Bourget, create `missions/paris-solo/mission.json` with the following content.

```json
{
    "id": "paris-solo",
    "region": "paris",
    "title": "Solo · Le Bourget",
    "name": "Rafale C",
    "aircraft": "rafale",
    "order": 6
}
```

Restart the [local server](../README.md#run-locally) and open [the solo flight](http://127.0.0.1:5173/3d-plane/?mission=paris-solo). It uses the same runway, terrain and aircraft as the Paris Air Show. Leaving out `companions` gives you a solo Rafale with no aircraft switch. You can delete the example folder and restart Vite to remove the flight.

The four required fields are `id`, `region`, `name` and `aircraft`. Use lowercase letters, digits and hyphens in the ID. The region must match a [region definition](../data/README.md#adding-a-prepared-region). The airfield and ICAO code come from that region.

- `title` defaults to the region title. The picker uses the text before ` · ` as the short destination. Give two flights on the same chart distinct short titles.
- `name` describes the aircraft lineup. The part before ` · ` appears on the card. Use `description` for the accessible description and `playLabel` to override the destination on the Play button.
- `order` sorts cards from low to high. Unnumbered flights follow numbered flights. Automation without a mission uses the first card.
- `guide` supplies a `label`, a settings `brief` and a low-speed `taxi` hint. See [Al Dhafra](al-dhafra/mission.json).

## Aircraft and activities

The [aircraft catalog](../src/aircraft/capabilities.js) defines the primary IDs `cessna` (the Robin's historical ID), `mirage`, `phantom` and `rafale`. The [roster](../src/aircraft/roster.js) validates optional takeovers. Parked aircraft never enter the roster.

| Option | Current implementation |
| --- | --- |
| `"companions": ["golden-crown"]` | Six F-5Es over Tehran |
| `"companions": ["alpha-jet", "atlas"]` | Patrouille de France with the Atlas in Paris. The Atlas requires the Alpha Jets first. |
| `"range": "southern"` | Southern Range loadout and practice targets for the Phantom in Tehran |
| `"scenario": "provence"` | Apron departure and interception for a solo Rafale on the `gulf` chart |
| `"music": "al-dhafra"` | Use the Gulf theme for the Rafale in the picker and in flight. Otherwise each aircraft uses its own theme. |

These routines use authored routes and positions. Keep them on compatible terrain. For new behavior, implement the reusable logic in the relevant [engine module](../README.md#how-the-engine-fits-together), validate its configuration in the [catalog builder](../scripts/missions.mjs) and connect it at [flight startup](../src/main.js). Use a mission ID for routing and saved state. Choose gameplay from explicit settings.

## Picker and loading images

Images are optional. A flight with no images uses the app icon and still reports loading progress. See the [preview guide](../public/previews/README.md) for capture and dimensions.

- `image` is a card filename under `public/previews/`. The optional `badge` is `french` or `iiaf`.
- `preview` and `portraitPreview` are WebP names without extensions under `public/previews/<mission-id>-loading/`.
- Each entry in `loadingSlides` needs an `image` stem, `caption` and `detail`. Supply `<image>.webp`, `<image>-portrait.webp` and `<image>-wide.webp` in the same folder. Set `centered` to `true` for a centered crop. Two or more photos enable rotation when motion is allowed.

## Check the result

Run `npm test` and `npm run build` on Node.js 24. Check the picker, direct URL, map and restart. For a new flight, verify its aircraft actions and any handoffs. Test touch selection in portrait and landscape.

```sh
npm run test:visual -- tests/visual/missionPicker.spec.js tests/visual/sceneryLoading.spec.js tests/visual/regionPortability.spec.js --workers=1
```

The [build step](../scripts/missions.mjs) discovers the manifests and checks IDs, regions and aircraft assignments. The [runtime catalog](../src/missions/catalog.js) resolves each mission to its chart without importing map geometry. Mission metadata stays out of the scenery cache key. Existing inline flights and the default Robin for an unassigned region are described in the [region guide](../data/README.md#adding-a-prepared-region).
