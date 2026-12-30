# Flight preview images

The flight menu shows a card for each destination and a full-screen background for the selected flight. Pressing **Play** starts a slideshow of three in-game views captured with the HUD hidden.

| Menu card | Menu background | Loading slideshow |
| --- | --- | --- |
| [Robin over Versailles](saint-cyr.png) | [Sunset approach to Saint-Cyr from the cockpit](saint-cyr-loading/sunset-approach.webp) | [Palace and gardens](saint-cyr-loading/versailles.webp), [Robin cockpit in rain](saint-cyr-loading/cockpit.webp), [airfield at sunset](saint-cyr-loading/evening.webp) |
| [Luxeuil](luxeuil.png) | [Mirage at sunset](luxeuil-loading/mirage-evening.webp) in both orientations | [Scattered clouds over Haute-Saône](luxeuil-loading/mirage-countryside.webp), [afterburner departure](luxeuil-loading/mirage-afterburner.webp), [evening flight](luxeuil-loading/mirage-evening.webp) |
| [Tehran](tehran.png) | F-4 over Azadi Stadium ([wide](tehran-loading/phantom-stadium.webp), [portrait](tehran-loading/phantom-stadium-portrait.webp)) | [F-4 above Azadi Square](tehran-loading/phantom-azadi.webp), [six Golden Crown F-5Es](tehran-loading/golden-crown.webp), [Alborz in evening haze](tehran-loading/phantom-mountains.webp) |
| [Paris](paris.png) | Rafale beside the Eiffel Tower ([wide](paris-loading/rafale-eiffel.webp), [portrait](paris-loading/rafale-eiffel-portrait.webp)) | [Rafale alongside the Patrouille](paris-loading/rafale-display.webp), [Alpha Jets opening their smoke fan](paris-loading/athos.webp), [Broken clouds over the Seine at sunset](paris-loading/seine.webp) |
| [Al Dhafra](al-dhafra.webp) | Provence Six over a container ship ([wide](al-dhafra-loading/gulf-patrol.webp), [portrait](al-dhafra-loading/gulf-patrol-portrait.webp)) | [Six Rafales at 31L](al-dhafra-loading/apron.webp), [tanker fly-by at sunset](al-dhafra-loading/departure.webp), [visual contact over the coast](al-dhafra-loading/contact.webp) |

## Connect images to a mission

Each [mission definition](../../missions/README.md#picker-and-loading-images) names its card, background and optional slideshow. Store the files here under the mission ID, even when two flights share a chart. The engine reads captions and framing from the same definition.

## Capture the images

Start the [local development server](../../README.md#run-locally) with Node.js 24. The capture scripts use Playwright Chromium with WebGPU Ultra and the WebP encoder `cwebp` (libwebp). From the repository root, run these commands in a second terminal, using the origin printed by Vite.

```sh
export PREVIEW_ORIGIN=http://127.0.0.1:5173
node scripts/capture/capture-loading.mjs saint-cyr
node scripts/capture/capture-previews.mjs saint-cyr
```

Replace `saint-cyr` with `luxeuil`, `tehran`, `paris`, or `al-dhafra`. Omit the destination to capture all five.

Run `SLIDES_ONLY=1 node scripts/capture/capture-loading.mjs` to refresh the slideshow without recapturing menu-only backgrounds. Run `WEATHER_ONLY=1 node scripts/capture/capture-loading.mjs` to refresh only the four weather slides, including their portrait variants. The capture script sets the weather and time explicitly. The slideshow illustrates flight settings independently of the conditions selected for the upcoming flight.

- [capture-loading.mjs](../../scripts/capture/capture-loading.mjs) checks the actual drawing buffer before capturing each slide. A 3840 × 2160 render supplies a 1920 × 1080 WebP for phones and standard screens and a 3456 × 1944 version for larger or high-density screens. Portrait screens use a separate image for each slide. Nine use dedicated 1350 × 2400 compositions and the other six use 1728 × 2160 crops from the full render. The script also captures the Saint-Cyr menu background and the wide and portrait compositions for Tehran, Paris and Al Dhafra. Luxeuil reuses its sunset slide as the background. The [capture camera settings](../../scripts/capture/loadingPhotos.js) keep the aircraft in view as the menu crops each background. The Golden Crown slide uses the development-only display viewer.
- [capture-previews.mjs](../../scripts/capture/capture-previews.mjs) renders each destination card at double resolution and saves a 900 × 510 image. Al Dhafra uses WebP and the other cards use PNG. Both scripts default to port 5173.
- [Gulf photo settings](../../scripts/capture/gulfPhotos.mjs) use the local flight inspection tool with the Al Dhafra mission and seed 2026. The camera follows the player, with separate framing for each portrait slide. The jet banks over a live shipping route and passes beside the first drone of the sortie. The menu background uses 2560 × 1440 and 1080 × 1440 renders.

## Credits

Map imagery derives from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. See the [geographic data credits](../../data/README.md) and [elevation attribution](../../data/terrain-attribution.md). Aircraft and display references include the [Golden Crown model study](../../docs/full-reference.md#golden-crown-model-study) and [Paris scenery and aircraft credits](../../data/paris/README.md).
