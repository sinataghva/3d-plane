# Paris Air Show loading photographs

The three loading slides are in-game captures with the HUD hidden.

| File | In-game view |
| --- | --- |
| `rafale-display.webp` | Rafale C flying alongside the Patrouille de France |
| `athos.webp` | Eight Alpha Jets opening their tricolour smoke fan |
| `seine.webp` | The Seine through Paris at sunset |

The wide and portrait menu backgrounds are `rafale-eiffel.webp` and `rafale-eiffel-portrait.webp`. Both show the Rafale beside the Eiffel Tower. The separate [Paris card](../paris.png) appears in the destination picker.

With the development server on port 5173, run these commands from the repository root using Node.js 24 and `cwebp` (libwebp).

```sh
node scripts/capture/capture-loading.mjs paris
PREVIEW_ORIGIN=http://127.0.0.1:5173 node scripts/capture/capture-previews.mjs paris
```

The first command regenerates the three slideshow WebPs. The second regenerates the card PNG. The two Eiffel Tower backgrounds are separate assets. [Scenery and aircraft credits](../../../data/paris/README.md)
