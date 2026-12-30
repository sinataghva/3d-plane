# Open Skies

Open Skies is a browser flight simulation engine built with Three.js and Vite. Its five playable missions show how the same flight, scenery, rendering and audio systems work together. The same Rafale C flies a solo display over Paris and an interception sortie over the Gulf.

**[Play Open Skies](https://sinataghva.github.io/3d-plane/)** · [Run locally](#run-locally) · [Build a mission](missions/README.md) · [Prepare a region](data/README.md) · [Flight automation](docs/full-reference.md#machine--agent-controls)

## Play now

Select a destination, then press **Play**. Open **Flight deck** for guides, landing challenges, sound, or a change of destination. On a phone, turn to landscape to fly. See [basic controls](#basic-controls) for keyboard and touch.

![Open Skies flight menu with five destination cards and the Play button](docs/images/flight-menu.webp)

## Showcase missions

Each guide includes a direct flight link, controls, screenshots and the mission definition.

| Flight guide | Aircraft | What to try |
| --- | --- | --- |
| [Saint-Cyr · Versailles](missions/saint-cyr/README.md) | Robin DR400 | Fly low over the palace gardens or use the larger Paris chart for a cross-country flight. |
| [Luxeuil · Haute-Saône](missions/luxeuil/README.md) | Mirage 2000 | Engage afterburner, follow the railway and return for a guided circuit. |
| [Tehran · Mehrabad](missions/tehran/README.md) | F-4 Phantom, Golden Crown F-5Es | Choose a practice loadout, use the cockpit TV or take the lead of a six-aircraft formation. |
| [Paris Air Show · Le Bourget](missions/paris/README.md) | Rafale C, Alpha Jets, A400M Atlas | Switch aircraft in flight, call a smoke fan and drop paratroopers. |
| [Al Dhafra · Gulf](missions/al-dhafra/README.md) | Provence Rafale C | Start in the taxi queue and use radar, shared contacts and radio calls in a fictional scramble. |

## How the engine fits together

A **mission** selects a region, a primary aircraft and optional activities. A **region** provides the airfield, map, terrain and delivery settings. An **aircraft** defines handling, instruments and actions. Several missions can fly over the same region and share its scenery files.

| To change | Start here |
| --- | --- |
| Flight selection, aircraft assignments and loading photos | [Mission manifests](missions/README.md) and [catalog](src/missions/catalog.js) |
| Geography and streaming | [Regional data](data/README.md), [scenery](src/scenery/) and [maps](src/map/) |
| Aircraft behavior and models | [Capabilities](src/aircraft/capabilities.js), [flight simulation](src/flight/) and [asset guide](public/aircraft/README.md) |
| Graphics, weather and sound | [Rendering](src/rendering/), [effects](src/effects/) and [audio](src/audio/) |
| Formations, practice range and interception | [Displays](src/display/), [Southern Range](src/range/) and [Provence](src/intercept/) |
| Application startup and the simulation loop | [Launcher](src/launch.js), [main loop](src/main.js) and [UI](src/ui/) |

For a first change, [add a solo flight on an existing chart](missions/README.md#add-a-mission). New gameplay mechanics and location-specific routines still require JavaScript.

## Run locally

From the repository root, use Node.js 24 and npm.

```bash
npm ci
npm start
```

Open [http://127.0.0.1:5173/3d-plane/](http://127.0.0.1:5173/3d-plane/). The `/3d-plane/` path is part of the Vite configuration.

Build and preview the production site with `npm run build` and `npm run preview`. Preview runs at [http://127.0.0.1:4173/3d-plane/](http://127.0.0.1:4173/3d-plane/).

## Development

At startup, Vite [validates the catalog](scripts/missions.mjs) and bundles only the metadata needed to select a flight. The [picker](src/ui/missionPicker.js) hands the selected mission to the simulator, which loads the appropriate scenery. Restart Vite after editing a mission or region definition.

On first start or build, Vite prepares the Paris and Tehran scenery packs and the Luxeuil and Saint-Cyr vegetation and ground textures from cached geographic data. It reuses unchanged output from `node_modules/.cache/open-skies/`. Restart Vite after changing the source maps or pack generator. In development, add `&stream=off` to a Paris or Tehran mission URL to compare against full-region loading.

Run these checks for code changes.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Run `npm run test:visual` for affected rendering, layout, or input changes. For a strict WebGPU check of skyline lighting, mobile rotation, 3D scene sharpness and cloud motion, run `npm run test:quality`. This command requires WebGPU. Mobile tests use Chromium emulation.

See the [full reference](docs/full-reference.md#testing) for Playwright setup, project structure, automation, and implementation notes. GitHub Actions builds and deploys the site to GitHub Pages from `main`.

## Basic controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Thrust | **W / S** | Throttle slider |
| Bank | **← / →** | Flight stick |
| Pitch up / down | **↓ / ↑** | Flight stick |
| Rudder | **A / D** | Yaw ◀ / Yaw ▶ |
| Switch view | **V** | Video-camera button |
| Look around in the cockpit | Drag the view | Drag away from flight controls |
| Centre the cockpit view | **Home** or double-click | Double-tap the view |
| Open or close photo mode | **C** | Photo button / Return to flying |
| Switch aircraft in Paris or Tehran | **F** | Top-right aircraft button |
| Map | Hold **M** or select the minimap | Tap the minimap ([Saint-Cyr flight map](docs/images/regional-map.webp)) |
| Settings and pause | **P** | Settings button |
| Jet landing gear | **G** | Gear button |
| Al Dhafra radar range | **Q** | Tap the range on the radar |
| Aircraft action | **Space** | Smoke, Fire, Drop bomb, Lock, Launch, Maneuver, Éclatement, or Drop jumper |

The heading-up minimap zooms out smoothly as ground speed increases. The scale bar measures a distance on the map. **R** gives the distance from your aircraft to the rim. Hold **M** or tap an empty area of the minimap for the north-up chart. Zoom in for more place names. Flight symbols take priority on small screens.

In chase view on a phone, the throttle and aircraft action sit on the left. The flight stick and yaw pedals sit on the right, below the minimap. Tap the video-camera button to cycle through chase, cockpit, and orbit views.

![Robin over the gardens of Versailles with throttle and smoke on the left, and the labeled minimap, flight stick and yaw pedals on the right](docs/images/touch-flight.webp)

**Space** toggles the Robin’s smoke, fires the Mirage cannon while held, operates the F-4’s selected weapon, searches and launches in the Provence Rafale, drops one paratrooper from the Atlas, or calls a maneuver while leading a display team. The simulator uses arcade physics. [Full flight controls and camera guide](docs/full-reference.md#controls)

Each of the seven aircraft has its own [3D cockpit](public/cockpits/README.md). From chase view, press **V** once or tap the camera button. Drag up to inspect the controls and double-tap to face forward again. The flight instruments respond to the simulation. The smaller switches are decorative.

## Weather and time

Open **Flight deck → Flight** with **P** or the settings button. **Random** picks the weather once per new flight. The label under Weather shows the result. Choose **Clear**, **Scattered**, **Broken**, **Overcast**, **Rain** or **Haze** to keep that choice across flights. Pausing and resuming keeps the current conditions.

Choose **Day**, **Late afternoon**, **Sunset** or **Night** independently. **Day cycle** is fixed by default. Select **30 min** to fly through a full cycle, including twilight and dawn. Changes blend after you resume flying.

WebGPU uses detailed volumetric clouds on desktop and a lighter pass on touch devices. WebGL 2 uses sprites. In humid conditions, hard turns can produce brief wing vapor on the Mirage, Phantom and Rafale. Contrails need cold, humid air at altitude. [Weather and lighting details](docs/full-reference.md#time-of-day)

## Flight graphics

Open **Flight deck → Systems → Graphics**. The menu shows the active graphics tier. Choose Auto to let the game adjust the tier using measured frame times, or select a manual preset below.

On mobile, **Systems → Resolution** controls the 3D view separately from graphics quality. Auto, Standard, High and Ultra all default to **2×** on WebGPU and WebGL 2. Choose 1.5× or 1× to save memory or improve frame rate. The game remembers this choice, caps it at the display density and 2.2 megapixels, and shows the actual buffer size and renderer in Systems. An interrupted city launch or a GPU device loss can trigger a 1× recovery session without changing your preference.

| Preset | Desktop resolution cap | Local shadows | Mobile WebGPU clouds¹ | Mobile terrain² | WebGPU effects |
| --- | --- | --- | --- | --- | --- |
| Standard | 1×, 2.2 MP | 1,024 px | 324 px | 500 m | Direct rendering, least frequent reflections |
| High | 1.5×, 4.2 MP | 2,048 px | 420 px | 590 m | Ambient occlusion, bloom, edge smoothing and a subtle vignette |
| Ultra | 2×, 8.3 MP | 4,096 px on WebGPU, 2,048 px on WebGL 2 | 510 px | 686 m | Higher-resolution occlusion with twice the samples, most frequent reflections |

¹ Longest side of the mobile cloud pass. Reflection updates also vary by tier on mobile.

² Approximate maximum reach of the finest 1 m terrain textures. Zoom, visibility and available memory can reduce the reach. Nearby textures keep the same texel density.

The game tries WebGPU on HTTPS and localhost. If initialization fails, it uses WebGL 2. Both paths use [local Blender assets](public/aircraft/README.md), sky reflections and day, late afternoon, sunset and night lighting. WebGL 2 retains its own terrain, cloud and water shaders. Building, street, traffic and tree coverage vary by region.

On WebGPU, the renderer skips terrain outside the camera view and adds branches and leaves as trees occupy more pixels. At Luxeuil and Saint-Cyr, mapped woodland, grass and field textures carry detail into the distance. Tehran uses compact building meshes beyond the range of visible windows and a lighter skyline while detailed districts load.

[Landmark and practice models](public/scenery/README.md) include distance versions of nine landmarks and the three formation aircraft. Landmarks load their distant models first. Close models stream in one at a time as you approach and are released after you fly away. Distance selection follows projected size, including camera zoom. The listed ground radii are nominal and vary with the view. Auto saves its measured tier separately for each mission, renderer and display size group.

On iPhone and iPad, Paris and Tehran use smaller texture maps and build nearby city blocks as you fly. If loading is interrupted and the browser restores the tab, the game tries WebGL 2 Standard for that flight. A second interruption during startup returns you to the flight picker. Your saved graphics preference stays unchanged.

If WebGPU fails during flight, the game tries to resume on WebGL 2 Standard. A valid checkpoint restores the primary aircraft and F-4 range progress, including the selected loadout, remaining stores and stopped patrols. Formations restart. Active projectiles, camera locks, smoke and fire are cleared.

For troubleshooting, add `&renderer=webgl` to a mission URL. Use `&quality=standard`, `&quality=high` or `&quality=ultra` to force a preset for a comparison. The [rendering reference](docs/full-reference.md#rendering-performance) lists further switches.

## After an impact

The camera pulls back to show the crash site. Drag to orbit and scroll or pinch
to zoom. A shallow landing can leave the fuselage mostly intact. A severe impact
can scatter wings, engines and tail sections. Water impacts produce spray and
sinking wreckage. Enable reduced motion on your device to skip camera shake
and the automatic sweep.

Choose **Return to runway** at any time. In the F-5E or Alpha Jet, the button
switches to the next aircraft. The Atlas still returns to flight automatically
after two seconds. **F** also works in Tehran and Paris.

## Adaptive music

Turn on **Music** beside **Sound** in the flight picker. Selecting another flight crossfades to its theme. Press **Play** and the same music continues through loading and into the cockpit. Music starts off and your choice is saved on this device. On a return visit, select a flight or tap the menu to let your browser start audio.

Al Dhafra opens with **Shamal**, an original Gulf-inspired instrumental with oud, strings and hand percussion. The music softens during radio calls and missile search and lock tones. The Paris Rafale keeps **Tricolore**.

Tehran opens with Iranian style music and Paris with the Rafale theme. Press **F** in flight to switch aircraft. The music crossfades over one bar on the next downbeat once the new theme is ready.

When you lead Golden Crown in steady formation, the music can transition into the Iranian Imperial Anthem. The instrumental melody continues through all eight lines, even during a break or roll.

When you lead the Patrouille de France in steady formation, Tricolore can transition into La Marseillaise. The full first verse and refrain play through, even during Éclatement.

In **Flight deck → Systems**, use **Music level** and **Engine level** to balance the score against the aircraft. The **Music** switch here and in the picker controls the same setting. Volume and mute control the whole mix.

Each aircraft has its own instrumental arrangement. Try a sustained turn, a climb, a fast pass or a landing anywhere on the map. The next phrase follows your flying. Leading a team adds cues for accepted maneuvers and a successful rejoin. The Robin’s blue smoke and the Atlas’s first jumper in a group also have their own cues. [Music and sample credits](public/audio/README.md#flight-music)

## Further reading

- [Full flight and development reference](docs/full-reference.md) and [flight automation API](docs/full-reference.md#machine--agent-controls)
- [Regional scenery and reproduction guide](data/README.md) for [Saint-Cyr](data/saint-cyr/README.md), [Luxeuil](data/luxeuil/README.md), [Tehran](data/tehran/README.md), [Paris](data/paris/README.md), and [Al Dhafra](data/gulf/README.md)
- [Aircraft and livery sources](public/aircraft/README.md#al-dhafra) and [civilian ships](public/maritime/README.md)
- [Tehran landmarks](data/tehran/LANDMARKS.md) and [local map detail](data/tehran/MAP-DETAIL.md)
- [Audio sources and listening checklist](public/audio/README.md)
- [Flight preview images and capture instructions](public/previews/README.md)

## Map and terrain credits

The scenery and maps in the game and screenshots use **© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)** data under the Open Database License (ODbL 1.0). The project distributes derived databases for [Saint-Cyr](data/saint-cyr/map.json), [Luxeuil](data/luxeuil/map.json), [Tehran](data/tehran/map.json), [Paris](data/paris/map.json), and [Al Dhafra](data/gulf/cache/). The first three regions use cached [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) extracts, with additional OSM API data for Tehran. Paris uses the [Geofabrik Île-de-France extract](https://download.geofabrik.de/europe/france/ile-de-france.html). The [Gulf chart](data/gulf/README.md) combines Geofabrik extracts for the [GCC states](https://download.geofabrik.de/asia/gcc-states.html) and [Iran](https://download.geofabrik.de/asia/iran.html).

Tehran also uses [Overture Maps Foundation Buildings](https://docs.overturemaps.org/attribution/#buildings), including Microsoft Global ML Building Footprints and OpenStreetMap. Download the combined ODbL database from the full map in flight. Ground and roof colors use © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Tehran data and processing](data/tehran/README.md#sources-and-reproduction)

Elevation comes from [Mapzen / Tilezen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), with providers including Copernicus / European Union EU-DEM and the U.S. Geological Survey. Gameplay loads the selected region from the game’s own site and requires an initial network connection. [Elevation licenses](data/terrain-attribution.md) · [Source and cache details](data/README.md)
