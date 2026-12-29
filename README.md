# Open Skies

Fly five regions in an arcade-style browser simulator built with Three.js and Vite. Start in a Robin DR400, Mirage 2000, F-4 Phantom, or Rafale C. In Tehran and Paris you can also take the lead of a display team already in the air.

## Play now

**[Launch Open Skies](https://sinataghva.github.io/3d-plane/)**, select a destination, then press **Play**. Al Dhafra starts with an immediate scramble. In Tehran, choose your loadout before flying. Open **Flight deck** for guides, landing challenges, sound, or a change of destination. On a phone, turn to landscape to fly.

![Open Skies flight menu with five destination cards and the Play button](docs/images/flight-menu.webp)

## Saint-Cyr · Versailles

Take off from the grass at Saint-Cyr in the Robin DR400/140B Dauphin 4 and follow the Grand Canal toward the palace. Look for the Orangerie, the two stables and the open peristyle at Grand Trianon. A suburban train passes through Versailles-Chantiers on its way west. Press **V** for the left-seat cockpit, where the instruments show airspeed, height above terrain, and attitude. Press **Space** to trail blue smoke.

To fly the Robin from Saint-Cyr into Paris, open `/3d-plane/?mission=saint-cyr&coverage=shared`. This uses the larger Paris map from takeoff and keeps the Robin controls. The normal Saint-Cyr flight stays on its local map.

![The Robin DR400 over the Palace of Versailles with the gardens and Grand Canal beyond](public/previews/saint-cyr-loading/versailles.webp)

The Robin wears Open Skies’ ivory, blue and vermilion livery. Its airframe draws on the [Saint-Cyr club aircraft](https://www.ac-courbevoie.com/la-flotte/f-bxrd-robin-dr400-140b-dauphin-4) and the [DR400/140B flight manual](https://aeroclubjeanbertin.fr/wp-content/uploads/2020/12/manuel-robin-dr400-140.pdf).

## Luxeuil · Haute-Saône

Leave Luxeuil–Saint-Sauveur in the Mirage 2000-5F and head toward the foothills of the Vosges. Follow the railway north across the Breuchin to find the abbey, the Tour des Échevins and the thermal park. Hold **W** at full thrust to engage afterburner. For a route back to the airfield, choose **Circuit challenge** in the flight deck. [Mirage handling and controls](docs/full-reference.md#mirage-controls-and-handling)

![A Mirage with its afterburner lit lifting away from the Luxeuil runway](public/previews/luxeuil-loading/mirage-afterburner.webp)

## Tehran · Mehrabad

Follow Enghelab to City Theatre, then fly south past Golestan Palace and Rah Ahan station. In Rey, a [historical reconstruction of Reza Shah’s former mausoleum](data/tehran/LANDMARKS.md#rey) stands beside Shah Abdol-Azim within the present-day street plan.

Start in the IIAF F-4 Phantom at Mehrabad. Fly over Azadi Tower and the city toward the Alborz, or choose **Fly Golden Crown** to take the lead of six F-5Es already in the air. When the team is ready, press **Space** or tap **Maneuver** to send the solos into their break. **Return to F-4** hands control back to the Phantom.

Press **V** once from chase view for the Phantom’s front cockpit. Its analog instruments move with the aircraft. In flight, selecting an available AGM-65 brings up a live preview on the central TV. Press **V** again for the full-screen camera.

The optional **Southern Range** mission starts automatically. Pick **1** for 24 Mk-82s, **2** for 12 Mk-82s and four AGM-65s, or **3** for six AGM-65s. Press **Enter** or tap **Ready to fly**. On Mixed, use **X** or tap **Weapons** in Flight Data to switch. **V** cycles to Maverick TV when a missile is selected and available. Pan with the mouse or drag with one finger. Scroll or pinch to zoom from **1× to 8×**. TV shows practice targets out to **30 km**. Inside **25 km**, press **Space** once to lock and again to launch. Hold **U** or the on-screen **Follow** button to watch the latest bomb or missile through impact. Move the mouse or drag to orbit. **Esc** frees the cursor. [Range, reloads and camera controls](docs/full-reference.md#southern-range)

<p>
  <img src="public/previews/tehran-loading/phantom-azadi.webp" width="375" alt="The F-4 Phantom over Azadi Tower and its gardens">
  <img src="public/previews/tehran-loading/golden-crown.webp" width="375" alt="Six Golden Crown F-5Es trailing green, white and red smoke over Tehran">
</p>

[Golden Crown display and maneuvers](docs/full-reference.md#fly-golden-crown-at-mehrabad) · [F-5E garage](https://sinataghva.github.io/3d-plane/golden-crown.html) · [Model and livery sources](docs/full-reference.md#golden-crown-model-study) · [Development filming viewer](docs/full-reference.md#development--filming-viewer)

## Paris Air Show · Le Bourget

Start on runway 21 at Le Bourget in the Rafale C. At **230 km/h**, gently raise the nose and retract the gear once airborne. The Rafale accelerates faster than the Mirage and automatically trims its canards and elevons. Try a slow pass over the runway, then fly southwest past Montmartre and follow the Seine to the Eiffel Tower. On return, aim for **210–220 km/h** with gear down and wings level. [Rafale handling](docs/full-reference.md#rafale-c-handling)

Choose **Fly Patrouille de France** to lead eight Alpha Jets. Press **Space** or tap **Éclatement** to open the tricolour smoke fan. Call another break once the team rejoins. Press **F** or use the top-right button to cycle through **Rafale → Patrouille → A400M Atlas → Rafale**. You take over the Atlas in flight. Roll in early and allow time to reverse the bank. You can roll through inverted. Steep banks cost altitude, and pulling harder costs airspeed. Press **Space** or tap **Drop jumper** to release one paratrooper when the aft door is at least 150 m above the local terrain. Watch for the packed freefall, then the unfolding canopy. Flight Data shows how many of the 30 jumpers are aboard. After the last drop, a 30-second countdown refills the load while deployed jumpers continue descending. The Atlas flies with its gear stowed, respawns in the air after impact, and rejoins its circuit when you switch away. [Paris scenery, aircraft and display credits](data/paris/README.md)

<p>
  <img src="public/previews/paris-loading/rafale-eiffel.webp" width="375" alt="The Rafale C banking beside the Eiffel Tower above the Seine">
  <img src="public/previews/paris-loading/athos.webp" width="375" alt="The eight Patrouille de France Alpha Jets opening their blue, white and red smoke fan over Le Bourget">
</p>

[See the break from the formation camera](docs/images/patrouille-player-fan.webp)

## Al Dhafra · Gulf

Select **Al Dhafra** or [fly directly](https://sinataghva.github.io/3d-plane/?mission=al-dhafra). You fly Provence Six (P6), a Rafale C of EC 1/7 Provence. Follow the five other jets in the queue, turn left onto runway 31L and wait for takeoff clearance. You control throttle, braking and spacing behind P5. The taxi speed and clearance calls are advisory. Rotate at 230 km/h and raise the gear with **G**. French radio calls include captions.

In this fictional arcade mission, four Shahed drones launch while you’re still on the apron. Another four launch every **two minutes**. Each round of five waves uses all five launch areas in shuffled order. Two drones head for separate targets in their starting sector. The other two head for Al Madam and Al Ain in sector D.

<p>
  <img src="public/previews/al-dhafra-loading/apron.webp" width="375" alt="Six Provence Rafales in the queue at runway 31L">
  <img src="public/previews/al-dhafra-loading/departure.webp" width="375" alt="Provence Six banking over a tanker at sunset">
</p>

Press **Q** or tap the radar range to cycle through 160, 80 and 20 km. Zooming in leaves detection range at 160 km. In the 3D cockpit, tap the left radar screen. The forward radar shows contacts long before you can see them. Red brackets appear on visually identified drones. The minimap also shows nearby shared L16 reports, friendly Rafales, ground stations, AWACS and sector boundaries. Tap a diamond to select it. Tap a group again to cycle through its reports. Within 16 km, press **Space** or tap **Lock** to search. Press again to fire when the circles turn red in chase view or **LOCK** appears on the cockpit glass. A green arrow points toward a lock outside the glass. **ENG** marks a missile in flight. Tap **Cancel** while searching or press **Esc** to cancel a search or lock. Hold **U** or hold **Follow** on screen to follow your latest MICA. Keep holding after a hit to watch the drone fall, or release at any time to return to the Rafale. All eight MICA missiles refill 30 seconds after the eighth launch.

Hold **M** or tap empty space on the minimap for the full L16 picture. Opening it cancels a search or lock. Flight continues. Arrows show the direction of travel. Select a diamond to inspect its sources, reporting sector, heading and speed. Grey marks the last sighting for up to ten seconds. The five friendly patrols, three ground stations and one airborne radar contribute reports. Each pilot covers one sector. You draw A, B, C, E or F at random. A teammate always covers D as the inland reserve. Watch the pilot ID on each contact. Responsibility passes to the next pilot when a drone crosses into another sector. Teammates avoid duplicating shots. In the cockpit the left screen follows **Q** and the centre screen shows L16.

An amber circle marks the nearest available local return. A red ring confirms lock. Yellow marks a drone with a missile already in flight. Green brackets show visually spotted friendlies. Selecting a shared report does not lock a weapon.

Civilian tankers and container ships follow fictional routes or lie at anchor. Look for bow waves and stern wash on moving ships, navigation lights at night and reflections on WebGPU. Ships and road vehicles are scenery and stay off the targeting displays.

Your count tracks your own interceptions. The team total includes all six pilots. Ground impacts leave markers on the map. A tenth hit triggers a final warning and the eleventh ends the sortie. **Retry** starts a fresh scramble. [Detailed interception controls](docs/full-reference.md#al-dhafra-interception)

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
| Map | Hold **M** or select the minimap | Tap the minimap ([map screenshot](docs/images/regional-map.webp)) |
| Settings and pause | **P** | Settings button |
| Jet landing gear | **G** | Gear button |
| Al Dhafra radar range | **Q** | Tap the range on the radar |
| Aircraft action | **Space** | Smoke, Fire, Drop bomb, Lock, Launch, Maneuver, Éclatement, or Drop jumper |

The heading-up minimap zooms out smoothly as ground speed increases. The scale bar measures a distance on the map. **R** gives the distance from your aircraft to the rim. Hold **M** or tap an empty area of the minimap for the north-up chart. Zoom in for more place names. Flight symbols take priority on small screens.

In chase view on a phone, the throttle and aircraft action sit on the left. The flight stick and yaw pedals sit on the right, below the minimap. Tap the video-camera button to cycle through chase, cockpit, and orbit views.

![Landscape touch controls in flight, with the throttle and smoke button on the left and the minimap, stick and pedals on the right](docs/images/touch-flight.webp)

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

## Run locally

Use Node.js 24 and npm:

```bash
npm ci
npm start
```

Open [http://127.0.0.1:5173/3d-plane/](http://127.0.0.1:5173/3d-plane/). The `/3d-plane/` path is part of the Vite configuration.

Build and preview the production site with `npm run build` and `npm run preview`; preview runs at [http://127.0.0.1:4173/3d-plane/](http://127.0.0.1:4173/3d-plane/).

## Development

The picker starts in `src/launch.js`. Choosing a flight loads the simulation in `src/main.js`. The picker in `src/ui/missions.js` uses regional definitions from `data/<region>/region.json` via `src/regions.js`. See `src/flight/` for handling, `src/intercept/` for the Gulf mission, and `src/scenery/` and `src/map/` for the world and charts. Local geographic data and preserved source caches are in `data/`.

On first start or build, Vite prepares the Paris and Tehran scenery packs and the Luxeuil and Saint-Cyr vegetation and ground textures from cached geographic data. It reuses unchanged output from `node_modules/.cache/open-skies/`. Restart Vite after changing the source maps or pack generator. In development, add `&stream=off` to a Paris or Tehran mission URL to compare against full-region loading.

For code changes, run:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Run `npm run test:visual` for affected rendering, layout, or input changes. For a strict WebGPU check of skyline lighting, mobile rotation, 3D scene sharpness and cloud motion, run `npm run test:quality`. This command requires WebGPU. Mobile tests use Chromium emulation.

See the [full reference](docs/full-reference.md#testing) for Playwright setup, project structure, automation, and implementation notes. GitHub Actions builds and deploys the site to GitHub Pages from `main`.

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
