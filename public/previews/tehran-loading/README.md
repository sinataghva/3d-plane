# Tehran loading photographs

These WebP images are captures of Open Skies itself, with the HUD hidden:

- `phantom-azadi.webp`: F-4 Phantom over Azadi Square in daylight.
- `golden-crown.webp`: six F-5Es in the Golden Crown display, in daylight.
- `phantom-mountains.webp`: F-4 with both afterburners lit over the Alborz at sunset.

The menu uses `phantom-stadium.webp` and `phantom-stadium-portrait.webp` as its wide and portrait backgrounds. These are separate from the three slideshow images above. The mission card is [tehran.png](../tehran.png).

To regenerate the three slideshow images, start the development server on port 5173, install `cwebp`
(libwebp), and run with Node.js 24:

```sh
node scripts/capture/capture-loading.mjs tehran
```

Omit the region argument to capture slides for all four destinations. For the card, run `PREVIEW_ORIGIN=http://127.0.0.1:5173 node scripts/capture/capture-previews.mjs tehran`. The two stadium backgrounds are stored separately and neither command regenerates them.

`PREVIEW_ORIGIN` overrides the local server origin. Captures use a 1600 × 900
viewport and WebP quality 82. The formation shot uses the development-only
Golden Crown viewer. No external photographs or geographic downloads are used.

Map imagery derives from **© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)**,
under ODbL 1.0; see [the geographic data credits](../../../data/README.md)
and [elevation attribution](../../../data/terrain-attribution.md).
Aircraft and livery source credits remain in the [F-5E model study](../../../docs/full-reference.md#golden-crown-model-study).
