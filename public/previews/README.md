# Flight preview images

The flight menu shows a PNG card for each destination and a full-screen background for the selected flight. Pressing **Play** starts a slideshow of three in-game views captured with the HUD hidden.

| Menu card | Menu background | Loading slideshow |
| --- | --- | --- |
| [Saint-Cyr](saint-cyr.png) | Robin over Versailles ([wide](saint-cyr-loading/versailles-flyby.webp), [portrait](saint-cyr-loading/versailles-flyby-portrait.webp)) | [Palace and gardens](saint-cyr-loading/versailles.webp), [Robin cockpit](saint-cyr-loading/cockpit.webp), [airfield at sunset](saint-cyr-loading/evening.webp) |
| [Luxeuil](luxeuil.png) | [Mirage at sunset](luxeuil-loading/mirage-evening.webp) in both orientations | [Haute-Saône countryside](luxeuil-loading/mirage-countryside.webp), [afterburner departure](luxeuil-loading/mirage-afterburner.webp), [evening flight](luxeuil-loading/mirage-evening.webp) |
| [Tehran](tehran.png) | F-4 over Azadi Stadium ([wide](tehran-loading/phantom-stadium.webp), [portrait](tehran-loading/phantom-stadium-portrait.webp)) | [F-4 above Azadi Square](tehran-loading/phantom-azadi.webp), [six Golden Crown F-5Es](tehran-loading/golden-crown.webp), [Alborz at sunset](tehran-loading/phantom-mountains.webp) |
| [Paris](paris.png) | Rafale beside the Eiffel Tower ([wide](paris-loading/rafale-eiffel.webp), [portrait](paris-loading/rafale-eiffel-portrait.webp)) | [Rafale alongside the Patrouille](paris-loading/rafale-display.webp), [Alpha Jets opening their smoke fan](paris-loading/athos.webp), [Seine at sunset](paris-loading/seine.webp) |

## Capture the images

Start the [local development server](../../README.md#run-locally) with Node.js 24. The capture scripts use Playwright Chromium and the WebP encoder `cwebp` (libwebp). From the repository root, run these commands in a second terminal, using the origin printed by Vite.

```sh
export PREVIEW_ORIGIN=http://127.0.0.1:5173
node scripts/capture/capture-loading.mjs saint-cyr
node scripts/capture/capture-previews.mjs saint-cyr
```

Replace `saint-cyr` with `luxeuil`, `tehran`, or `paris`. Omit the destination to capture all four.

- [capture-loading.mjs](../../scripts/capture/capture-loading.mjs) writes the slideshow WebPs at 1600 × 900 and quality 82. It also writes both Saint-Cyr menu backgrounds. Luxeuil reuses its sunset slide as the background. The Tehran and Paris menu backgrounds are maintained separately. The Golden Crown slide uses the development-only display viewer.
- [capture-previews.mjs](../../scripts/capture/capture-previews.mjs) writes the destination’s PNG menu card.

## Credits

Map imagery derives from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. See the [geographic data credits](../../data/README.md) and [elevation attribution](../../data/terrain-attribution.md). Aircraft and display references include the [Golden Crown model study](../../docs/full-reference.md#golden-crown-model-study) and [Paris scenery and aircraft credits](../../data/paris/README.md).
