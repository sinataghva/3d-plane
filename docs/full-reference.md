# Open Skies: full reference

For the one-click game link, basic controls, and local setup, start with the [main README](../README.md). This reference preserves the detailed flight, scenery, development, and performance notes.

Open Skies is a browser flight simulation engine built with Three.js and Vite. Its [showcase missions](../missions/README.md) combine shared systems with different aircraft and activities.

Explore five regions with arcade flight physics, three standard camera modes, live instruments and a full-screen regional map. Choose a sightseeing flight, lead an air display or join a fictional scramble over the Gulf.

## Choose your flight

Each destination card shows a scene captured in flight.

| Experience             | Aircraft                    | Flying style                                             |
| ---------------------- | --------------------------- | -------------------------------------------------------- |
| Saint-Cyr · Versailles | Robin DR400/140B | Relaxed sightseeing, gardens and villages                |
| Luxeuil · Haute-Saône  | Mirage 2000                 | Jet flight, banked turns and optional navigation circuit |
| Tehran · Mehrabad | IIAF F-4 Phantom · Golden Crown F-5s | Southern Range, Maverick TV, formation handoff and city/desert exploration |
| Paris Air Show · Le Bourget | Rafale C · Patrouille de France Alpha Jets · A400M Atlas | Displays, paratrooper drops and sightseeing along the Seine |
| Al Dhafra · Gulf | EC 1/7 Provence Rafale C | [Drone interception](#al-dhafra-interception) with five friendly jets |

Select a card for its full-screen preview, then press **Play**. **Change flight** returns to selection with a
fresh simulation. Find it in the settings menu. The picker fits phone screens in
portrait and landscape. Turn the phone to landscape to fly.

### Al Dhafra interception

Select **Al Dhafra** or open `/3d-plane/?mission=al-dhafra`. You fly **Provence Six (P6)**. The first four drones launch on mission start. Four more launch every two minutes. French radio calls have captions.

1. **Scramble.** Follow P5 at about 13 km/h. Manage the gap yourself. Turn left onto **31L** toward the Gulf and wait for clearance. Rotate gently at 230 km/h and raise the gear with **G**.
2. **Find your sector.** Hold **M** or tap empty space on the minimap. You draw A, B, C, E or F at random. A teammate always covers the inland reserve D. Two drones in each wave head for destinations in their starting sector and two head inland toward D. Each drone can change hands individually as it crosses boundaries. Follow the pilot ID on the track.
3. **Choose a contact.** In chase view, the arrow points toward the nearest live contact assigned to you without a missile already on the way. **BRG** gives its bearing from north. Select a diamond on the map to replace that cue with the drone’s own heading and speed. Tap the selected track name to restore automatic guidance. The selection changes only the cue.
4. **Intercept.** Turn the nose toward a drone within **16 km**. Press **Space** or tap **Lock** to search. In chase view the white rings turn red on lock. In the cockpit look for **LOCK** on the glass or a green arrow toward an off-glass lock. Press **Space** again or tap **Launch**. **ENG** means a missile is in flight. Tap **Cancel** while searching or use **Esc** to cancel a search or lock. Opening the map also cancels acquisition. Flight and missiles already launched continue.
5. **Follow a MICA.** Hold **U** or press and hold **Follow** to watch your latest missile. Move the mouse or drag the view to orbit. The Rafale keeps flying. Release to return immediately. On a hit, keep holding to watch the damaged drone fall. The camera returns 1.35 seconds after water or ground contact. On a miss, it returns 1.5 seconds after the shot ends.
6. **Keep watch.** The eight MICA missiles refill together 30 seconds after the eighth shot. **Down** counts your interceptions. **Team** includes yours and the other five pilots’. Ground impacts leave map markers. The tenth impact triggers a warning. The eleventh ends the sortie. **Retry** starts a fresh scramble.

#### Reading the displays

| Display | What it shows |
| --- | --- |
| Forward radar | **Q** or a tap on the range cycles **160 → 80 → 20 km**. The search volume stays at 160 km and 140° × 140°. The scope stays level through a bank. An amber circle identifies the nearest available local return. Red confirms lock. |
| Minimap and outside view | The minimap shows nearby L16 reports. Select a diamond or tap repeatedly to cycle through a group. Look for red brackets around drones and green numbered brackets around visible teammates. |
| L16 map | A solid diamond marks a local detection, a hollow diamond a shared report. Yellow indicates a missile in flight and grey indicates a last sighting for up to ten seconds. An arrow shows the direction of travel. Select a report to see which sensors contributed. Tap again to cycle grouped tracks. |
| Rafale cockpit | The left screen shows the local radar and accepts a tap to change range. The centre screen shows L16. The lock cue stays on the head-up display. |

Use **Radar coverage** on the full map to inspect the fictional sensor ranges. Six Rafales contribute forward scans, G1–G3 cover 85 km each and the A1 airborne radar covers 180 km. Tankers, container ships and road traffic are scenery and do not generate tracks.

See [Gulf scenery and data credits](../data/gulf/README.md), [Provence aircraft](../public/aircraft/README.md#al-dhafra) and [civilian ships](../public/maritime/README.md).

### Paris Air Show

The Rafale starts at Le Bourget while eight Alpha Jets fly a tricolour display nearby. **Fly Patrouille de France** places you in the existing lead aircraft. Bank and pitch with the normal flight controls. The throttle slider controls the team’s target speed. Press **Space** or tap **Éclatement** when the team is ready. Two white-smoke jets hold the center as three blue and three red jets peel away. Once every wingman has returned to your current position and settled into its slot, a fresh press calls the next break. **Fly A400M Atlas** hands control to the airborne transport. Press **Space** or tap **Drop jumper** at least 150 m above local terrain to release one jumper. The figure falls for a second before the canopy opens. A low attempt shows **Raise altitude to drop jumpers.** Flight Data shows the remaining load of 30 and counts down the 30-second reload after the last drop. **Return to Rafale** gives control back at its current position. A parked Rafale waits on the runway and an airborne Rafale continues moving while you lead the team.

The airport map includes Le Bourget, CDG and Orly. For a sightseeing route, fly southwest past Sacré-Cœur, follow the Seine past Notre-Dame and the Eiffel Tower, then continue toward Versailles. [Map bounds and credits](../data/paris/README.md)

### Rafale C handling

In the simulator, start rotating at **230 km/h**. Retract the gear after liftoff.
With the gear up and afterburner held, the Rafale accelerates from 300 to
700 km/h in about 5.6 seconds in level flight and tops out near Mach 1.8.
A dive can carry it faster. Leaving the gear down adds drag above 324 km/h
and limits level flight with afterburner to about 540 km/h near sea level.
Above 3,000 m, thrust and lift gradually fade.
Steep climbs trade speed for altitude, even with afterburner. Enter a vertical
climb with speed to spare and ease the nose down before the stall warning.
If you hold the climb too long, the nose drops as the jet loses airspeed.

Pulling the stick requests a load of up to 9 G. The flight computer moves the
canards and elevons together to control pitch and trims them as airspeed changes.
Release the stick after a pull and watch the canards briefly reverse to damp
the motion. Centering the stick won't automatically end a climb or descent.
The Rafale carries more speed through a 5 G turn than the Mirage, but a
sustained 9 G pull bleeds speed even with afterburner. If **Low speed**
appears in a banked turn, ease the pull and add thrust.

On approach, extend the gear, keep the wings level and aim for **210–220 km/h**.
The nose can point above the horizon while you descend. Check vertical speed
and ease the descent below **5 m/s** before touchdown. Near sea level, the
wing cannot support level flight below about 173 km/h. Lower the nose and
add power to recover. The airbrake deploys progressively. On the runway,
allow about 430 m to stop from 212 km/h at idle with full braking.

These are arcade settings. The design draws on [Dassault's published performance](https://www.dassault-aviation.com/en/defense/rafale/specifications-and-performance-data/)
and [its description of active canards](https://www.icas.org/media/pdf/ICAS%20Congress%20General%20Lectures/2010/ICAS-2010-0.6_Hironde%20paper.pdf).
For automation, `getState().plane.rafale` exposes the flight computer after
the first physics step. Angles are in radians and angular rates in radians
per second. Compare `requestedG` with `plane.gForce` for the actual load.

### Luxeuil Mirage 2000-5F

The single-seat exterior has the [Mirage 2000's published length and span](https://www.dassault-aviation.com/fr/defense/soutien-militaire/avions-soutenus/mirage-2000/).
Its blue-grey camouflage, roundels, aircraft code and three storks on the fin
draw on [Kurt Greul's 2017 photograph of 2-EC at Luxeuil](https://www.flugzeug-bild.de/bild/militaerflugzeuge~dassault~mirage/112214/france---air-force-78-.html).
The shapes and markings are stylized. Three.js builds the model and paints
the textures locally. Parked Mirages share the outline and use simpler,
instanced geometry with vertex colours. In cockpit view the exterior glazing and pilot are hidden to keep the forward view clear.

During boost, the Mirage shows a soft plume with a bright core, a warm
tail and a violet edge. It flares briefly on ignition and fades over
0.16 seconds on release. The halo grows more visible at sunset and night.
These lighting and animation effects leave thrust and handling unchanged.

### Mirage controls and handling

The jet has no fixed top-speed clamp. Thrust and gravity compete with drag that
rises smoothly through the transonic range and at higher supersonic speeds.
Clean, level flight with sustained afterburner approaches roughly Mach 2; dives
can exceed that equilibrium, while gear, airbrakes and high-G maneuvers add drag.
This is arcade tuning inspired by the [manufacturer's Mach 2.2+ specification](https://www.dassault-aviation.com/fr/defense/soutien-militaire/avions-soutenus/mirage-2000/),
not a reproduction of its performance envelope. Mach uses a fixed 343 m/s reference;
air density, temperature and engine performance do not currently vary with altitude.

- **W/S** adjust thrust. Hold **W** at 100% to engage **110% afterburner**;
  release W to return to 100%. The orange/red exhaust lights only during boost.
- On mobile, hold the throttle slider beyond **100%** in the right end zone
  for afterburner. Release or cancel the touch to spring back to 100%.
  Hold the left end zone below **0%** for braking; release returns to 0%.
- **G** toggles gear in flight. Hold **S** to reduce thrust; at 0% it deploys
  airbrakes/wheel braking. Release S to retract, keeping zero thrust. Mobile
  has a **Gear** toggle button. Gear folds smoothly over 1.6 seconds; wait
  for **Gear: down** before touchdown. Retract gear after departure.
- Rotate around **260 km/h**. Approach at **260–340 km/h**, with gear down,
  wings level, and a gentle descent below 5 m/s. Reduce thrust and use airbrakes
  to stop. These are game operating targets, not real Mirage flight instructions.
- **Bank, then pull the elevator** to tighten a turn. Full rolls and loops are
  supported, with speed-dependent authority, up to 9 G of positive lift and
  energy loss under load. Rudder provides yaw correction. The mobile stick
  offers the same maximum control authority as the keyboard.
- Holding elevator preserves bank after releasing roll input. Release both
  elevator and bank to resume automatic wing leveling. This applies to ordinary
  turns as well as loops.
- The jet has engine spool-up, **Mach** (speed relative to sound) and estimated
  normal G-force readouts.
- Chase view keeps the horizon upright and follows turns with a little lag;
  cockpit view rotates with the aircraft.
- **Space** fires the visual-only rapid cannon (touch: Fire). Jet tracers and
  brief muzzle flashes use a bounded pool, with gunfire audio when sound is enabled.
- **P** or the settings icon opens a paused menu for camera, graphics, guides,
  restart and changing flight. Close with P, Esc or × to resume. **V**
  cycles cameras directly. Desktop jet buttons are hidden; Mach, G and gear/
  brake/afterburner status appear in Flight Data.
- Optional **Circuit challenge** adds four map waypoints and navigation hints.
  Fly through them above 150 m AGL, then return whenever you choose.

### Luxeuil scenery

A roughly **25.4 × 22.3 km** cached region surrounds Luxeuil–Saint-Sauveur (LFSX).
The north-up map labels Luxeuil-les-Bains, Abelcourt, Saint-Sauveur and surrounding
towns. Runways, taxiways, roads, woodland, water and relief share the same
coordinates as flight and collision detection. This is stylized scenery, not a
navigation chart or a representation of current base operations.

```bash
python3 scripts/scenery/download-scenery.py --luxeuil
python3 scripts/scenery/import-osm.py data/luxeuil/cache/osm.json.gz --luxeuil
python3 scripts/scenery/import-elevation.py --luxeuil
node scripts/flight/validate-jet-flight.mjs
```

Source layers and nine original elevation tiles stay in `data/luxeuil/cache/`.
Normal play loads the local scenery package and elevation grid. The flight map links to the source map download.
Credits below apply to all five regions. Successful downloads are reused; the importer
works offline once the cache is complete. `OVERPASS_ENDPOINT` can select another
public instance if the default is unavailable; no authentication is required.

## Features

### Tehran landmarks and skyline

Tehran includes eight stylized procedural landmarks: Azadi Tower and its square,
Milad Tower, Golestan Palace, Tabiat Bridge, Saadabad's White Palace, Niavaran
Palace, the University of Tehran gate and Azadi Stadium. Gold map markers and
labels help locate them. Azadi receives the most architectural detail, and the
Tehran selection card shows the F-4 flying over it. Distant Alborz ridges and a
snow-topped Damavand extend the horizon without expanding the playable map.
See [landmark references and modeling limits](../data/tehran/LANDMARKS.md).

Tehran's 3D ground uses muted soil and planted-area colours with subtle,
deterministic variation between mapped polygons. The base terrain and local
tiles share this palette. Narrow mineral verges soften ordinary road edges;
nearby mapped pedestrian paths gain terrain-following surfaces on all presets. Woodland sampling is spread
across the region within the existing 9,000-tree cap, using varied broadleaf
crowns and road, rail and airfield clearances. Navigation-map colours are unchanged.

Ordinary Tehran buildings use optional type/material/colour tags recovered from
preserved local OpenStreetMap caches, with deterministic neutral finishes where
tags are absent. Existing footprints, heights, 500 m batches and close facade
shading are retained. The distant Alborz skyline uses a separate elevation grid
with finer sampling around Damavand, slope-dependent snow and weather-dependent
visibility. It remains outside the playable terrain and collision model. On Tehran's map, landmarks have stronger labels while
street names use lighter plates, with Persian text drawn as complete shaped runs.

Tehran's full map uses a **2,048-pixel overview through 4×**, locally rendered
**4,096-pixel-equivalent detail above 4×–8×**, **8,192-pixel-equivalent
detail above 8×–12×**, and **16,384-pixel-equivalent detail above 12×–16×**.
Visible tiles show sharper surface geometry with street
names. Above 12×, building outlines, road casings and additional street
labels use the selected hybrid style, retaining the original green-space colors
and solid pedestrian paths. A curated selection of 40 civic/public places appears progressively as you zoom in; cyan
POI labels are separate from the eight gold 3D-landmark markers. Overlapping
labels are filtered, and businesses are not listed. Tiles are prepared locally
on demand within one shared 24-tile limit, with lower-resolution imagery visible while loading; gameplay makes no external
map requests. Saint-Cyr has a 4× cap. [Luxeuil](../data/luxeuil/README.md#map-and-ground-detail)
adds one map level above 4×, up to 8×, and two local ground layers
on all presets. These local maps use the overview for the minimap.

### Tehran ground-detail levels

The ground has three distance levels, with label-free textures from the same
cached geography used by the map. The close level sharpens mapped paths and
land-cover edges; existing 3D buildings and nearby road meshes remain separate.

| Level | Adds | Whole-region-equivalent resolution | Full detail by horizontal distance | Distance blend band | Altitude above local ground | Presets |
| --- | --- | --- | --- | --- | --- | --- |
| Far / minimum | Regional land cover and relief | 4,096 (~12.4 m/pixel) | Always available underneath | Fallback beyond the local levels | All altitudes | All presets |
| Intermediate / level 2 | Sharper local surface boundaries and paths | 8,192 (~6.2 m/pixel) | Standard: 0–1.2 km; High and Ultra: 0–1.5 km | Standard: 1.2–2.4 km; High: 1.5–3 km → far | Full below 550 m; fades from 550–950 m | All presets |
| Close / level 3 | Finer cached paths and narrow land-cover shapes | 32,768 (~1.55 m/pixel) | Standard: 0–400 m; High and Ultra: 0–600 m | Standard: 400–800 m; High: 600–1,180 m → intermediate | Full below 250 m; fades from 250–500 m | All presets |

Distances are horizontal from the aircraft to each ground point, independent of
camera direction during flight. Photo mode and scripted Golden Crown review
use the camera position instead. Altitude is measured above the terrain directly
beneath that detail anchor. Distance and altitude fades multiply; these are smooth blends,
not whole-world switches. Near, intermediate and far detail can coexist in one
view. New detail fades in over half a second; missing close coverage reveals
intermediate or regional detail. The close texture scrolls in world coordinates
and updates only entering strips, without internal tile seams. Intermediate
edges blend to fallback only while an adjoining tile is unavailable or fading
in. Both levels retain the shared 2 ms preparation target and one upload per
frame. WebGL 2 uploads dirty rectangles. WebGPU uploads the CPU mirror of the atlas when tiles change.
No extra terrain elevation or satellite
imagery is introduced. See [data and rendering notes](../data/tehran/MAP-DETAIL.md).

Tehran's decorative road traffic supports surface highways and one-way routes,
with up to **120 cars on Standard / 240 on High and Ultra** nearby.
Only visible cars are submitted to the renderer, in one instanced batch.
Birds are not enabled.

The [Tehran / Mehrabad region](../data/tehran/README.md) is cached locally and playable
with the F-4 Phantom. Its roughly **50.6 × 35.6 km** perimeter covers
**35.53–35.85 N, 51.10–51.66 E**, including Mehrabad, central Tehran,
the full mapped Saadabad complex, Darband and southeastern dry terrain.
The current processed map contains **71,208 building features** and **144,660
road segments**, within 231,214 total features, plus 953 place labels. Road
segments are not a count of distinct named streets.
Departure is from the western end
of Mehrabad runway 11R/29L; connected source segments form one continuous runway.
The data notes describe reproduction and terrain performance measurements.
The scenery includes eight parked F-5 Tigers and three parked
Airbus-style airliners on separate mapped military/civilian aprons. These are
procedural, non-playable decorations with fictional placements, not current
airport operations.

### F-4E Phantom · IIAF

The procedural F-4E model has a shaped fuselage and radome, the F-4E's long
under-nose gun fairing, detailed side intakes, a continuous framed two-seat canopy, twin
exhausts, swept wings, raised outer wing panels, drooped stabilators, retractable
gear and airbrakes. The gun fairing is visual detail. Its stylized pre-1979 Imperial Iranian Air Force livery
uses tan/brown/green camouflage, a pale underside, green-white-red roundels,
a compact tricolor fin flash and black IIAF lettering on the tan intake sides.
A dark green band crosses the fuselage behind the lettering. The small red and
amber cockpit markings follow the shapes visible in the period photograph.
The wing camouflage and panel lines are an interpretation. The game generates
the paint and markings locally.

The front-seat view uses a three-dimensional panel inspired by [Alexander Z.’s F-4E cockpit photograph at Flugwerft Schleißheim](https://commons.wikimedia.org/wiki/File:Phantom_II_Cockpit.jpg). The instruments show airspeed in knots, Mach, height above terrain in feet, vertical speed in thousands of feet per minute, G, attitude and heading. Flight Data retains the metric readings. The paired engine gauges illustrate the game’s shared engine power and afterburner state. The switches and smaller green scope are visual details.

The central scope shows **STBY** on the ground or when no Maverick is selected and available. In flight it previews the camera’s initial forward and downward view at up to eight frames per second. It has no separate controls. Use the full-screen TV for ground hold, pan and zoom.

The airframe was studied against [USAF F-4E photographs](<https://commons.wikimedia.org/wiki/File:F-4E_Phantom_II_of_the_469th_TFS_at_Korat_Royal_Thai_Air_Force_Base,_in_1970_(176246932).jpg>)
and an [underside view](https://commons.wikimedia.org/wiki/File:F-4E_Phantom_II_armed_with_missiles_in_1985.JPEG).
The period livery draws on this [1977 IIAF F-4E photograph](https://commons.wikimedia.org/wiki/File:Left_Front_View_of_Iranian_Air_Force_F-4_342-C-K-064344_001.tif)
and the [IIAF Association's Phantom history](https://www.iiafassociation.com/fightersf4).
The [IIAF Museum's F-4E scale-model carousel](https://www.instagram.com/p/DGcL4nJNzof/?img_index=1)
provides additional side, overhead and cockpit views; it is a modeler's
interpretation, so its individual serial and stores are not replicated.
This is an era-inspired game aircraft, not a precise restoration of a particular
airframe or a historical reconstruction of the present-day cached map.

The exterior model has recessed intakes with low shoulders that follow the
[USAF F-4E exterior drawing](https://commons.wikimedia.org/wiki/File:McDonnell_Douglas_F-4E_Phantom_II_line_drawing.png)
and [Kaboldy’s F-4E three-view](https://commons.wikimedia.org/wiki/File:McDonnell_Douglas_F-4E_Phantom_II_3-view.svg).
The metal surrounds and recessed twin exhausts draw on
[Hunini’s rear-quarter photograph of the Jeju museum F-4E](https://commons.wikimedia.org/wiki/File:ROKAF_F-4E%2880-514%29_engine_exhaust_nozzle_%26_arresting_hook_right_rear_view_at_Jeju_Aerospace_Museum_June_6,_2014.jpg).

Each F-4 exhaust has its own soft plume. Both use the Mirage's ignition flare,
shimmer and 0.16-second fade on release. The glow strengthens at sunset and
night. These visual effects leave thrust unchanged.

The F-4 shares the Mirage's arcade jet handling, afterburner, G gear toggle,
airbrakes, instruments, jet audio and camera modes. The same takeoff/landing
guidance above applies; this is not real-world flight guidance. The Phantom has
**no gun in this game**.

#### Southern Range

This optional arcade mission starts automatically at Mehrabad. You can fly elsewhere at any time. Choose with a tap, click or number key and confirm with **Enter** or **Ready to fly**. Applying thrust also accepts the selection. The aircraft preview changes with the selection.

| Key | Preset | Mk-82 | AGM-65 |
| --- | --- | ---: | ---: |
| 1 | Bombs | 24 | 0 |
| 2 | Mixed | 12 | 4 |
| 3 | Mavericks | 0 | 6 |

The presets are game options. With Mixed, press **X** or tap **Weapons** in Flight Data to switch. An arrow marks the selected row. Each row shows the remaining count or its own reload countdown. The amber map diamond marks the current objective independently of any destination pin. Zoom in for individual markers. Destroy two sheds, two parked vehicles and two patrols on a continuous loop, in any order. Wrecks stay put until the next round. A direct hit destroys any practice target. A ground impact within 7 game metres of a target’s outline counts for the Mk-82, or within 3 metres for the AGM-65. Moving vehicles use their position and orientation at impact. These margins apply only to the six practice targets.

After the sixth target, guidance moves to **Pasteur**, a stylized representation of the Office of the Supreme Leader of Iran in an alternate-history scenario. Either weapon can complete both stages. The six building sections share 60 damage points. A Mk-82 scores 23 points and an AGM-65 scores 10. Each hit damages all six buildings together. Roofs buckle, walls darken and debris builds up until the whole compound collapses. The Mk-82 has a broader, longer blast. The Maverick has a tighter burst and a sharper sound. Five seconds after mission success, the range resets while you keep flying with your current ammunition. A crash and runway retry restore the chosen loadout and restart practice. Golden Crown temporarily suspends the exercise. The nine English radio calls use local recordings of OpenAI’s AI-generated Cedar voice with radio effects and subtitles. They follow the game’s volume and mute settings.

**Follow camera** works for both Mk-82 bombs and AGM-65 missiles. Hold **U** or the on-screen **Follow** button to watch the most recent release. Move the mouse or drag to orbit. Ground detail follows the camera, and the view pulls back for impact. Keep holding to see the explosion for **1.5 seconds**, or release early to return to the previous view.

**Maverick TV** appears between cockpit and orbit in the **V** or camera-button cycle when an AGM-65 is selected and available. Pressing **Space** outside TV also opens it. Ground hold keeps a patch centered as the aircraft moves. Tap **Level** to ease the nose toward the horizon. Altitude and heading can still change. Tap again, steer manually or leave TV to turn it off. Ground hold works independently.

- Move the mouse or drag with one finger to pan. Hold **Shift** for fine movement. Spread two fingers to zoom in and pinch them together to zoom out. With a mouse, scroll down to zoom in and up to zoom out. The **1×, 2×, 4× and 8×** settings keep the same center point and preserve an active lock. The camera pans more slowly at higher magnification.
- The TV and follow cameras hide the desktop pointer and request continuous mouse movement. Press **Esc** to show the cursor and use the controls, then click the view to resume panning. If the browser blocks capture, panning continues at the screen edge until you move back.
- The practice site appears within **8 km** in normal view. TV shows the six practice targets out to **30 km**. A lock requires a straight-line distance **under 25 km** from the aircraft. At or beyond 25 km the readout shows **Out of range** when the TV has a ground point. These distances and zoom settings are game choices.
- Center the bracket and press **Space** or tap **Lock**. Check the name, distance and green frame. The selected mission marker turns green with a solid diamond. Other active markers stay amber, including when you lock a ground point. Right-click or tap **Cancel** to release. Passing the camera travel limit or leaving lock range breaks the lock.
- Press **Space** again or tap **Launch**. TV stays open for the next shot until the last missile leaves.
- Visible buildings, moving road traffic, terrain and water are also selectable. Ordinary buildings show impact effects and stay intact. Only mission targets advance the exercise. City building visibility depends on graphics quality, with maximum distances of 6 km on Standard and 10 km on High and Ultra. Traffic appears within 1.5 km horizontally.

#### Mk-82 release

With bombs selected, each **Space** press or mobile **Drop bomb** tap releases
one visible Mk-82. Holding the control does not repeat.
The Bombs preset uses six bombs on each outer multiple ejector rack and three on
each inner triple ejector rack, plus six on a centerline multiple ejector rack
in place of the drop tank. This 24-store arrangement follows the
[Heatblur F-4E loadout table](https://f4.manuals.heatblur.se/stores/overview.html).
Release is blocked below **10 m above local ground** (configurable through
`BOMB_CONFIG.minimumReleaseHeight` in `src/flight/bombs.js`). A blocked press
does not consume ammunition or queue a release for later.

Released bombs inherit aircraft motion and use arcade gravity and drag. A
terrain-draped crosshair tracks the next bomb's predicted surface impact,
including buildings and water. It is hidden below the 10 m release
height, dimmed during reloading, and hidden if the impact is off-screen
or no valid impact is found. Its ground footprint scales with camera distance
to keep its longest screen dimension near 160 pixels, while retaining the
terrain's slope and perspective foreshortening (it never faces the camera).
Its axes align with the aircraft's heading rather than the map axes.
Gravity is 9.81 m/s². Arcade tuning retains full horizontal and downward velocity
but only 25% of upward velocity at release, with linear drag of 0.08/s to shorten
forward travel. Both values are configurable in `BOMB_CONFIG`; prediction uses
the same tuned motion as the falling bombs.
Each type refills independently **30 simulation seconds** after its last release, including while landed. Partially used stores stay depleted. The HUD shows remaining bombs and the reload
countdown. Pausing or backgrounding freezes the simulation; reset restores the
loadout and clears falling bombs/effects.

Solid impacts flash and throw up fire, fragments and drifting smoke. Runway
and soil hits leave a scorch mark that fades within 16 simulation seconds.
Building hits produce grey dust and fragments. Water throws up a column of
spray and expanding ripples that fade within six seconds. Up to 16 impact
effects can coexist. A new hit replaces the oldest when the pool is full.
Impact sounds vary by surface. Distant blasts lose treble and volume, arriving
up to 0.55 seconds after the flash. They fall silent at 6 km. Up to four bomb
impacts can sound at once. Audible impacts briefly lower engine, wind and afterburner
volume so the boom stands out; bomb release itself does not alter the mix.
Mute and pause still apply. Only the marked mission props can be destroyed.
Prediction and flight share one trajectory model. Nearby ground uses the rendered
terrain triangles; building hits use the game's simplified static collision
envelopes, not architectural detail. Prediction work and effect pools are bounded.
Bombs outside the mapped region or older than 120 seconds are discarded. At the
120-active-bomb limit, new releases are refused without consuming a store.
This gameplay choice is not a claim that all real Phantom variants were gunless.
The Mirage retains its cannon; the Saint-Cyr light aircraft uses blue aerobatic
smoke.

- Painted Blender aircraft, including separate Paris and Al Dhafra Rafale C models
- Arcade flight physics with thrust, lift, gravity, stalls, banking, rudder, and landing behavior
- Animated propeller and animated control surfaces for ailerons, elevator, rudder, and automatic flaps
- Chase, cockpit, and orbit camera modes
- Live flight HUD with speed, altitude, thrust, heading, pitch, roll, vertical speed, and energy state
- Aircraft-specific 3D cockpits with live instruments and a fallback overlay
- Heading-up minimap centered on the plane
- Warning banners for low altitude, stall risk, and crash states
- Aircraft-specific crash effects and a drag-to-orbit wreckage view
- Blue aerobatic smoke on the Saint-Cyr light aircraft, toggled with Space;
  Mirage cannon fire while Space is held
- Saint-Cyr–Versailles, Luxeuil, Tehran, Paris and Al Dhafra scenery from cached OpenStreetMap geometry and regional elevation
- Zoomable full map with a selectable destination and a red world-space beacon
- Distance-based road/runway surface detail and three graphics presets
- Real runway alignment, town labels, palace, Grand Canal, roads, woodland and terrain collisions
- Unit tests and visual regression tests

## Saint-Cyr–Versailles scenery

The detailed area covers approximately 10.3 × 7.8 km. The aircraft starts on the
mapped grass runway at Saint-Cyr (LFPZ), heading approximately 113°. The map and
3D scene share coordinates and feature data. Explore the stylized Château de
Versailles, Grand Canal, formal garden paths, woodland, fields, and surrounding
neighborhoods. The map labels Versailles, Saint-Cyr-l’École, Fontenay-le-Fleury,
Bois-d’Arcy, Bailly, Rennemoulin, Noisy-le-Roi, and Le Chesnay-Rocquencourt;
labels are decluttered on smaller screens.

Hold **M** for the north-up map and release it to return to flight. On mobile,
tap the minimap to open the map and **×** to close it. The map shows the entire
region with a live aircraft icon indicating your position and heading.

Altitude is above local ground.
Buildings and water can cause crashes; grass and fields remain usable for
forgiving off-field landings. Free flight continues beyond the detailed area.

Saint-Cyr source downloads are cached in `data/saint-cyr/cache/`. Normal play and builds use
only local `data/saint-cyr/map.json` and `data/saint-cyr/elevation.json`; no API token
or runtime Overpass/elevation connection is needed. Existing cached layers are
reused. To reproduce the scenery from the cache:

```bash
python3 scripts/scenery/download-scenery.py
python3 scripts/scenery/import-osm.py data/saint-cyr/cache/osm.json.gz
python3 scripts/scenery/import-elevation.py
```

The elevation import requires Python Pillow. The downloader fetches only missing
source layers; preserve the cache to avoid repeated requests to public services.
`node scripts/flight/plan-flight.mjs` generates a reproducible banked sightseeing flight
using the actual flight physics, ending back on the runway. It saves controls to
`tests/fixtures/flights/scenic-tour.json` for local automation testing. The full tour takes about five and a half minutes. When replaying it with `flyRoute`, pass the half-second stages in successive batches of at most 360.

Buildings are simplified and heights are estimated where OSM has no height;
the palace is a stylized footprint-based model. Real elevation is resampled onto
a 129 × 129 grid, with runway corridors flattened for gameplay. This is coarse
regional relief, not a surveyed airfield. The sections below describe sources,
rendering tradeoffs, and validation commands.

### Map and terrain credits

Thank you to the contributors and projects that make this scenery possible:

- **© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)** —
  airfield geometry, building footprints, roads, land cover, waterways, and place
  names. The map data is available under the **Open Database License (ODbL 1.0)**.
  Our simplified, projected derived databases for [Saint-Cyr](../data/saint-cyr/map.json),
  [Luxeuil](../data/luxeuil/map.json), [Tehran](../data/tehran/map.json),
  [Paris](../data/paris/map.json) and the [Gulf](../data/gulf/cache/) are distributed with the project.
  See the Geofabrik extracts and processing details for [Paris](../data/paris/README.md)
  and [Al Dhafra](../data/gulf/README.md).
- **[Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API)** — the
  open-source query service used to extract the OSM features. Thanks to its
  maintainers and public instance operators. Extraction happens during data
  preparation; gameplay uses the local cache.
- **[Mapzen / Tilezen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)** —
  regional elevation, downloaded as Terrarium tiles from the public AWS-hosted
  dataset. The collection credits providers including **Copernicus / European
  Union EU-DEM** and the **U.S. Geological Survey** for global SRTM and GMTED2010
  data. Provider-specific attribution and license notices are preserved in
  [terrain-attribution.md](../data/terrain-attribution.md), from the
  [upstream attribution document](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

Original downloads are preserved in [Saint-Cyr cache](../data/saint-cyr/cache/),
[Luxeuil cache](../data/luxeuil/cache/) and [Tehran cache](../data/tehran/cache/), with source timestamps and checksums in
their respective `manifest.json` files.
Source dates can differ between layers; this is a cached scenery snapshot,
not a live map. These data-source credits and licenses apply to the geographic
data separately from the application code.

At runtime, the browser loads processed map, elevation and POI assets from the
game's own website, never from map providers. Higher-detail map and ground tiles
are generated locally from those assets. Repository source caches are not a
browser offline cache; the app does not provide offline caching.

## Golden Crown model study

Open the standalone [F-5E garage](https://sinataghva.github.io/3d-plane/golden-crown.html), or [preview it locally](http://127.0.0.1:5173/3d-plane/golden-crown.html) with the development server running. Drag to orbit, scroll to zoom, choose side, upper, or underside views, toggle the landing gear, or select aircraft 1–6 to inspect both English and Persian tail numbers. The procedural Three.js model lives in `src/aircraft/goldenCrown.js`; it is shared by the ambient show and playable leader flight inside the Mehrabad scenario. The garage is included in the production build at its own shareable URL; it is not linked from the game menu.

The airframe is refined against [USAF F-5E photographs](<https://commons.wikimedia.org/wiki/File:Northrop_F-5E_(SN_72-01401)_061006-F-1234S-066.jpg>). The livery is an original interpretation informed by user-supplied Golden Crown plan and model images (using the HA3397 multi-view sheet for the distinct upper/lower paint and English/Persian side markings), [IIAF historical photographs](https://commons.wikimedia.org/wiki/File:6_Imperial_Iranian_Air_Force_F-5Es_in_an_arobatic_exhibit.jpg) and [Fred Shammas's Golden Crown F-5E model](https://www.arcair.com/Gal3/2301-2400/Gal2339-F-5-Shammas/00.shtm). The model uses the [USAF flight manual’s dimensions](https://usaf-sig.org/index.php/references/downloads/4-technical-orders/38-type-specific/52-f-5-tiger-ii-northrop?download=111%3At-o-1f-5e-1-flight-manual-for-the-f-5e-f#page=16) of 14.68 m overall and 8.13 m across the tip rails.

Each pilot sits beneath a clear hood. The ailerons, stabilators and rudder follow each aircraft’s motion without changing flight handling. The supplied Pahlavi crown and the Persian [IranNastaliq inscription](../public/textures/golden-crown/README.md) are painted onto the curved surfaces in `src/aircraft/goldenCrownPaint.js` so they respond to the same lighting as the airframe.

## Fly Golden Crown at Mehrabad

The Tehran F-4 mission includes six Golden Crown F-5Es with individual tail numbers and matching serials from the supplied decal reference: 1 → 3-7099, 2 → 3-7015, 3 → 3-7046, 4 → 3-7078, 5 → 3-7079, 6 → 3-7136. Serials use Latin digits on the English side and Persian digits on the Persian side. Their four-minute, continuously looping routine includes a formation arrival, coordinated turn, mirrored solo looping breaks with outward exits, opposed 360° rolls by two of the core four while the other two fly level, upright/inverted solo pair, rejoin, gear-down pass with lights, and departure. Smoke follows each aircraft's recent path as continuous, soft-edged trails that stay attached to the exhausts, widen, and fade with age. The default stylized smoke uses green on the left, white in the centre and red on the right (two jets per colour); choose **Smoke → White** in review for neutral smoke. The flag-colour smoke is an artistic addition, not a historical claim. Choreography is inspired by the [Manoto Golden Crown documentary](https://www.youtube.com/watch?v=1umNa1gHjb4&t=2214s) and supplied archival stills; timing, spacing and routes are authored for the game, not an exact historical reconstruction.

Choose **Fly Golden Crown** in the Mehrabad flight to take control of leader **#1 at its current position and speed**. The same five wingmen follow you; solos already performing a maneuver finish it and then rejoin. There is no separate main-menu scenario or player-facing video timeline.

- **Space** releases the two solos when the formation is settled, level, and at a suitable speed/altitude. While they are away, each fresh press commands one full outward opposed roll by two core wingmen (left counterclockwise, right clockwise when viewed from behind), about **2.5 seconds** per roll. Each roll follows a continuous shallow arc: the pair rise as they rotate, then descend through the second half and meet formation altitude as the rotation finishes. Another press queues another roll; holding Space does not repeat it. Mobile has a **Maneuver** button and a speed slider.
- **W/S** changes the F-5's target speed; arrows and **A/D** retain pitch, bank, and rudder controls. **V** cycles chase, cockpit, and orbit views, with a temporary camera-view toast in F-5 mode (also shown when using the mobile camera button). Temporary toasts explain when to hold steady or adjust speed. Every rejected Space press or maneuver tap shows the current blocking reason again, even if its earlier toast has faded. Temporary prompts explain when to press **Space** for maneuvers; no permanent desktop maneuver button is shown. On mobile, the maneuver action replaces bomb/fire. A **Return to F-4** button beside the camera controls returns control to the Phantom. **Fly Golden Crown** uses the same position, and Photo mode remains available while flying the F-5. The radar and world map show all six Golden Crown aircraft in both F-4 and F-5 modes; the radar follows the controlled aircraft at the usual jet scale. The large yellow marker always represents the F-4, and the six small blue markers represent the F-5s. Radar and Flight Data keep the same positions in both modes. Smoke is always on for all six aircraft; Space never toggles it.
- Solos automatically intercept your moving formation. Keep a reasonable speed and heading to help them return. New rolls are unavailable once solos start rejoining; accepted rolls finish before the solos close into their slots.
- **Return to F-4** restores control of the F-4 wherever it has reached. An unattended airborne F-4 maintains its handoff speed and direction, with terrain/obstacle checks; a parked F-4 stays parked. The same F-5 team regroups and flies a connecting leg back into its scripted show, without teleporting. You can take control again during that return.

The F-5 uses arcade aerobatic handling with bounded follower acceleration and catch-up speed. It is an airborne leader experience; coordinated takeoffs/landings, guidance gates, actual-flight replay, and video export are not included. Local terrain detail follows the controlled aircraft. Aircraft geometry/materials are shared and batched; smoke keeps a bounded history across control handoffs and has fewer samples on low graphics quality. Clouds and smoke share camera-depth layers. Settings/photo pause and a hidden tab pause the active simulation. Native phone performance still requires device testing.

### Development / filming viewer

With the development server running, [the dedicated display review URL](http://127.0.0.1:5173/3d-plane/?mission=tehran&goldenCrown=review) retains the scripted viewer: play/pause, seeking, one-second stepping, maneuver selection, aerial/solo/ground views, white or tricolour smoke, and collapsible controls. It starts paused and holds the F-4 while reviewing. This viewer has no entry in the normal game UI; its code is excluded from production, where the legacy query parameter does not enable it.

## Getting Started

### Prerequisites

- Node.js 24 (the version used by deployment)
- npm

### Installation

```bash
npm install
```

### Run Locally

```bash
npm start
```

The Vite development server runs at:

```text
http://127.0.0.1:5173/3d-plane/
```

### Build

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

The preview server runs at:

```text
http://127.0.0.1:4173/3d-plane/
```

## Controls

- **W / S**: Increase or decrease thrust
- **A / D**: Rudder left/right
- **Arrow Left / Arrow Right**: Bank and turn left/right
- **Arrow Down**: Pitch nose up
- **Arrow Up**: Pitch nose down
- **Space**: Toggle blue smoke on the Saint-Cyr light aircraft (each puff lasts
  eight seconds, fading after two), hold for Mirage cannon fire, or release one
  bomb per press on the F-4 (minimum 10 m above ground). In Maverick TV, press once to lock and again to launch. At Al Dhafra, press once to search and again on lock to launch. In the Atlas, each press releases one jumper when the aft door is at least 150 m above terrain. Clicking game buttons
  does not keep keyboard focus; Space remains the aircraft action input during flight.
  Use Enter to activate a keyboard-focused minimap.
- **Q** cycles radar range at Al Dhafra. **Esc** cancels a search or lock.
- **G**: Toggle jet landing gear in flight
- **P**: Open/close settings and pause/resume
- **V** cycles between chase, cockpit and orbit. In the cockpit, drag outside the controls to look around. Press **Home**, double-click or double-tap to centre the view.
- **C** opens or closes photo mode. **Esc** also returns to flight.
- **F** cycles Rafale → Patrouille → A400M Atlas → Rafale in Paris. In Tehran it switches between the F-4 and the display team.
- **Mobile video-camera button**: Cycle the same views directly beside the photo button
- **Hold M**: Show the full regional map; release to close
- **Click/tap minimap**: Keep the map open; close with **×** or **Escape**

In orbit camera mode:

- **Left-click + drag**: Rotate around the plane
- **Right-click + drag**: Pan
- **Scroll**: Zoom

## Flight Notes

### Takeoff

1. Increase thrust with **W**.
2. In the Saint-Cyr Robin, build to about 100 km/h.
3. Pitch up gently with **Arrow Down**.
4. Keep climb angle moderate so the plane does not lose too much speed.

### Flying

- The plane follows its nose direction more naturally when climbing or diving.
- In the Robin, banking starts a turn. Pull back gently to hold altitude. At 160 km/h, a level 30° bank changes heading about 7° per second.
- In level flight the Robin cruises near 200 km/h at 75% throttle and reaches about 220 km/h at full throttle. A full-power climb at 160 km/h gains about 4–5 m/s.
- Gravity affects speed: climbing costs speed, diving can gain speed.
- Low speed or high pitch can trigger a stall. Wings-level stall speeds for the Robin are about 100 km/h with flaps up and 90 km/h with full flaps. A steep bank raises the stall speed.

### Landing

1. Reduce thrust with **S**.
2. Descend gradually.
3. Keep the plane mostly level near the runway.
4. Avoid hard sink rates or steep pitch/roll angles on touchdown.

## Testing

Run unit tests:

```bash
npm test
```

Run linting and type checks:

```bash
npm run lint
npm run typecheck
```

Check formatting:

```bash
npm run format:check
```

Format the project:

```bash
npm run format
```

Install the browser once, then run visual regression tests:

```bash
npx playwright install chromium
npm run test:visual
```

Update visual baselines after intentional visual changes:

```bash
npm run test:visual:update
```

## Project Structure

```text
src/
  missions/     Resolve mission IDs and link flights to their regions
  aircraft/     Capabilities, playable rosters, model loading and animation
  display/      Formation flying, aircraft handoff and Atlas drops
  range/        Southern Range activities for the Phantom
  intercept/    Provence departure and interception
  flight/       Physics, controls, metrics and simulation clock
  scenery/      Geography, terrain, surfaces and airfield objects
  rendering/    Scene, cameras, quality and instancing
  effects/      Clouds, water, Mach transition and tracers
  audio/        Flight audio and sonic boom
  ui/           Mission selection, settings, HUD and styles
  map/          Cartography, minimap, full map and destinations
  automation/   Machine flight control and screenshot scenarios
  launch.js     Flight selection and startup
  main.js       Application setup and game loop
missions/      One folder per showcase with mission.json and a flight guide
scripts/
  missions.mjs  Discover and validate the mission catalog
  scenery/      Map/elevation source download and cached-data import tools
  flight/       Flight validation, planning and performance tools
  capture/      In-game preview capture
data/          Region definitions, processed geography and source caches
tests/
  fixtures/     Deterministic flight data
  visual/       Browser tests and screenshot baselines
public/        Audio, icons, scenario previews and app manifest
note/          Ignored working notes and screenshots
```

Unit tests stay beside the modules they exercise. Run scripts from the repository root.
Builds, test results and dependencies are generated locally. The repository keeps source caches and regression screenshot baselines.

## Customization

To fly a different combination of existing content, [add a mission](../missions/README.md#add-a-mission). The [catalog builder](../scripts/missions.mjs) validates the definitions at startup. The [runtime catalog](../src/missions/catalog.js) resolves a mission ID to the same chart object used by the scenery loader. The [picker](../src/ui/missionPicker.js) and direct URLs share this lookup.

For new behavior, start in the subsystem that owns it.

| Task | Entry points |
| --- | --- |
| Set up a flight and run the simulation | [Launcher](../src/launch.js), [main loop](../src/main.js) and [fixed simulation clock](../src/flight/simulationClock.js) |
| Define an aircraft and its actions | [Aircraft guide](../public/aircraft/README.md), [capabilities](../src/aircraft/capabilities.js) and [roster](../src/aircraft/roster.js) |
| Change flight behavior | [Shared state and Robin physics](../src/flight/physics.js), [jet physics](../src/flight/jetPhysics.js), [attitude](../src/flight/jetAttitude.js) and [Rafale controls](../src/flight/rafale.js) |
| Inspect procedural fallback models | [Robin](../src/aircraft/airplane.js), [Mirage](../src/aircraft/mirage.js) and [Phantom](../src/aircraft/phantom.js) |
| Set up cockpit instruments and views | [Seat](../src/aircraft/interior.js), [displays](../src/aircraft/cockpitDisplays.js), [fallback overlay](../src/ui/cockpitOverlay.js) and [camera](../src/rendering/camera.js) |
| Configure guides and controls | [Flight deck](../src/ui/experience.js), [jet controls](../src/flight/jetControls.js), [HUD](../src/ui/hud.js) and [warnings](../src/ui/warnings.js) |
| Build a chart or adjust ground contact | [Region guide](../data/README.md), [geography](../src/scenery/geography.js), [terrain](../src/scenery/terrain.js) and [ground detail](../src/scenery/groundDetail.js) |
| Change navigation | [Minimap](../src/map/minimap.js), [world map](../src/map/worldMap.js), [viewport](../src/map/mapViewport.js) and [destinations](../src/map/destination.js) |
| Adjust visual effects | [Clouds](../src/effects/clouds.js) and [tracers](../src/effects/machineGun.js) |

## Asset Conventions

The game generates building, tree and cloud meshes and loads local exports for
[aircraft](../public/aircraft/README.md), [cockpits](../public/cockpits/README.md)
and [ships](../public/maritime/README.md). Geographic source data and processed
scenery live in `data/`. The build packages the maps, elevation and attribution
for local loading. Other runtime assets live in `public/audio/`, `public/icons/`
and `public/previews/`. Reference public assets using
`import.meta.env.BASE_URL` so deployment under `/3d-plane/` works.

## Deployment

The project is deployed as a static site with GitHub Pages.

For a repository page at:

```text
https://sinataghva.github.io/3d-plane/
```

Vite should be configured with:

```js
base: '/3d-plane/';
```

The existing GitHub Actions workflow builds the app with `npm run build` and publishes `dist/` to GitHub Pages after pushes to `main` or a manual dispatch.

Production builds pack scenery and 3D models losslessly. Serve the entire
`dist/` directory, keeping the versioned city paths and binary files intact.
The full map download in each flight saves a gzip-compressed JSON database.
The site uses a separate binary URL for these downloads so static hosts
preserve the archive. Original inputs and credits remain in the repository.
The model loader and build enforce an 8 MiB decoded limit per GLB.

## Technologies Used

- Three.js
- Vite
- JavaScript
- HTML
- CSS
- Vitest
- Playwright

## Machine / agent controls

Open `/3d-plane/?automation=1` to opt into machine control. The simulation
starts paused, with a visible **Take control** button. Normal URLs retain
keyboard/touch play and do not expose the automation API.

Supporting browsers discover nine WebMCP tools: `get_flight_state`,
`set_flight_controls`, `step_flight`, `fly_flight`, `fly_route`,
`resume_flight`, `pause_flight`, `reset_flight`, and `release_flight`.
No HTTP API, server, credentials, or extra dependencies are needed.
If WebMCP is unavailable, the same API is available as `window.planeAutomation`.

```js
const flight = window.planeAutomation;
flight.setControls({ throttle: 1 }); // instant full throttle
flight.step({ seconds: 1 });
flight.setControls({ pitch: 0.3 });
flight.step({ seconds: 0.75 });
flight.setControls({ pitch: 0 });
flight.step({ seconds: 8 }); // continue the climb
flight.getState();
// flight.reset();   // paused, zero throttle, back at the runway
// flight.release(); // resume real time under keyboard/touch control
```

Throttle is 0–1. Pitch, roll, and rudder are -1–1: positive means nose up,
bank right, and yaw right respectively. `fire` is a boolean. Partial commands
preserve unspecified controls; inputs persist until changed. Invalid values
are rejected before any changes are applied.

For Saint-Cyr, each `fire: false` → `fire: true` transition toggles smoke;
holding `fire: true` does not toggle repeatedly. Telemetry includes `plane.smokeOn`.
For the Phantom, each `fire: false` → `fire: true` transition requests one bomb;
holding `fire: true` does not repeat. Telemetry includes `plane.bombs` with
remaining count, reload seconds, active falling bombs and the latest predicted
impact. Prediction is prepared incrementally on rendered frames, not on every
headless physics substep.

`step` advances the existing physics at 60 Hz for 1/60–10 simulated seconds,
rounded to the nearest tick. It stops early on a crash or when required
collision data is still loading. For fast scripted travel, use
`await flight.stepAsync({ seconds: 10 })`. It waits for the remaining ticks
and rejects after 20 seconds of unavailable coverage. The machine step
tool uses the same behavior. For synchronous `step`, check the change in
`simulationSeconds`.
If the plane is intact and a step was short, yield to the browser and retry
only the remaining ticks. Bound the wait in unattended scripts in case the
scenery is unavailable. Telemetry includes
simulation time, a detached copy of plane state and controls, altitude in
meters and the HUD speed in km/h. No simulation time passes between calls.
Reset explicitly after a crash. Release preserves throttle but clears machine
steering/fire; reload the automation URL to regain machine ownership.

For a visible demonstration, use `await flight.fly({ seconds: 3 })` (WebMCP:
`fly_flight`) instead of `step`. It renders flight in real time using the same
60 Hz simulation, then pauses for the next command. Other step/fly/reset
commands are rejected while it runs; controls can be adjusted and **Take
control** interrupts machine advancement. Hidden tabs can delay animation.

For ongoing flight, call `flight.resume()` / `resume_flight`. It continues
between tool calls; `setControls` changes inputs while flying. Call
`flight.pause()` / `pause_flight` to stop continuous advancement. Crashes
automatically pause it. Keyboard/touch still require **Take control**.

For uninterrupted demonstrations with precise timing, call
`flight.flyRoute({ stages: [{ seconds: 1, controls: { throttle: 1 } }, ...] })`
or `fly_route`. Stages execute back-to-back in real time without tool latency
between them. Limits: 1–360 stages, up to 10 seconds each, 180 seconds total.
The whole route is validated first and stops on a crash or human takeover.

The WebMCP `fly_route` command starts in the background and returns immediately
to avoid browser-tool timeouts. Read `get_flight_state` for `routeStatus`
(`running`, `completed`, `crashed`, `released`, or `failed`) and `routeError`.
JavaScript callers can use `startRoute` for the same behavior or await `flyRoute`.

## Rendering performance

[Graphics presets](../README.md#flight-graphics) change live and are saved locally. Auto starts at Standard on WebGL 2, coarse pointers or devices with four or fewer logical processors. On mobile, **Systems → Resolution** sets 1×, 1.5× or 2× (default) independently of the graphics tier on either backend. The actual drawing buffer is capped by display density and 2.2 megapixels. The graphics tier controls shadows, terrain refinement, and WebGPU cloud, reflection and post-processing costs. Other WebGPU sessions start at High. After 90 warmup frames, a 150-frame window with a median below 13 ms and a 95th percentile below 17 ms can promote a stationary flight to Ultra. Two consecutive slow windows (median above 22 ms or p95 above 25 ms) drop one tier, followed by another warmup. Manual choices stay fixed. Auto remembers the tier by region, backend, approximate display pixel count and mobile resolution setting. Previously saved Low becomes Standard. Balanced and High become High.

Use a mission URL such as `/3d-plane/?mission=paris&renderer=webgpu&quality=high`. Inspect the flight canvas attributes `data-backend` and `data-quality` to verify the result. `renderer=webgl` forces WebGL 2. `effects=off` bypasses WebGPU compositing. `lighting=original` and `models=original` independently restore the earlier light rig or aircraft. `renderer=legacy` selects WebGL 2 with both of those options. Shared scenery updates still apply. A lost WebGPU device triggers one WebGL 2 reload. The graphics controls remain available on both paths.

High and Ultra share scenery budgets except where noted. Standard uses the internal balanced scenery profile. The low profile is retained for compatibility and test fixtures.

Trees share geometry/materials in spatial instancing batches, preserving culling
of off-screen regions. Soft cloud billboards share one instanced draw call; wind
is applied in the shader without per-frame instance uploads. The HUD updates at 10 Hz
and radar at 15 Hz, while cameras, cockpit instruments and flight animation
follow the browser frame rate. Automation physics substeps do not each submit
a render frame.

## Simulation timing and inputs

Keyboard/touch play advances the same 60 Hz physics ticks as automation,
independently of rendering refresh rate, including automatic wing leveling.
Frames longer than 250 ms have bounded
catch-up, and hidden-page transitions clear leftover fractional time.

The vertical-speed instrument, flight condition labels, terrain warnings, and
agent telemetry include both the lift/gravity component and pitch-directed
vertical movement. HUD, cockpit and telemetry share the same display units;
stall warnings account for the same flap reduction used by physics. Heading
wraps to 000–359 through repeated turns.

Losing window focus or hiding the page releases held keyboard and touch input.
Touch cancellation/lost capture also releases controls; multiple fingers and
keyboard/touch presses are tracked independently. Camera cycling
ignores key repeat, and flight keys leave focused form controls alone.

### Flight experience

Al Dhafra starts the interception on the apron. On other flights the Guide menu offers dismissible takeoff tips,
landing help, and optional circuit challenges: Saint-Cyr asks for a climb to
50 m and a full turn before landing in the takeoff direction; Luxeuil uses four
waypoints above 150 m AGL, as does Tehran. There is no timer or forced
landing. Collapsible controls leave more room for the view.

The settings menu pauses flight and provides camera, guide, graphics and time-of-day
dropdowns, sound controls, and restart/change-flight buttons. Its compact grid fits
desktop and mobile screens, including phone landscape safe margins. The touch throttle slider sets thrust directly, including immediate
100%. Using pause, restart, or the slider takes control from an automation flight.
Crashes wait for **Return to runway**; feedback explains excessive descent or
attitude. Successful touchdowns report runway/off-field location and descent rate.
The chase camera eases its position while cockpit view follows the aircraft bank.
Grass runway markings and edge boards help alignment; roads, field boundaries,
and woodland provide geographic landmarks and motion cues.

Hold **M** to view the full-screen, north-up world map; release it to close.
Click or tap the minimap to keep the map open, then use **×** (or Escape) to close.
The map keeps fixed world bounds while the aircraft icon tracks position and
heading live. Flight continues while viewing the map. Outside the mapped terrain,
the icon stays at the map edge and the position readout indicates this explicitly.

### Clouds and wind

Cloud banks cover the whole region and continue beyond the detailed map. Varied
cumulus banks sit roughly 420–1,100 m above the airfield datum, with sparse,
stretched high clouds above them. Clouds use locally generated soft silhouettes;
no cloud images are downloaded.

A light westerly wind moves the clouds 3 m/s east and 1 m/s north. This is visual
weather and does not change aircraft handling. Clouds fade into the distance and
wrap outside visibility, so long flights do not exhaust the cloud field. Pause
freezes their movement; visual regression fixtures use a fixed cloud state.

## Experience development and automation

The [picker](../src/ui/missionPicker.js) and direct URLs use the same [mission catalog](../src/missions/catalog.js). To add a flight on an existing chart, follow the [mission guide](../missions/README.md#add-a-mission).
`src/aircraft/mirage.js` and
`src/aircraft/phantom.js` create the jets, while `src/aircraft/capabilities.js`
declares jet and weapon behavior. `src/flight/jetPhysics.js` implements shared
arcade handling. Use `?mission=luxeuil&automation=1` or `?mission=tehran&automation=1`
for opt-in machine control. `setControls` accepts `boost`, `gearDown`, and
`airbrake` booleans in addition to the existing inputs. Hold boost with
`{throttle: 1, boost: true}` and release with `{boost: false}`. Pausing, human
takeover, reset, focus loss, or the end of a bounded animated flight clears boost.
Telemetry includes `plane.aircraft`, `plane.mission`, engine power and gear state.

Tehran also has reproducible regional views at
`?mission=tehran&visual=tehran-city` and
`?mission=tehran&visual=tehran-desert`. These freeze the aircraft 700 m above
local terrain for presentation checks. The shared `chase`, `cockpit`, `card`,
and `exhaustBoost` views work with the Phantom too; `&time=sunset` or
`&time=night` selects deterministic lighting.

Tehran's dense building scenery uses 6 km on Standard and 10 km on High and Ultra, with a screen-door fade over the outer quarter of each range and building
shadows limited to the nearby 1.5 km. Distant roads and land-cover textures remain visible.
This reduces submitted geometry and draw calls, not the memory needed to load the
whole cached region. French scenery keeps its existing building visibility.
Ground-detail, traffic and parked-aircraft budgets remain bounded by their
existing presets. The 50.6 × 35.6 km perimeter includes the complete mapped
Saadabad complex and Darband with a foothill margin. All geographic assets are
cached locally. Native-phone memory use and frame-rate performance remain unverified.

### Close Tehran building detail

Nearby generic buildings gain thin roof-boundary lines, subtle wall-colour
variation and decorative window patterns. These reuse the existing geometry and
night-window attributes; they add no building triangles, draw calls or attribute
buffers. Footprints, heights, courtyard holes and night-light occupancy are
unchanged. Custom landmarks and specialised airfield models keep their own treatment.

| Preset | Full close building detail | Smooth fade | Beyond fade |
| --- | --- | --- | --- |
| Standard | Up to 400 m | 400–800 m | Existing building appearance |
| High and Ultra | Up to 600 m | 600–1,200 m | Existing building appearance |

Distances use the existing camera-to-vertex distance, interpolated across each
triangle. This includes vertical distance and is independent of the ground
texture's altitude gate, so a nearby tall building can retain detail. Small
window patterns also fade when they become too small to resolve.

Windows and colour variation are illustrative, not surveyed architecture.
Previously unlit industrial/utility buildings and footprints of at least
1,500 m² do not acquire new window patterns. Roof shapes are not reconstructed:
cached roof metadata is sparse. No additional source downloads are required.
The local prototype measurements found unchanged building geometry storage
(about 171 MiB of attribute arrays) and roughly 60–200 ms extra scene preparation.
Three-run desktop and mobile-viewport comparisons passed the declared frame-time
limits after longer rechecks of noisy static cases; these are host-browser
measurements, not physical-phone results.

See the [preview guide](../public/previews/README.md) to regenerate destination
cards and loading images from the game on port 5173. The same map credits apply.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:visual` and
`npm run build` locally before pushing. GitHub Actions only builds and deploys.

### Custom destination

Open the full map by holding **M** or clicking/tapping the minimap. Click or tap
an empty spot on the chart to choose one destination. At Al Dhafra, a tap on a track selects its L16 report instead. A red pin appears on both
maps and a red terrain-anchored beacon appears in the world, with a distance
label and an edge arrow when off screen. Click elsewhere to replace it. Closing
the map keeps it active; **Clear destination**, restart, or changing flights
removes it. Reaching it never forces a landing or changes your controls.

The full map opens at **1×**. Scroll down to zoom in and up to zoom out.
Click and drag to pan. On touchscreens, pinch to zoom and drag with one finger.
**Fit map** restores the whole region. Saint-Cyr reaches **4×**, Luxeuil
**8×**, and Tehran and Paris **16×**. On these charts the +/− buttons move
in 0.2× steps. Wider charts scale the zoom limit with the number of map
tiles and use proportional steps. The Gulf reaches **132×**. Tehran adds detail above 4×, 8× and 12×.

The heading-up minimap keeps its own range when the full map changes.
The minimap adjusts smoothly with ground speed, aiming for 36 seconds of horizontal
travel to the rim. **R** gives that radius. The Robin covers 1.8–5 km across,
Luxeuil covers 4–20 km and other flights cover 4–24 km. Both charts prioritize
aircraft, guidance and reports, showing additional place names as space allows.
The Gulf minimap uses the same
level 3 detail as the 20× flight map, including the airport surfaces.
While nearby map tiles load, it shows the terrain already under the aircraft.

Zoom and pan persist when closing the map. Restarting or changing
missions resets them. Dragging and pinching never place a
destination. Short clicks/taps still select accurately at the current zoom.

### Ground surface detail

Nearby roads, taxiways and runways use separate terrain-aligned geometry.
Road bends share ribbon edges within each mapped way; shared endpoints between
separate surface-road ways have rounded junction fills to prevent triangular gaps.
Bridges, tunnels and different mapped elevation layers are not joined together.
Luxeuil has sharp runway edges, centre lines, threshold stripes and numbers;
Saint-Cyr retains grass strips with sparse boundary indicators. Markings are
stylized from cached map geometry and runway references. Asphalt/grass grain
and restrained tyre wear are generated locally; there are no new image downloads.

| Preset   | Nearby ground detail                                                  | Maximum requested tiles |
| -------- | --------------------------------------------------------------------- | ----------------------- |
| Standard | Road/runway surfaces and crisp markings within 1,050 m with simple grain | 26                      |
| High and Ultra | Detail within 1,950 m with finer grain, subtle bump shading and tyre wear | 58                      |

Distance includes altitude. Detail fades through the outer 40% of the range and
blends over time. A shared pool keeps at most 80 cached tiles, building at most
two per frame. Recently used tiles remain available beyond the activation
range to avoid rebuilding when crossing a boundary. The original physics and
collision terrain remain authoritative. Distant fields and forests use the
regional texture. Tehran also refines nearby land-cover textures on all presets
with independent 8,192 and 32,768 ground-texture levels; see
[ground-texture budgets and transitions](../data/tehran/MAP-DETAIL.md#low-altitude-3d-ground).
Neither system uses satellite imagery.

For local comparative measurements, run `node scripts/flight/benchmark-ground.mjs current`
with the dev server running. Results and ground screenshots go into
`test-results/ground-benchmark/`. Headless software-rendered timings are not
representative of native GPU performance.

### iPhone / mobile Home Screen

Use Safari's Share menu → **Add to Home Screen** to launch Open Skies without
Safari's address bar. The app includes its own aircraft icon and a standalone
web manifest. Network access is still needed to load the app: offline caching
is not included. Re-add an older shortcut if iOS retains its old icon/settings.

On launch, the app checks for a newer deployed build and refreshes a stale entry
page when online. If iOS closes the web process under memory pressure, a recent
flight checkpoint can restore the aircraft's position on relaunch (within ten
minutes, in the same scenario). To reduce GPU memory use on mobile, lower **Systems → Resolution** to 1.5× or 1×. A checkpoint
does not preserve effects, weapons, or a paused menu.

Mobile flight uses a compact Flight Data panel; tap **Flight details** for the
secondary instruments. The minimap rotates with heading and opens
the full map on tap. Game surfaces suppress text selection, long-press callouts
and browser zoom gestures while the map retains its own pinch zoom. Safe-area
padding keeps touch controls away from the notch and home indicator. The scenario
picker, settings button/dialog, and full-screen map also leave space inside the
iPhone safe areas, including landscape and Home Screen layouts. Desktop
Flight Data displays the full instrument panel. The Provence cockpit uses its own instruments in place of floating Flight Data and radar panels.

### Audio

All aircraft use locally bundled CC0 engine sounds. The Robin uses the propeller sample.
The Mirage, Phantom, Rafale and both display teams share the jet sample.
Only the Mirage has gunfire effects and audio. The Saint-Cyr aircraft emits
blue smoke instead, while the Phantom drops bombs. Wind, touchdown,
afterburner, and gear-motion sounds are also generated. Engine pitch and volume
follow power;
cockpit view muffles exterior sound. Flight deck → Systems provides saved mute and
volume controls. Audio starts after a user gesture and stops while paused or
in the background.

A jet accelerating through Mach 1 produces a procedural sonic boom. In exterior views, a cloud of condensation builds around the rear wing and disperses over 2.2 seconds. Cockpit audio remains muffled. The trigger re-arms below Mach 0.96
after a six-second cooldown, preventing repeated booms near the threshold. These
are stylized gameplay cues, not a simulation of atmospheric condensation or
sound propagation to ground observers.

See the [audio credits and listening checklist](../public/audio/README.md) for every sound, its source, and how to trigger it individually.

### Nearby railways and water

Saint-Cyr, Luxeuil and Tehran share the road-detail tile budget with railway and water surfaces.
Standard shows ballast, rails and sharp water geometry. High and Ultra add repeating
rail sleepers and finer gravel.
Nearby detail fades with distance and altitude; no more than 80 tiles are cached,
with up to two built per frame and a time check before starting the second tile.

Rivers, streams, canals, lakes and ponds use separate surfaces, preserving polygon
islands. Mapped tunnels, culverts, covered channels and inactive railway sections
are excluded from surface detail. Existing water polygons take precedence over
centreline detail. Stream widths are estimated by type when absent from OSM.
Most bridges follow the terrain. Selected Luxeuil and Tehran crossings have
raised decks with estimated heights. Narrow shoreline heights remain limited by the regional elevation grid.

Surface waterways participate in water-landing detection; covered channels do not.
WebGPU combines animated ripple normals with sky reflections and a view-dependent water colour. WebGL 2 uses these presets.

- **Standard** uses gentle animated ripples and soft sunlight highlights.
- **High and Ultra** use two ripple layers, subtle moving colour variation and richer highlights.

Fine ripples fade with viewing distance to reduce shimmering. On WebGPU,
nearby water can reflect the aircraft, ships and shoreline scenery. WebGL 2
skips that reflection pass. In the Gulf, look for bow waves and stern wash
behind moving ships. Water animation leaves collision heights unchanged.

All data comes from local caches. See [scenery data notes](../data/README.md) for reproduction and attribution.

### Airfield scenery

Saint-Cyr retains its grass runways and modest aeroclub character, with pale
hangars, sliding-door panels and upper windows. Luxeuil uses larger utilitarian
hangars, rounded shelter roofs and its mapped control tower. Buildings follow
cached OpenStreetMap footprints and existing height estimates; facade colors,
doors and roof profiles are stylized, not surveyed architectural reproductions.
No new building locations are invented. Parked aircraft and service vehicles are separate fictional scenery, as described below.

Nearby mapped aprons have crisp terrain-aligned surfaces. Explicit grass,
asphalt and concrete tags take precedence over mission defaults, including
Saint-Cyr's mix of grass and paved taxiways. Unspecified surfaces use paved
Luxeuil and Mehrabad taxiways and aprons, and grass Saint-Cyr taxiways. Yellow centerlines
follow mapped paved taxiway lines; they are illustrative markings, not surveyed
paint layouts. Grass runway boards remain at Saint-Cyr. Luxeuil's mapped
landing-light row has simple unlit-in-daylight fixture geometry with a bright
material; it does not add dynamic lights or a complete night-lighting system.

Building detail shares the existing spatial batches on every graphics preset.
Apron and taxiway detail uses the same distance ranges and bounded
tile cache as roads. All data and aviation
tags come from the preserved local source caches.


### Parked aircraft

At Al Dhafra, the five Rafales ahead of the player taxi onto 31L, take off
and continue on patrol. Each keeps its own callsign throughout the sortie.

Saint-Cyr has eight parked light aircraft on suitable mapped apron areas,
including grass parking. Luxeuil has twelve parked Mirage 2000s on mapped aprons.
Mehrabad has eight parked F-5 Tigers and three generic Airbus-style airliners.
These are fictional decorative placements, not a representation of present-day
base inventories or operations. They reuse the game aircraft models with engines
off, stationary propellers and landing gear down; they have no separate audio,
flight simulation or collision bodies.

Placement is reproducible and keeps the aircraft envelope inside each apron,
outside holes, clear of buildings, roads, runway/taxiway corridors and the departure
spawn. Steep ground and crowded areas are skipped. One shared baked mesh per
aircraft type is instanced in spatial batches, with visibility ranges of 1,400 m on Standard and 2,500 m on High and Ultra. No external models or textures are loaded.


### Service vehicles

Five parked service vehicles at Saint-Cyr and twelve at Luxeuil add activity to
mapped aprons. The fleet includes vans, towing tugs and fuel trucks, with civilian
white/blue paint at Saint-Cyr and muted military colors at Luxeuil. These original
procedural models are fictional scenery, not a record of either airfield’s fleet.
They are stationary, with no engines, audio or collision bodies.

Placement shares the apron, building, route and slope checks used for parked
aircraft, and also reserves clearance around every parked aircraft. Vehicles use
at most three instanced draw calls per mission and visibility ranges of 1,000 m on Standard and 1,800 m on High and Ultra. No external assets or network data
are needed.

The bottom-left FPS counter shows rendered frames per second, averaged over half
a second. It resets after switching tabs and does not cap high-refresh displays.
A stable 60 FPS is the target on a 60 Hz screen; simulation ticks remain separate.


### Time of day

Open **Flight deck → Flight**. **Time of day** offers **Day** (default), **Late afternoon**, **Sunset** and **Night**. A change blends over five seconds of flight. **Day cycle → 30 min** advances continuously from the current light through night and back to day. Choose **Fixed** to hold the light. The cycle pauses with the flight. Its speed is illustrative and independent of real time and location.

**Weather** starts on **Random** and draws once per new flight. Choose **Clear**, **Scattered**, **Broken**, **Overcast**, **Rain** or **Haze** to override it until you choose Random again. Changes blend over eight seconds of flight. The weather affects visibility, clouds, rain, lighting and jet condensation. Wind and aircraft handling are unchanged. Weather, clock mode and the selected time are saved locally when storage is available.

For a repeatable scene use a URL such as `?mission=luxeuil&weather=broken&time=afternoon&cycle=0`. Weather accepts the lowercase option names. Time accepts `day`, `afternoon`, `sunset` and `night`. Set `cycle=1` for automatic progression. Visual and automation sessions start with scattered clouds and fixed time unless explicitly overridden.

Runway edge and threshold lights fade in as daylight falls or visibility drops. They are decorative navigation aids. Their placement and operation do not establish real-world night capability.

At sunset and night, a stable selection of civilian buildings has warm glowing
windows. Some rooms and buildings remain dark. These decorative windows reuse
the building geometry, add no light sources or draw calls, and fade when too
small to resolve. Airfield buildings and utility sheds/garages are excluded.

### Photo mode

Use the camera icon beside Settings to pause the flight and hide the flight HUD.
Drag to orbit the aircraft, scroll or pinch to zoom, and right-drag or use two
fingers to pan. **Reset view** frames the aircraft again. **Hide controls** clears
the photo toolbar; tap/click the scene to restore it. **Return to flying** or
**Esc** resumes the flight with your previous camera view. Use your device's
normal screenshot controls; there is no capture, download or save feature.

### Moving road traffic

Small decorative cars follow suitable mapped civilian roads, with fewer cars in
rural Luxeuil. Nearby limits are **20 on Standard / 40 on High and Ultra at Saint-Cyr** and
**10 / 20 at Luxeuil**. These are maximum active populations, not
guaranteed visible counts or totals across the whole map. Cars are visible up to
1.5 km away, with a separate 1.8 km retention radius to prevent boundary popping.
Cars use shared instanced geometry with no shadows and pause in Settings or Photo
mode. They keep to the right and avoid paths and airfield service routes.
Luxeuil follows one-way streets and roundabouts and allows cars on
[three river bridges](../data/luxeuil/README.md#roads-and-river-crossings).
Other French bridges and tunnels are excluded. Tehran supports the structures
described below. Population is spread across geographic cells and weighted by road length
and class. Cars keep their identities, follow connected mapped road segments,
and turn around at two-way dead ends. Cars retire at one-way dead ends. New cars enter beyond visibility; distant cars
fade without shrinking. This is decorative traffic, without traffic-light rules,
collision simulation or engine audio.

### Tehran bridges and tunnel entrances

Cached OSM bridge/tunnel tags now drive scenery and decorative car routes.
Vehicle decks, pedestrian decks and tunnel approaches share estimated road
profiles with the cars. Navigation-map tunnels use muted dashes; underground
routes are not painted onto the 3D ground. The existing custom Tabiat model is
preserved. Water and bank overlays retain their terrain height offset without
a slope-scaled depth bias, so they do not draw over low bridge decks.

| Treatment | Geometry and assumptions | Traffic |
| --- | --- | --- |
| Vehicle bridge | Deck, parapets, ramps and simple pillars. Nominal lift of 7 m per estimated layer band (1–3). At mapped vehicle-road crossings, decks are raised as needed for an estimated 4.5 m underside clearance, including over lower bridge levels. Short bridges extend their ramps onto connected surface roads rather than sacrificing crossing clearance. Clearance adjustments taper at 6% relative to terrain; original ramps use up to 8%. Connected fragments share endpoint heights. `layer` establishes order, not surveyed metres. | Cars follow the deck; separate roads underneath remain available. Pillars are omitted where they would block another mapped carriageway. |
| Pedestrian bridge | Nominal lift up to 6 m, with the same vehicle-crossing clearance adjustment; narrow deck and parapets; existing Tabiat landmark retained. | No cars on pedestrian-only routes. |
| Tunnel entrance / short underpass | Generic concrete mouth, dark recessed end and retaining walls following the connected surface road, including bends. Approach length up to 40 m, shortened at the end of the connected source way. Estimated depth 5.2 m, opening 5.4 m high; entrance width follows the approach road (clamped to 2–28 m). One continuous road ribbon keeps the same width and material through the descent; roadside walls emerge gradually. Terrain cuts and car descent follow that path. | Cars remain visible on approaches, hide during underground travel, and emerge at the other end. Route progress and travel time continue while hidden. |
| Tunnel branch merging into the middle of a surface road | Surface-height mouth avoids excavating the through road; hidden tunnel profile meets that road at grade. | Joining paths remain connected. This is a simplified merge, not surveyed portal architecture. |
| Covered ways, building passages, construction/proposed roads | Not promoted to generic road bridges or tunnel mouths. Existing surface eligibility still applies. | Not enabled as tunnel traffic; pedestrian classes and explicit car restrictions remain excluded. |

Decorative cars are about 1.7 m tall; with their placement offset, their roofs
are about 1.8 m above the road. Clearance checks use intersecting cached road
segments and their carriageway widths. They cannot establish clearance for
unmapped roads or missing grade-separation tags. Raised approaches share the
same deferred tile loading as the decks.

These are flight-view scenery estimates, not engineering models. Complex ramp
shapes, exact clearance, portal facades and underground geometry are not surveyed.
Aircraft and bomb ground collision are unchanged: the visual entrance recesses
are not flyable bores, and decks do not add landing/collision surfaces.

| Preset | Nearby structure radius | Maximum active 500 m tiles | Tehran active-car limit |
| --- | --- | --- | --- |
| Standard | 1.7 km | 24 | 120 |
| High | 2.4 km | 48 | 240 |

Distance is measured from the camera to each tile's bounds, including height.
The nearest eligible tiles are selected every 15 frames. One tile is prepared
at a time in resumable steps, targeting 2 ms of preparation per frame. Individual
feature or mesh-finalization steps may exceed this cooperative budget. At most
one completed tile is activated per frame, together with its terrain cuts;
partial meshes stay hidden and obsolete preparation is cancelled. Up to 64
completed tiles are retained for revisits, with older inactive geometry disposed. Nearby meshes cast shadows within 1.75 km of
the tile centre. These ranges are separate from the three ground-texture levels.

No generic bridge/tunnel meshes are created during scene construction. Local
source metadata and shared traffic profiles are still prepared then. Distant
bridges retain the original flat surface rendering; nearby decks replace those
surface lines. Tunnel terrain cuts are applied only around active entrances and
restored when unloaded. Ground atlases redraw incrementally without resetting
their fade or allocation. The existing custom Tabiat landmark is unaffected.

Cars retain the existing 1.5 km visible / 1.8 km retention ranges. Cars on raised
roads are drawn only when their structure tile is active. Underground travel
continues while hidden; far-away cars may be recycled. No city-wide persistent
traffic or inter-car collision simulation is implied.

The cache describes 2,505 generic bridge feature fragments and 534 portal
endpoints, not that many distinct physical structures. Only nearby geometry is
built; runtime diagnostics report resident triangles/buffer bytes, active and
cached tiles, pending builds, build time and local terrain patches. Counts include
cached inactive geometry but exclude terrain-patch buffers and shared source data.
No new structure textures are allocated.

A subsequent clearance-adjustment comparison (one before/after pair per viewport,
Chromium/Metal on the development host) kept settled p99 frame times at 9.5–9.6 ms.
Moving-view p99 increased from 10.6–10.7 to 11.4 ms; arrival p99 increased from
12.3–12.7 to 13.6–14.2 ms. Startup increased by approximately 0.2 s. Extra raised
approaches increased resident structure buffers on the replay from roughly
1.1 MiB to 1.9–2.0 MiB, with the same 64-tile cache limit. This is a limited local
comparison, not a native-device performance guarantee.

Phase 3 comparisons before the subsequent clearance adjustment on the development host (Chromium/Metal) used three
alternating runs against the pre-Phase-3 renderer for each desktop/mobile-sized
High view. All twelve p95/p99 checks passed the gate of baseline + max(1 ms, 10%)
for arrival, settled views and moving-camera replay. Earlier desktop arrival
failures were addressed by tile-local lookups and resumable preparation, including
a checkpoint between mesh finalization and terrain-cut activation. Loading
ranges, cache limits and visual geometry were retained. Native-phone performance
remains unverified.

| Final-code measurement | Desktop | Mobile-sized |
| --- | --- | --- |
| Median setup, baseline → Phase 3 | 3.685 → 4.240 s | 3.708 → 4.195 s |
| Arrival p95 / p99, baseline → Phase 3 | 9.8 → 9.8 / 12.2 → 12.4 ms | 9.4 → 10.1 / 12.1 → 12.4 ms |
| Settled p95 / p99, baseline → Phase 3 | 9.6 → 9.4 / 11.7 → 10.3 ms | 9.4 → 9.2 / 10.3 → 10.2 ms |
| Moving p95 / p99, baseline → Phase 3 | 10.2 → 9.9 / 13.0 → 11.0 ms | 10.0 → 10.0 / 12.7 → 11.3 ms |
| Settled draw calls, baseline → Phase 3 | 188 → 209 | 212 → 239 |

The representative settled Sadr view retained 0.93 MiB of structure buffers
(13,450 triangles, including inactive cached tiles), rising to 1.08 MiB after
travel; no generic structure meshes exist at scene construction. These are
measured locations/cache histories, not a universal byte limit. Maximum measured
preparation slice and complete structure update were both 7.2 ms, versus 13.6 ms
for the full update before scheduling changes. The 2 ms preparation target is
cooperative: indivisible feature/finalization steps can exceed it. Coarse JS heap
medians were 0.949 → 1.000 GB desktop and 1.000 → 1.070 GB mobile-sized; they
include transient allocations and are not retained-memory measurements. Setup
still costs about half a second more than the pre-Phase-3 renderer. Earlier
performance figures predate the final geometry and scheduling corrections.

Car access restrictions are recovered offline from the preserved OSM caches by
`python3 scripts/scenery/structure-access.py`, producing
`data/tehran/structure-access.json` (8,523 explicitly restricted ways). Specific
motorcar/motor-vehicle tags take priority over general access tags; missing tags
are not proof of public access. Source: [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright).
The small `data/tehran/portal-junctions.json` supplement restores Niayesh approach
way 375989964's original junction vertices from the preserved `roads.json.gz`.
These vertices were removed by simplification; restoring them keeps its joining
road connected in both scenery and traffic. Multiple mapped approach branches
share their entrance's depth, including junctions partway down a ramp. Retaining
walls stop at the exact branch openings; branches do not create extra portals.
No new geographic download or third-party runtime map request is required.

The development benchmark is `HEADED=1 node scripts/flight/benchmark-traffic.mjs`.
It compares identical scripted town flyovers at 0/20/40/80 cars, records frame
times and traffic CPU cost, and saves results under ignored `note/traffic-benchmark/`.
Headed Chromium can use the native GPU; headless results may use software rendering.
