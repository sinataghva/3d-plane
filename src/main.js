import { sceneryBudget } from './scenery/sceneryBudget.js';
import { sharedCoverage } from './scenery/referenceFrame.js';
import { selectDeparture } from './scenery/geography.js';
import { packPath, regions } from './scenery/regions.js';
import { prepareGroundSurface } from './scenery/groundPages.js';
import { loadRegion } from './scenery/loadRegion.js';
import { createInterior } from './aircraft/interior.js';
import { createImpacts, BOMB_LIFETIME } from './effects/impacts.js';
import { impactMotion } from './flight/impact.js';
import { createCrashView } from './rendering/crashView.js';
import { createLaunchAircraft } from './aircraft/launch.js';
import { flightRoster } from './aircraft/roster.js';
import { regionalLandmarks } from './scenery/regionalLandmarks.js';
import { createGoldenCrownDisplay } from './display/goldenCrownDisplay.js';
import { finishLaunchSound, stopMenuMusic } from './audio/menuAudio.js';
import { createGoldenCrownPlayable } from './display/goldenCrownPlayable.js';
import { createRoadStructures } from './scenery/roadStructures.js';
import { aircraftCapabilities } from './aircraft/capabilities.js';
import { createParisTrains } from './scenery/parisTrains.js';
import { createRoadTraffic } from './scenery/roadTraffic.js';
import { createPhotoMode } from './ui/photoMode.js';
import { createCameraShortcut } from './ui/cameraShortcut.js';

import { updateFlightGuide } from './ui/flightGuide.js';
import { createFpsCounter } from './ui/fps.js';
import { createServiceVehicles } from './scenery/serviceVehicles.js';
import { createAtlasDisplay } from './display/atlasDisplay.js';
import { createParkedAircraft } from './scenery/parkedAircraft.js';
import {
    createMachEffect,
    createMachTransition
} from './effects/machTransition.js';
import { getVerticalSpeed, scenerySpeed } from './flight/flightMetrics.js';
import { createFlightAudio } from './audio/audio.js';

import { createGroundDetail } from './scenery/groundDetail.js';
import { createGroundTextureDetail } from './scenery/groundTextureDetail.js';
import {
    createDestinationBeacon,
    clearDestination
} from './map/destination.js';

import { updateMirage } from './aircraft/mirage.js';
import { orderJetPlumes } from './aircraft/jetAfterburner.js';
import { createJetControls } from './flight/jetControls.js';
import { setGeography } from './scenery/geography.js';
import { createTerrain } from './scenery/terrain.js';
import { tehranLandmarks } from './scenery/tehranLandmarks.js';
import { focalPixels, detailScale } from './scenery/projectedDetail.js';
import { updateRegionDetail } from './scenery/regionDetail.js';
import { createWorldMap } from './map/worldMap.js';
import {
    createExperience,
    describeTouchdown,
    showLandingFeedback
} from './ui/experience.js';

import { createSimulationClock } from './flight/simulationClock.js';
import { bindDeviceRecovery, prefersWebGPU } from './rendering/backend.js';
import { createFlightRecovery, isIosDevice } from './flight/recovery.js';
import {
    createFlightAutomation,
    registerFlightTools
} from './automation/automation.js';

import * as THREE from 'three';

import {
    updateAirplaneCockpitVisibility,
    updateAirplaneControlSurfaces
} from './aircraft/airplane.js';
import { createOcean, webglOcean } from './effects/ocean.js';
import { primeWater } from './effects/waterEffects.js';
import { aircraftReflection } from './effects/aircraftReflection.js';
import { addWeatherClouds } from './effects/clouds.js';
import { createWeatherEffects } from './effects/weatherEffects.js';
import { bindWeather } from './ui/weatherControls.js';
import { createCameraModeToggle, updateCamera } from './rendering/camera.js';
import { createCockpitOverlay } from './ui/cockpitOverlay.js';
import { createHud } from './ui/hud.js';
import { createKeyboardState } from './flight/input.js';
import { createMachineGun } from './effects/machineGun.js';
import { createBlueSmoke } from './effects/blueSmoke.js';
import { createPhantomMission } from './range/phantomMission.js';
import { createBombing } from './effects/bombing.js';
import { BOMB_CONFIG } from './flight/bombs.js';
import { createMiniMap } from './map/minimap.js';
import {
    createPlanePhysics,
    createPlaneState,
    resetPlaneState,
    syncPlaneMesh,
    updatePlanePhysics
} from './flight/physics.js';
import { showRuntimeFallback } from './rendering/runtimeFallback.js';
import { createScene } from './rendering/scene.js';
import {
    applyVisualScenario,
    getVisualScenario,
    useSeededRandom
} from './automation/visualScenarios.js';
import { createWarningBanner } from './ui/warnings.js';

let clearLoading = () => {};

/**
 * @param {unknown} error
 */
export function reportRuntimeError(error) {
    stopMenuMusic();
    clearLoading();
    console.error(error);
    showRuntimeFallback('The 3D scene could not be started.');
}

window.addEventListener('error', (event) => {
    reportRuntimeError(event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
    reportRuntimeError(event.reason);
});

/** @param {import('./missions/catalog.js').Mission} mission
 * @param {ReturnType<typeof import('./ui/sceneryLoading.js').createSceneryLoading> | null} sceneryLoading
 * @param {{compact:boolean,finish:()=>void}} startup
 * @param {typeof import('./automation/draftFlight.js')|null} [draft] */
export async function startApp(mission, sceneryLoading, startup, draft) {
    const { compact } = startup;
    let loadingFinished = false;
    /** @type {(()=>void)|undefined} */
    let releaseWarmup;
    const finishLoading = () => {
        if (loadingFinished) return;
        loadingFinished = true;
        startup.finish();
        releaseWarmup?.();
        releaseWarmup = undefined;
        sceneryLoading?.dispose();
        finishLaunchSound();
        clearLoading = () => {};
    };
    clearLoading = finishLoading;
    const container = document.getElementById('canvas-container');
    if (!(container instanceof HTMLElement)) {
        throw new Error('Missing #canvas-container element');
    }
    const crashOverlay = document.getElementById('crash-overlay');
    if (!(crashOverlay instanceof HTMLElement)) {
        throw new Error('Missing #crash-overlay element');
    }
    const crashOverlayElement = crashOverlay;

    const local = mission.region;
    const spec =
        new URLSearchParams(location.search).get('coverage') === 'shared'
            ? sharedCoverage(local, regions)
            : local;
    const recoveryId =
        spec === local
            ? mission.id
            : mission.id + '@' + spec.id + '-' + spec.version;
    // A connected flight uses the host chart for terrain, but retains the
    // selected flight's aircraft, toolbar and formation controls.
    const roster = flightRoster(mission);
    const capabilities = aircraftCapabilities(roster.primary);
    const formation = roster.formation
        ? aircraftCapabilities(roster.formation)
        : null;
    const transport = roster.transport
        ? aircraftCapabilities(roster.transport)
        : null;
    const flightAudio = createFlightAudio(
        roster.companions.map((id) => aircraftCapabilities(id).engine),
        mission.music
    );
    document.body.classList.toggle(
        'bomb-aircraft',
        capabilities.weapon === 'bomb'
    );
    if (capabilities.weapon === 'bomb') {
        const fire = document.querySelector('.touch-fire');
        if (fire instanceof HTMLButtonElement) {
            fire.textContent = 'Drop bomb';
            fire.disabled = false;
            fire.setAttribute(
                'aria-label',
                `Drop one bomb (minimum height ${BOMB_CONFIG.minimumReleaseHeight} metres)`
            );
        }
    }
    if (capabilities.weapon === 'none')
        document.querySelector('.touch-fire')?.setAttribute('hidden', '');
    if (capabilities.weapon === 'smoke') {
        const smokeButton = document.querySelector('.touch-fire');
        if (smokeButton instanceof HTMLButtonElement) {
            smokeButton.textContent = 'Smoke';
            smokeButton.setAttribute('aria-label', 'Toggle blue smoke');
            smokeButton.setAttribute('aria-pressed', 'false');
            smokeButton.classList.add('touch-smoke');
        }
    }
    document.title = `${mission.title} · Open Skies`;
    const interception = mission.scenario === 'provence';
    updateFlightGuide(roster.primary, roster, interception);
    const mapCaption = document.querySelector('#world-map p');
    if (mapCaption)
        mapCaption.textContent = `${mission.title} · north up · live position`;
    let closed = false;
    let disposeFlight = () => {};
    let clearRecovery = () => {};
    const menu = document.createElement('button');
    menu.id = 'missions-button';
    menu.textContent = 'Change flight';
    menu.onclick = () => {
        clearRecovery();
        closed = true;
        disposeFlight();
        window.dispatchEvent(new Event('flight-input-clear'));
        location.assign(import.meta.env.BASE_URL);
    };
    document.querySelector('.flight-toolbar')?.append(menu);
    if (!menu.isConnected) document.body.append(menu);
    const visualScenario = getVisualScenario();
    if (visualScenario) {
        document.documentElement.classList.add('visual-test-mode');
    }

    const streamCity =
        !!spec.delivery?.terrain ||
        (spec.streamed &&
            !(
                import.meta.env.DEV &&
                new URLSearchParams(location.search).get('stream') === 'off'
            ));
    const dataLink = document.querySelector('#world-map a[download]');
    const overture = streamCity && spec.provider === 'overture';
    if (dataLink) {
        const packed =
            import.meta.env.PROD || spec.delivery?.terrain || overture;
        const archive = import.meta.env.PROD ? 'map.gz.bin' : 'map.gz';
        const source = `${import.meta.env.BASE_URL}data/${spec.id}/${spec.sources.map}`;
        dataLink.setAttribute(
            'href',
            packed ? packPath(spec) + archive : source
        );
        dataLink.setAttribute(
            'download',
            packed ? spec.id + '-map.json.gz' : ''
        );
    }
    if (dataLink && overture) {
        dataLink.textContent = '© OpenStreetMap · Overture · ODbL data';
        const sources = document.createElement('a');
        sources.href =
            import.meta.env.BASE_URL +
            'data/' +
            spec.id +
            '/' +
            spec.sources.credits;
        sources.textContent = 'Microsoft · ESA WorldCover · Credits';
        sources.target = '_blank';
        sources.rel = 'noopener';
        dataLink.after(sources);
    }
    const touch = compact || matchMedia('(pointer: coarse)').matches;
    const budget = sceneryBudget(touch);
    // A connected mouse can become the primary pointer on a touch device.
    const mobile = touch || navigator.maxTouchPoints > 0 || isIosDevice();
    const [{ world, life, rural, delivery }, horizon] = await Promise.all([
        loadRegion(spec, streamCity, compact, prefersWebGPU(), budget),
        spec.icao === 'OIII' ? import('./scenery/tehranHorizon.js') : null
    ]);
    if (closed) {
        world.data.buildingStream?.dispose();
        delivery?.dispose();
        world.elevationStream?.dispose();
        rural?.close();
        return;
    }
    if (sceneryLoading)
        await sceneryLoading.paint('Preparing terrain and aircraft…');
    if (spec !== local) selectDeparture(world, local);
    setGeography(world);
    const { scene, camera, renderer, controls } = await createScene({
        container,
        mobileDisplay: mobile,
        region: spec.id,
        groundHeight: world.height
    });
    if (spec.far) {
        camera.far = spec.far;
        camera.updateProjectionMatrix();
    }

    const { airplane, propeller } = createLaunchAircraft(roster.primary);
    if (import.meta.env.DEV) {
        const fov = Number(
            new URLSearchParams(location.search).get('chaseFov')
        );
        if (fov === 65 || fov === 75) airplane.userData.chaseFov = fov;
    }
    const planeState = createPlaneState(roster.primary);
    planeState.mission = mission.id;
    const settings = new URLSearchParams(location.search);
    const draftProvence =
        import.meta.env.DEV &&
        !!draft &&
        !interception &&
        settings.get('provence') === '1';
    const provence =
        interception || draftProvence
            ? await (
                  await import('./intercept/provence.js')
              ).createProvence(
                  world,
                  scene,
                  camera,
                  renderer.domElement,
                  airplane,
                  planeState,
                  settings,
                  draftProvence
              )
            : null;
    provence?.reset();
    const flightRecovery = createFlightRecovery(
        planeState,
        world,
        recoveryId,
        scene.userData
    );
    clearRecovery = flightRecovery.clear;
    if (!provence?.intercept)
        await flightRecovery.restore(world.elevationStream);
    bindDeviceRecovery(scene, planeState, world, recoveryId);
    if (world.elevationStream)
        await world.elevationStream.prepare([planeState.position]);
    await prepareGroundSurface(
        world.data.city?.surface,
        scene.userData.gpu,
        planeState.position
    );
    syncPlaneMesh({ airplane, propeller, planeState });
    scene.add(airplane);
    const flame = airplane.userData.jetParts?.flame;
    if (flame) {
        scene.onBeforeRender = (_renderer, _scene, view) =>
            orderJetPlumes(flame, view);
    }

    const restoreRandom = visualScenario ? useSeededRandom(12345) : null;
    const roadStructures = createRoadStructures(world);
    if (sceneryLoading) await sceneryLoading.paint();
    const useModels =
        !scene.userData.legacy && settings.get('models') !== 'original';
    rural?.update(
        planeState.position,
        renderer,
        planeState.position.y -
            world.height(planeState.position.x, planeState.position.z)
    );
    const airbase = createTerrain(
        world,
        life?.trees,
        compact,
        compact && useModels,
        rural,
        scene.userData.gpu,
        budget,
        useModels ? spec.mapped : undefined,
        scene.userData.shadows
    );
    if (sceneryLoading) await sceneryLoading.paint();
    roadStructures.attachTerrain(
        /** @type {THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>} */ (
            airbase.children[0]
        )
    );
    scene.add(roadStructures.group);
    const groundTexture = createGroundTextureDetail(
        world,
        /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>} */ (
            airbase.children[0]
        ).material,
        airbase.children[0].userData.groundRelief,
        renderer,
        camera,
        scene
    );
    if (horizon) scene.add(horizon.createTehranHorizon(world));
    scene.add(airbase);
    const atlasDisplay = transport ? createAtlasDisplay(world) : null;
    if (atlasDisplay) scene.add(atlasDisplay.root, atlasDisplay.jumpers.group);
    // The bare geography draft stays available for matched comparisons.
    const parkedAircraft =
        provence?.parking ??
        (import.meta.env.DEV && draft
            ? {
                  group: new THREE.Group(),
                  spots: [],
                  batches: [],
                  update() {}
              }
            : createParkedAircraft(world));
    scene.add(parkedAircraft.group);
    airbase.userData.summary.parkedAircraft = parkedAircraft.spots.length;
    const serviceVehicles = createServiceVehicles(world, parkedAircraft.spots);
    scene.add(serviceVehicles.group);
    airbase.userData.summary.serviceVehicles = serviceVehicles.spots.length;
    const roadTraffic = createRoadTraffic(world);
    if (
        import.meta.env.DEV &&
        spec.id === 'gulf' &&
        settings.get('gulfRoads') === '0'
    )
        roadTraffic.setLimit(0);
    scene.add(roadTraffic.mesh);
    const density = import.meta.env.DEV ? settings.get('ships') : null;
    const fleetSize =
        density === '0'
            ? 0
            : density === '48'
              ? 48
              : density === '144'
                ? 144
                : 96;
    const seaLevel = -(world.elevationStream?.grid.datum ?? 0);
    const fleetLoad =
        spec.id === 'gulf' && world.elevationStream && fleetSize
            ? import('./scenery/shipTraffic.js')
                  .then(({ createShipTraffic }) =>
                      createShipTraffic(fleetSize, seaLevel)
                  )
                  .catch((error) => {
                      console.warn('Civilian shipping unavailable', error);
                      return null;
                  })
            : null;
    const trains = createParisTrains(world, life.routes ?? {}, life.services);
    if (trains) scene.add(trains.mesh);
    // A longer near plane preserves facade depth precision in the chase view.
    const originalNear = camera.near;
    function flightClip(/** @type {string} */ mode) {
        if (!spec.near) return;
        // Reserve precision for Tehran's road decks at altitude. Keep the
        // short clip plane for the cockpit, weapon view and close inspection.
        const external =
            mode === 'chase' ||
            (mode === 'orbit' &&
                !photoMode.active &&
                controls.getDistance() >= 20);
        const near = external ? spec.near : originalNear;
        if (camera.near === near) return;
        camera.near = near;
        camera.updateProjectionMatrix();
    }
    const groundDetail = createGroundDetail(world);
    // Warm up the active runway or restored position during aircraft loading.
    world.data.buildingStream?.update(
        planeState.position,
        1300,
        scene.userData.quality !== 'low'
    );
    const heat =
        scene.userData.gpu && flame && settings.get('effects') !== 'off'
            ? (await import('./effects/engineHeat.js')).engineHeat(
                  scene,
                  renderer,
                  camera,
                  flame,
                  planeState,
                  groundDetail.waterEffects.uniforms.waterTime
              )
            : null;
    scene.userData.updateHeat = heat?.update;
    const reflection = scene.userData.gpu
        ? aircraftReflection(scene, renderer, camera, airplane, world)
        : null;
    if (reflection) {
        Object.assign(groundDetail.waterEffects.uniforms, {
            reflection: reflection.uniforms
        });
        scene.userData.updateReflection = reflection.update;
        if (!world.quays)
            releaseWarmup = primeWater(scene, groundDetail.waterEffects);
    }
    const ocean =
        world.elevationStream &&
        createOcean(
            world.elevationStream,
            budget,
            groundDetail.waterEffects.uniforms.waterTime
        );
    if (ocean) {
        const surface =
            /** @type {THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>} */ (
                airbase.children[0]
            ).material;
        const sun = scene.userData.solar;
        // The ocean computes the solar path from the same disc as the sky.
        // Leave the sprite out of the shore pass to avoid a second sun.
        sun.sprite.userData.skipShore = true;
        const relief = airbase.getObjectByName('Distant terrain');
        if (relief instanceof THREE.Mesh) {
            if (reflection) relief.material.userData.oceanSky = sun.sky.horizon;
            else webglOcean(relief.material, sun);
        }
        if (!reflection) webglOcean(surface, sun, ocean);
        else
            surface.userData.ocean = {
                ...ocean,
                reflection: reflection?.uniforms,
                sun
            };
    }
    if (world.quays) {
        const river = airbase.getObjectByName('Seine');
        if (river instanceof THREE.Mesh)
            groundDetail.waterEffects.attach(river.material);
    }
    scene.add(groundDetail.group);
    if (sceneryLoading) await sceneryLoading.paint();

    const goldenCrown = formation
        ? createGoldenCrownDisplay(
              world,
              roster.formation === 'alpha-jet',
              mobile
          )
        : null;
    if (goldenCrown) scene.add(goldenCrown.root);
    const developmentReview =
        import.meta.env.DEV &&
        new URLSearchParams(location.search).get('goldenCrown') === 'review';
    const goldenReview =
        roster.formation === 'golden-crown' && goldenCrown && developmentReview
            ? (
                  await import('./display/goldenCrownReview.js')
              ).createGoldenCrownReview({
                  display: goldenCrown,
                  camera,
                  controls,
                  world
              })
            : null;

    if (!useModels && provence) await provence.load(true, false);
    if (!scene.userData.legacy) {
        const { loadLaunchModel, lightHangar, aircraftLibrary } =
            await import('./aircraft/fleet.js');
        /** @type {[string,import('three').Object3D[]][]} */
        const streamedAircraft = [];
        if (atlasDisplay && transport)
            streamedAircraft.push([transport.model, [atlasDisplay.root]]);
        if (goldenCrown && formation)
            streamedAircraft.push([
                formation.model,
                goldenCrown.jets.map(({ jet }) => jet)
            ]);
        const smallTextures = compact || scene.userData.tier === 'standard';
        const library = aircraftLibrary(smallTextures);
        await Promise.all([
            useModels &&
                Promise.all([
                    import('./scenery/sceneAssets.js'),
                    provence
                        ? provence.load(smallTextures || mobile)
                        : loadLaunchModel(
                              scene,
                              roster.primary,
                              airplane,
                              library
                          )
                ]).then(([{ loadScenery }]) =>
                    loadScenery(
                        scene,
                        camera,
                        renderer.domElement,
                        roster.range === 'southern',
                        streamedAircraft,
                        spec,
                        budget,
                        {
                            library,
                            parking: parkedAircraft.batches
                        }
                    )
                ),
            settings.get('lighting') !== 'original' && lightHangar(scene, true)
        ]);
    }
    // Overlap the two hull downloads with aircraft preparation. Attach the
    // fleet before the warmup draw so the first pass includes its shaders.
    const shipping = await fleetLoad;
    if (shipping) scene.add(shipping.group);
    const combat = provence?.combat;
    const clouds = await addWeatherClouds(scene, renderer, camera, mobile);
    const weatherEffects = createWeatherEffects(scene, airplane, mission);
    scene.userData.runwayLights = groundDetail.runwayLights;
    scene.add(groundDetail.runwayLights.group);
    scene.userData.setTimeOfDay(scene.userData.timeOfDay);
    const environment = bindWeather(scene, settings);
    /** @param {number} delta @param {boolean} cockpit */
    function updateWeather(delta, cockpit) {
        const weather = environment.update(delta);
        ocean?.update(camera.position, weather, scene.userData.tier);
        shipping?.update(
            camera.position,
            focalPixels(camera, renderer.domElement),
            scene.userData.tier === 'standard',
            weather.night
        );
        clouds.update(delta, camera, weather);
        weatherEffects.update(delta, camera, weather, planeState, cockpit);
    }
    if (restoreRandom) {
        restoreRandom();
    }
    world.data.buildingStream?.update(
        planeState.position,
        1300,
        scene.userData.quality !== 'low'
    );
    if (streamCity && !planeState.isAirborne && !visualScenario) {
        // The first timer delta can be zero. Settle the departure pavement
        // and paint under the loading screen, without advancing flight time.
        for (let i = 0; i < 6; i++)
            groundDetail.update(
                planeState.position,
                scene.userData.quality,
                0.5
            );
    }
    const impacts = createImpacts(scene);
    const crashView = createCrashView(
        scene,
        world,
        camera,
        controls,
        crashOverlayElement,
        () => goldenPlayable
    );
    const machineGun =
        capabilities.weapon === 'gun' ? createMachineGun(scene) : null;
    const blueSmoke =
        capabilities.weapon === 'smoke'
            ? createBlueSmoke(scene, airplane.pivot)
            : null;
    const bombing =
        capabilities.weapon === 'bomb'
            ? createBombing(
                  scene,
                  airplane,
                  world,
                  (kind, offset) => {
                      const distance = offset.length();
                      flightAudio.bombImpact(
                          kind,
                          distance,
                          offset.dot(audioRight) / Math.max(distance, 1)
                      );
                  },
                  impacts
              )
            : null;
    const machTransition = createMachTransition();
    let machBoomPending = false;
    const machEffect = capabilities.jet ? createMachEffect(airplane) : null;
    reflection?.prepare();
    if (sceneryLoading) await sceneryLoading.paint('Preparing your flight…');

    const keyboard = createKeyboardState(roster.primary);
    const planePhysics = createPlanePhysics();
    const interior = createInterior(scene, camera, renderer.domElement);
    // Still-image scenarios await preparation explicitly before their first draw.
    const cameraMode = createCameraModeToggle(
        'chase',
        () => !!visualScenario || interior.ready(controlledState())
    );
    const cameraShortcut = createCameraShortcut(cameraMode);
    // Temporary camera label for instruments. Retain the selected flight view.
    const missileView = { ...cameraMode, getMode: () => 'MICA' };
    const hud = createHud();
    const cockpitOverlay = createCockpitOverlay();
    const destinationBeacon = createDestinationBeacon(scene);
    const miniMap = createMiniMap();
    const worldMap = createWorldMap(planeState);
    const warningBanner = createWarningBanner();
    const simulationClock = createSimulationClock();
    document.addEventListener('visibilitychange', () =>
        simulationClock.reset()
    );
    const timer = new THREE.Timer();
    const previousFollow = new THREE.Vector3();
    const streamVelocity = new THREE.Vector3();
    const roadForward = new THREE.Vector3();
    let wasFollowing = false;
    timer.connect(document);
    disposeFlight = () => {
        waiting.remove();
        world.data.buildingStream?.dispose();
        delivery?.dispose();
        world.elevationStream?.dispose();
        environment.dispose();
        clouds.dispose();
        weatherEffects.dispose();
        cameraMode.dispose?.();
        interior.dispose();
        provence?.dispose();
        scene.userData.releaseDetails?.();
        crashView.dispose();
        impacts.dispose();
        goldenPlayable?.dispose();
        atlasDisplay?.jumpers.dispose();
        goldenReview?.dispose();
        photoMode.dispose();
        cameraShortcut.dispose();
        flightAudio.dispose();
        machEffect?.dispose();
        trains?.dispose();
        roadTraffic.dispose();
        shipping?.dispose();
        roadStructures.dispose();
        airbase.userData.disposeDistricts?.();
        scene.userData.shadows?.contacts.map.dispose();
        airbase.userData.disposeDetail?.();
        heat?.dispose();
        reflection?.dispose();
        ocean?.dispose();
        groundDetail.dispose();
        groundTexture.dispose();
        destinationBeacon.dispose();
        machineGun?.dispose();
        blueSmoke?.dispose();
        range?.dispose();
        bombing?.dispose();
        controls.dispose();
        timer.dispose();
        const geometries = new Set();
        const materials = new Set();
        const textures = new Set();
        scene.traverse((object) => {
            if (
                !(
                    object instanceof THREE.Mesh ||
                    object instanceof THREE.Sprite ||
                    object instanceof THREE.Points
                )
            )
                return;
            if (object instanceof THREE.Mesh || object instanceof THREE.Points)
                geometries.add(object.geometry);
            for (const material of Array.isArray(object.material)
                ? object.material
                : [object.material]) {
                materials.add(material);
                for (const value of Object.values(material))
                    if (value instanceof THREE.Texture) textures.add(value);
            }
        });
        if (scene.background instanceof THREE.Texture)
            textures.add(scene.background);
        for (const texture of textures) texture.dispose();
        for (const material of materials) material.dispose();
        for (const geometry of geometries) geometry.dispose();
        scene.userData.detach?.();
        scene.environment?.dispose();
        renderer.dispose();
        renderer.forceContextLoss?.();
    };
    let motion = impactMotion(planeState);
    let displayMotion = motion;
    let crashDescription = '';
    let crashSoundPending = false;

    const resetFlight = () => {
        goldenPlayable?.exit();
        atlasDisplay?.pilot.reset();
        atlasDisplay?.jumpers.reset();
        flightRecovery.clear();
        clearDestination();
        worldMap.resetView();
        trains?.reset();
        roadTraffic.reset();
        shipping?.reset();
        groundDetail.waterEffects.reset();
        groundTexture.reset();
        machTransition.reset();
        machBoomPending = false;
        machEffect?.reset();
        flightAudio.reset();
        window.dispatchEvent(new Event('flight-input-clear'));
        resetPlaneState(planeState);
        provence?.reset();
        motion = impactMotion(planeState);
        crashDescription = '';
        crashSoundPending = false;
        crashView.clear();
        impacts.clear();
        machineGun?.clear();
        blueSmoke?.reset();
        bombing?.reset(planeState);
        range?.reset();
        simulationClock.reset();
    };
    const experience = createExperience({
        planeState,
        cameraMode,
        airfield: mission.airfield,
        missionGuide: mission.guide,
        onRestart: resetFlight,
        onTakeControl: () => {
            if (automation?.active) automation.release();
        }
    });

    const photoMode = createPhotoMode({
        camera,
        controls,
        airplane,
        canvas: renderer.domElement,
        getAirplane: controlledRig,
        onPause: (active) => experience.setPhotoPaused(active)
    });
    flightAudio.mount();

    const jetControls = createJetControls(planeState, () => {
        if (automation?.active) automation.release();
    });
    const goldenPlayable =
        goldenCrown && !goldenReview
            ? createGoldenCrownPlayable({
                  display: goldenCrown,
                  roster,
                  atlas: atlasDisplay,
                  planeState,
                  world,
                  camera,
                  keyboard,
                  paused: () =>
                      experience.paused || document.hidden || holdStart > 0,
                  onEnter: () => {
                      if (automation?.active) automation.release();
                      cameraMode.setMode('chase');
                  }
              })
            : null;
    // The primary owns recovery and automation throughout a flight. A display
    // leader's model lives under a local transform, so camera and instruments
    // use its world-space proxy. A crash needs the actual rig instead.
    function controlledRig() {
        return goldenPlayable?.active ? goldenPlayable.proxy : airplane;
    }
    function controlledState() {
        return goldenPlayable?.active ? goldenPlayable.flight : planeState;
    }
    function controlledModel() {
        if (!goldenPlayable?.active) return airplane;
        return (
            (goldenPlayable.leading
                ? goldenCrown?.jets[0].jet
                : atlasDisplay?.root) ?? airplane
        );
    }
    const range =
        roster.range === 'southern' &&
        bombing &&
        !visualScenario &&
        !goldenReview
            ? createPhantomMission({
                  scene,
                  airplane,
                  world,
                  camera,
                  canvas: renderer.domElement,
                  scenery: [
                      airbase,
                      roadStructures.group,
                      parkedAircraft.group,
                      serviceVehicles.group
                  ],
                  traffic: roadTraffic.visibleCars,
                  state: planeState,
                  cameraMode,
                  keyboard,
                  bombing,
                  impacts,
                  launchSound: flightAudio.maverickLaunch,
                  sound: (kind, offset) =>
                      flightAudio.bombImpact(
                          kind,
                          offset.length(),
                          offset.dot(audioRight) / Math.max(1, offset.length()),
                          'agm65'
                      ),
                  paused: () => experience.paused,
                  automated:
                      new URLSearchParams(location.search).get('automation') ===
                      '1'
              })
            : null;
    if (range) bombing?.setMission(range.mission);
    const safety = world.data.city?.safety;
    // Rendering may be following a missile or showing the map. Physics still
    // needs every independent flight path, including the unattended aircraft.
    function contactActors() {
        const { x, z } = planeState.position;
        const speed = scenerySpeed(planeState);
        /** @type {import('./scenery/collisionPages.js').Actor[]} */
        const actors = [
            {
                x,
                z,
                id: 'pilot',
                vx: speed * Math.cos(planeState.yawAngle),
                vz: -speed * Math.sin(planeState.yawAngle)
            }
        ];
        if (atlasDisplay) {
            actors.push({
                ...atlasDisplay.pilot.flight.position,
                id: 'transport'
            });
            atlasDisplay.jumpers.falling.forEach((p, i) =>
                actors.push({ x: p.x, z: p.z, id: 'jumper' + i })
            );
        }
        // Only the controlled lead checks obstacles. Scripted wingmen follow
        // fixed paths above the terrain and never perform collision queries.
        if (goldenCrown) {
            const p = goldenCrown.root.localToWorld(
                goldenCrown.pilot.states[0].position.clone()
            );
            actors.push({ x: p.x, z: p.z, id: 'formation' });
        }
        bombing?.sim.active.forEach(({ position: p, velocity: v }, i) =>
            actors.push({ x: p.x, z: p.z, vx: v.x, vz: v.z, id: 'bomb' + i })
        );
        range?.missiles.appendContacts(actors);
        // Outside the chart geography uses the permanent overview skirt.
        // Never block the simulation on a page that cannot exist, e.g.
        // when a released store leaves the chart before it expires.
        return world.elevationStream
            ? actors.filter(
                  ({ x, z }) =>
                      x >= world.minX &&
                      x <= world.maxX &&
                      z >= world.minZ &&
                      z <= world.maxZ
              )
            : actors;
    }
    const contactReady = () => {
        if (!world.elevationStream)
            return !safety || safety.update(contactActors());
        const actors = contactActors();
        const ready = world.elevationStream.update(actors);
        return (!safety || safety.update(actors)) && ready;
    };
    const waiting = document.createElement('div');
    waiting.className = 'coverage-status';
    waiting.setAttribute('role', 'status');
    waiting.textContent = 'Flight paused · Loading nearby terrain…';
    let holdStart = 0;
    if (safety) await safety.prepare(contactActors());
    if (world.elevationStream)
        await world.elevationStream.prepare(
            contactActors(),
            planeState.position
        );
    const audioRight = new THREE.Vector3();
    const audioCameraOrientation = new THREE.Quaternion();
    if (goldenCrown && formation) {
        goldenCrown.jets.forEach(({ jet }, index) => {
            flightAudio.trackAircraft({
                object: jet,
                engine: formation.engine,
                audible: () => index !== 0 || !goldenPlayable?.leading
            });
        });
        flightAudio.trackAircraft({
            object: airplane,
            engine: capabilities.engine,
            audible: () =>
                !!goldenPlayable?.active &&
                planeState.isAirborne &&
                !planeState.isCrashed
        });
    }
    if (transport)
        for (const engine of atlasDisplay?.engines ?? []) {
            flightAudio.trackAircraft({
                object: engine,
                engine: transport.engine,
                power: () =>
                    atlasDisplay?.pilot.mode === 'player'
                        ? (atlasDisplay.pilot.flight.enginePower ?? 0.4)
                        : 1,
                audible: () => true
            });
        }
    if (import.meta.env.DEV && goldenCrown && goldenPlayable)
        Object.assign(window, {
            [roster.formation === 'alpha-jet'
                ? 'patrouilleTest'
                : 'goldenCrownTest']: {
                range,
                visibleCars: roadTraffic.visibleCars,
                display: goldenCrown,
                playable: goldenPlayable,
                atlas: atlasDisplay,
                planeState,
                snapshot: () => ({
                    ...goldenCrown.pilot.diagnostics,
                    f4: { ...planeState.position },
                    jets: goldenCrown.pilot.states.map((s) => ({
                        position: s.position.toArray(),
                        quaternion: s.quaternion.toArray(),
                        speed: s.velocity.length(),
                        smoke: s.smoke
                    }))
                })
            }
        });
    if (visualScenario) {
        applyVisualScenario({
            planeState,
            cameraMode,
            visualScenario
        });

        if (
            ['parking-detail', 'service-detail'].includes(
                visualScenario.name
            ) &&
            (visualScenario.name === 'service-detail'
                ? serviceVehicles
                : parkedAircraft
            ).spots.length
        ) {
            const p = (
                visualScenario.name === 'service-detail'
                    ? serviceVehicles
                    : parkedAircraft
            ).spots[0];
            planeState.position = {
                x: p.x,
                y: world.height(p.x, p.z) + 8,
                z: p.z
            };
        }

        if (visualScenario.name === 'traffic-detail') {
            // A static inspection has no flight loop to publish incoming lanes.
            const stream = world.data.city;
            if (stream)
                for (let frame = 0; frame < 180; frame++) {
                    stream.update(planeState.position, 1300, true);
                    if (stream.trafficReady() && roadTraffic.preview()) break;
                    await new Promise((resolve) =>
                        requestAnimationFrame(resolve)
                    );
                }
            const p = roadTraffic.preview();
            if (p) {
                roadTraffic.update(
                    { x: p.x, y: 0, z: p.z },
                    scene.userData.quality,
                    0
                );
                const car = roadTraffic.firstVisible();
                if (car)
                    planeState.position = { x: car.x, z: car.z, y: car.y + 8 };
            }
        }
        // Static screenshot scenes need fully built and faded-in detail tiles.
        for (let step = 0; step < 300; step++) {
            groundTexture.update(
                planeState.position,
                scene.userData.quality,
                0.1
            );
            const stats = groundTexture.stats();
            if (
                !stats.groundTextureResolution ||
                (stats.groundTextureReady && !stats.groundTexturePending)
            )
                break;
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        for (let step = 0; step < 12; step++)
            groundTexture.update(
                planeState.position,
                scene.userData.quality,
                0.1
            );
        for (let step = 0; step < 120; step++) {
            groundDetail.update(
                planeState.position,
                scene.userData.quality,
                0.1
            );
        }

        if (visualScenario.cameraPosition) {
            camera.position.set(
                planeState.position.x - 18,
                planeState.position.y + 8,
                planeState.position.z + 10
            );
        }

        updateAirplaneControlSurfaces({
            airplane,
            keyboard,
            planeState,
            delta: 1 / 60
        });
        syncPlaneMesh({ airplane, propeller, planeState });
        updateAirplaneCockpitVisibility({
            airplane,
            propeller,
            isCockpit: cameraMode.getMode() === 'cockpit'
        });
        flightClip(cameraMode.getMode());
        updateCamera({ camera, controls, airplane, cameraMode });
        updateMirage(airplane, planeState, keyboard, 0);
        if (visualScenario.showCrash) {
            const params = new URLSearchParams(location.search);
            const requested = params.get('airframe');
            const alternate =
                requested === 'atlas'
                    ? atlasDisplay?.root
                    : requested === goldenCrown?.pilot.flight.aircraft
                      ? goldenCrown?.jets[0].jet
                      : null;
            const subject = alternate || airplane;
            if (alternate) airplane.visible = false;
            const state = {
                ...planeState,
                aircraft:
                    alternate && requested ? requested : planeState.aircraft
            };
            const time = Number(params.get('impactTime') ?? 0.7);
            crashView.begin(
                subject,
                state,
                { ...impactMotion(state), speed: 105, sink: 24 },
                'Reduce descent rate and level your wings before touchdown.'
            );
            crashView.update(
                Number.isFinite(time) ? THREE.MathUtils.clamp(time, 0, 20) : 0.7
            );
        }
        if (visualScenario.name === 'mach') {
            machEffect?.trigger();
            machEffect?.advance(0.2);
            machEffect?.render(false, false);
            airplane.updateMatrixWorld(true);
            camera.position.copy(
                airplane.localToWorld(new THREE.Vector3(-15, 7, 16))
            );
            camera.lookAt(airplane.localToWorld(new THREE.Vector3(-1, 0.8, 0)));
        }
        if (visualScenario.name === 'exhaust') {
            airplane.updateMatrixWorld(true);
            camera.position.copy(
                airplane.localToWorld(new THREE.Vector3(-14, 3, 3))
            );
            camera.lookAt(
                airplane.localToWorld(new THREE.Vector3(-5, 0.85, 0))
            );
        }
        if (visualScenario.name.endsWith('-detail')) {
            camera.position
                .copy(airplane.position)
                .add(
                    ['airfield-detail', 'shelter-detail'].includes(
                        visualScenario.name
                    )
                        ? new THREE.Vector3(65, 45, 65)
                        : ['service-detail', 'traffic-detail'].includes(
                                visualScenario.name
                            )
                          ? new THREE.Vector3(10, 8, 12)
                          : visualScenario.name === 'road-detail'
                            ? new THREE.Vector3(70, 95, 70)
                            : new THREE.Vector3(30, 35, 35)
                );
            camera.lookAt(
                airplane.position.x,
                airplane.position.y - 8,
                airplane.position.z
            );
            airplane.visible = false;
        }
        const parisScenicViews = {
            'paris-cdg': [49.0097, 2.5479, 2800],
            'paris-orly': [48.728, 2.365, 1900],
            'paris-versailles': [48.8048, 2.119, 480]
        };
        const scenicView =
            parisScenicViews[
                /** @type {keyof typeof parisScenicViews} */ (
                    visualScenario.name
                )
            ];
        if (spec.icao === 'LFPB' && scenicView) {
            const [lat, lon, d] = scenicView;
            const x =
                (lon - world.data.origin[1]) *
                111320 *
                Math.cos((world.data.origin[0] * Math.PI) / 180);
            const z = (world.data.origin[0] - lat) * 111320,
                y = world.height(x, z);
            camera.position.set(x + d * 0.85, y + d * 0.8, z + d * 0.33);
            camera.lookAt(x, y, z);
            airplane.visible = false;
            for (let i = 0; i < 80; i++)
                airbase.userData.updateNeighbourhoods?.(
                    camera.position,
                    scene.userData.quality
                );
        }
        if (visualScenario.name === 'card') {
            camera.position
                .copy(airplane.position)
                .add(
                    new THREE.Vector3(
                        capabilities.jet ? 16 : 9,
                        capabilities.jet ? 10 : 9,
                        capabilities.jet ? 12 : 13
                    )
                );
            camera.lookAt(airplane.position);
        }
        if (
            spec.icao === 'OIII' &&
            ['card', 'azadi-detail', 'milad-detail', 'tehran-horizon'].includes(
                visualScenario.name
            )
        ) {
            const l = tehranLandmarks(world.data)[
                    visualScenario.name === 'milad-detail' ? 1 : 0
                ],
                y = world.height(l.x, l.z);
            if (visualScenario.name === 'card') {
                // View the broad arch from the west, with Milad and Damavand beyond.
                camera.position.set(l.x - 140, y + 85, l.z + 70);
                camera.lookAt(l.x, y + 32, l.z);
                if (goldenCrown) {
                    // Stage the background flypast for the reproducible menu capture.
                    goldenCrown.paused = true;
                    goldenCrown.seek(34);
                    const leadJet = goldenCrown.jets[0].jet;
                    const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(
                        leadJet.quaternion
                    );
                    const turn = -1.45 - Math.atan2(-forward.z, forward.x);
                    // Tilt the whole formation and its trail history: far-side
                    // green jets rise, near-side red jets drop into a flag stack.
                    goldenCrown.root.quaternion
                        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn)
                        .multiply(
                            new THREE.Quaternion().setFromAxisAngle(
                                forward,
                                0.6
                            )
                        );
                    const leader = leadJet.position
                        .clone()
                        .applyQuaternion(goldenCrown.root.quaternion);
                    goldenCrown.root.position
                        .set(l.x, y + 85, l.z + 95)
                        .sub(leader);
                }
            } else if (visualScenario.name === 'azadi-detail') {
                camera.position.set(l.x + 65, y + 27, l.z + 88);
                const azadiView = new URLSearchParams(location.search).get(
                    'azadi-view'
                );
                if (azadiView === 'east')
                    camera.position.set(l.x + 100, y + 18, l.z);
                if (azadiView === 'north')
                    camera.position.set(l.x, y + 18, l.z - 100);
                if (azadiView === 'west')
                    camera.position.set(l.x - 100, y + 18, l.z);
                if (azadiView === 'south')
                    camera.position.set(l.x, y + 18, l.z + 100);
                if (azadiView === 'surfaces')
                    camera.position.set(l.x + 350, y + 300, l.z + 480);
                camera.lookAt(l.x, y + 22, l.z);
                airplane.visible = false;
            } else if (visualScenario.name === 'milad-detail') {
                camera.position.set(l.x + 430, y + 330, l.z + 420);
                camera.lookAt(l.x, y + 220, l.z);
                airplane.visible = false;
            } else {
                camera.position.copy(airplane.position);
                camera.lookAt(
                    (52.109 - world.data.origin[1]) *
                        111320 *
                        Math.cos((world.data.origin[0] * Math.PI) / 180),
                    3500,
                    (world.data.origin[0] - 35.951) * 111320
                );
                airplane.visible = false;
            }
        }
        if (visualScenario.name.startsWith('landmark-')) {
            const l = regionalLandmarks(world.data).find(
                (p) => visualScenario.name === `landmark-${p.id}`
            );
            if (l) {
                const y = world.height(l.x, l.z),
                    size =
                        l.id === 'tabiat'
                            ? 420
                            : Math.max(l.width, l.depth, l.height);
                camera.position.set(
                    l.x + size * 0.7,
                    y + size * 0.65,
                    l.z + size
                );
                camera.lookAt(l.x, y + l.height * 0.35, l.z);
                if (spec.icao === 'LFPB' && 'yaw' in l) {
                    const local = new THREE.Vector3(
                        size * 0.32,
                        size * 0.48,
                        size * 1.6
                    ).applyAxisAngle(new THREE.Vector3(0, 1, 0), Number(l.yaw));
                    camera.position.set(
                        l.x + local.x,
                        y + local.y,
                        l.z + local.z
                    );
                    camera.lookAt(l.x, y + l.height * 0.32, l.z);
                    for (let i = 0; i < 80; i++)
                        airbase.userData.updateNeighbourhoods?.(
                            camera.position,
                            scene.userData.quality
                        );
                }
                if (l.id === 'university') {
                    camera.position.set(l.x, y + 2.8, l.z + 27);
                    camera.lookAt(l.x, y + 5, l.z);
                    if (
                        new URLSearchParams(location.search).get(
                            'gate-view'
                        ) === 'street'
                    ) {
                        camera.position.set(l.x + 45, y + 25, l.z + 65);
                        camera.lookAt(l.x, y + 2, l.z);
                    }
                    if (
                        new URLSearchParams(location.search).get(
                            'gate-view'
                        ) === 'rear'
                    ) {
                        camera.position.set(l.x + 18, y + 9, l.z - 25);
                        camera.lookAt(l.x, y + 5, l.z);
                    }
                }
                airplane.visible = false;
            }
        }
        experience.update();
        if (bombing && visualScenario.name.startsWith('bombs-')) {
            const name = visualScenario.name;
            const feature =
                name === 'bombs-water'
                    ? world.data.features.find((f) => f.id === 'r8128152-0')
                    : name === 'bombs-building'
                      ? world.data.features.find(
                            (f) =>
                                f.kind === 'building' &&
                                (f.height || 0) > 20 &&
                                (f.height || 0) < 50 &&
                                f.points.length === 5 &&
                                !f.holes.length
                        )
                      : null;
            const x = feature
                ? feature.points.reduce((a, p) => a + p[0], 0) /
                  feature.points.length
                : name === 'bombs-slope'
                  ? 15000
                  : world.spawn.x;
            const z = feature
                ? feature.points.reduce((a, p) => a + p[1], 0) /
                  feature.points.length
                : name === 'bombs-slope'
                  ? -17000
                  : world.spawn.z;
            Object.assign(planeState, {
                position: { x, y: world.height(x, z) + 40, z },
                speed: 0,
                verticalSpeed: 0,
                yawAngle: 0,
                pitchAngle: 0,
                rollAngle: 0,
                isAirborne: true
            });
            delete planeState.attitude;
            if (name === 'bombs-partial') {
                bombing.step(planeState, true, 1 / 60);
                bombing.step(planeState, false, 1 / 60);
            }
            if (['bombs-reloading', 'bombs-restored'].includes(name)) {
                for (let i = bombing.sim.remaining; i > 0; i--) {
                    bombing.step(planeState, true, 1 / 60);
                    bombing.step(planeState, false, 1 / 60);
                }
                if (name === 'bombs-restored')
                    for (let i = 0; i < 1800; i++)
                        bombing.step(planeState, false, 1 / 60);
            }
            if (name === 'bombs-building')
                planeState.position.y += feature?.height || 0;
            const impact = [
                'bombs-impact',
                'bombs-smoke',
                'bombs-expired',
                'bombs-water',
                'bombs-building'
            ].includes(name);
            if (impact) {
                bombing.step(planeState, true, 1 / 60);
                for (let i = 0; i < 1200 && bombing.sim.active.length; i++)
                    bombing.step(planeState, false, 1 / 60);
                const effectTicks =
                    name === 'bombs-smoke'
                        ? 240
                        : name === 'bombs-expired'
                          ? BOMB_LIFETIME * 60 + 10
                          : 12;
                for (let i = 0; i < effectTicks; i++)
                    bombing.step(planeState, false, 1 / 60);
                airplane.visible = false;
                const surface =
                    world.height(x, z) +
                    (name === 'bombs-building' ? feature?.height || 0 : 0);
                camera.position.set(x + 45, surface + 35, z + 45);
                camera.lookAt(x - 2.4, surface + 1, z - 2);
            } else {
                syncPlaneMesh({ airplane, propeller, planeState });
                camera.position.set(x + 12, planeState.position.y - 3, z + 13);
                camera.lookAt(x - 1, planeState.position.y, z);
            }
            if (['bombs-slope', 'bombs-low', 'bombs-high'].includes(name)) {
                if (name === 'bombs-low')
                    planeState.position.y = world.height(x, z) + 5;
                if (name === 'bombs-high')
                    planeState.position.y = world.height(x, z) + 1500;
                airplane.visible = false;
                const distance = name === 'bombs-high' ? 1500 : 30;
                camera.position.set(
                    x + distance,
                    world.height(x, z) + distance,
                    z + distance
                );
                camera.lookAt(x - 2.4, world.height(x, z), z - 2);
                if (name === 'bombs-high') {
                    planeState.yawAngle = 0.6;
                    camera.position.set(
                        x - Math.cos(0.6) * distance,
                        world.height(x, z) + distance,
                        z + Math.sin(0.6) * distance
                    );
                    camera.lookAt(x, world.height(x, z), z);
                }
            }
            // These fixtures relocate after the shared preparation pass.
            for (let i = 0; i < 120; i++)
                groundDetail.update(
                    planeState.position,
                    scene.userData.quality,
                    0.1,
                    0
                );
            for (let i = 0; i < 120; i++) {
                groundTexture.update(
                    planeState.position,
                    scene.userData.quality,
                    0.1
                );
                const stats = groundTexture.stats();
                if (stats.groundTextureReady && !stats.groundTexturePending)
                    break;
                await new Promise((resolve) => requestAnimationFrame(resolve));
            }
        }
        if (
            spec.icao === 'LFPB' &&
            goldenCrown &&
            ['card', 'paris-patrouille'].includes(visualScenario.name)
        ) {
            const { frameParisShow } =
                await import('./automation/parisPhotos.js');
            frameParisShow(visualScenario.name, camera, airplane, goldenCrown);
        }
        const loadingPhoto =
            import.meta.env.DEV &&
            new URLSearchParams(location.search).get('loadingPhoto');
        if (loadingPhoto) {
            const { frameLoadingPhoto } =
                await import('../scripts/capture/loadingPhotos.js');
            frameLoadingPhoto(loadingPhoto, camera, airplane, planeState);
            updateMirage(airplane, planeState, keyboard, 1);
        }
        const viewedState = controlledState();
        hud.update({ planeState: viewedState, cameraMode });
        const viewedRig = controlledRig();
        if (cameraMode.getMode() === 'cockpit' && !crashView.model) {
            await interior.prepare(viewedState);
            interior.position(true, viewedState, viewedRig, 0);
        }
        cockpitOverlay.update({ planeState: viewedState, cameraMode });
        miniMap.update({ planeState });
        warningBanner.update({
            planeState,
            cameraMode,
            stallSpeed: planePhysics.stallSpeed,
            delta: 1 / 60
        });

        updateWeather(0, cameraMode.getMode() === 'cockpit');
        if (visualScenario.name.startsWith('landmark-'))
            for (let i = 0; i < 12; i++)
                groundDetail.update(
                    camera.position,
                    scene.userData.quality,
                    1,
                    0
                );
        groundDetail.update(
            visualScenario.name.startsWith('landmark-')
                ? camera.position
                : planeState.position,
            scene.userData.quality,
            Math.min(timer.getDelta(), 0.1),
            visualScenario || experience.paused || document.hidden
                ? 0
                : Math.min(timer.getDelta(), 0.1)
        );
        destinationBeacon.update(
            camera,
            viewedState.position,
            !photoMode.active && !crashView.model
        );
        scene.userData.followSun(viewedRig.position, camera.position);
        parkedAircraft.update(camera.position, scene.userData.quality);
        updateRegionDetail(airbase, camera.position, scene.userData.quality);
        roadStructures.update(camera.position, scene.userData.quality);
        const surfaceChanges = roadStructures.consumeSurfaceChange();
        if (surfaceChanges) groundTexture.invalidate(surfaceChanges);
        serviceVehicles.update(camera.position, scene.userData.quality);
        trains?.update(camera.position, scene.userData.quality, 0);
        roadTraffic.update(camera.position, scene.userData.quality, 0, camera);
        if (bombing) {
            for (let i = 0; i < 60; i++)
                bombing.render(planeState, cameraMode.getMode() === 'cockpit');
            bombing.projectMarker(
                camera,
                planeState,
                !loadingPhoto && !photoMode.active && !goldenPlayable?.active
            );
        }
        if (rural || spec.icao === 'LFPB' || compact || streamCity) {
            // Local roofs and ground tiles stream after the camera is placed.
            // Let this still use the same neighbourhood as the live flight.
            for (let i = 0; i < 180; i++) {
                rural?.update(
                    camera.position,
                    renderer,
                    camera.position.y -
                        world.height(camera.position.x, camera.position.z)
                );
                updateRegionDetail(
                    airbase,
                    camera.position,
                    scene.userData.quality
                );
                groundTexture.update(
                    camera.position,
                    scene.userData.quality,
                    0.1
                );
                if (world.data.city && i % 4 === 0)
                    groundDetail.update(
                        camera.position,
                        scene.userData.quality,
                        0.1
                    );
                if (i % 4 === 0)
                    await new Promise((resolve) =>
                        requestAnimationFrame(resolve)
                    );
            }
            // A still photograph shows the settled mesh at this viewpoint.
            updateRegionDetail(
                airbase,
                camera.position,
                scene.userData.quality,
                performance.now() / 1000 + (compact ? 2 : 1)
            );
        }
        goldenCrown?.prepareCamera(camera);
        rural?.update(
            camera.position,
            renderer,
            camera.position.y -
                world.height(camera.position.x, camera.position.z)
        );
        airbase.userData.updateView(
            camera,
            focalPixels(camera, renderer.domElement)
        );
        impacts.render(camera, crashView.event);
        await scene.userData.settleAircraft?.();
        interior.render(viewedState, keyboard, null);
        finishLoading();
        if (import.meta.env.DEV)
            document.documentElement.dataset.sceneryStats = JSON.stringify({
                calls: renderer.info.render.calls,
                triangles: renderer.info.render.triangles,
                ...world.data.buildingStream?.stats(),
                ...roadTraffic.stats(),
                ...shipping?.stats(),
                ...roadStructures.stats(),
                ...budget.stats(),
                ...world.elevationStream?.stats(),
                ...delivery?.stats(),
                terrainTiles: airbase.userData.terrainTiles?.stats(),
                ...rural?.stats(),
                ...groundDetail.stats(),
                ...groundTexture.stats(),
                wreckParts: crashView.count,
                ...bombing?.stats(),
                ...airbase.userData.summary
            });
        document.documentElement.dataset.visualReady = 'true';
        return;
    }

    /**
     * @param {number} delta
     * @param {import('./flight/input.js').KeyboardState} keyboard
     */
    function simulate(delta, keyboard) {
        if (combat?.finished) return combat.step(delta, false);
        shipping?.advance(delta);
        if (blueSmoke) planeState.smokeOn = Boolean(keyboard.smokeOn);
        const before = planeState.isAirborne
            ? { ...planeState, position: { ...planeState.position } }
            : null;
        const flying = !planeState.isCrashed;
        if (flying) motion = impactMotion(planeState);
        updatePlanePhysics({
            planeState,
            keyboard: range?.flightInput(keyboard) ?? keyboard,
            planePhysics,
            delta
        });
        machEffect?.advance(delta);
        if (machTransition.update(planeState, delta)) {
            machEffect?.trigger();
            machBoomPending = true;
        }
        if (before) {
            experience.afterStep(before);
            if (!planeState.isAirborne && !planeState.isCrashed)
                flightAudio.touchdown(getVerticalSpeed(before) * 60);
        }

        if (flying && planeState.isCrashed)
            crashDescription = describeTouchdown(
                before || planeState,
                planeState
            );

        updateAirplaneControlSurfaces({
            airplane,
            keyboard,
            planeState,
            delta
        });
        machineGun?.update({ planeState, keyboard, delta });
        blueSmoke?.update(planeState, delta);
        range?.step(delta, keyboard);
        combat?.step(delta, !!keyboard.space);
        updateMirage(
            airplane,
            planeState,
            keyboard,
            performance.now() / 1000,
            delta
        );
        warningBanner.update({
            planeState,
            cameraMode,
            stallSpeed: planePhysics.stallSpeed,
            delta
        });
    }

    // Tool commands and fixed physics steps request a frame; only RAF draws it.
    const fpsCounter = createFpsCounter();
    window.addEventListener('pagehide', () => fpsCounter.dispose(), {
        once: true
    });
    let lastHudUpdate = -Infinity;
    let lastRadarUpdate = -Infinity;
    let lastCameraMode = '';
    let lastRecoverySave = 0;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && !closed) flightRecovery.save();
    });
    window.addEventListener('pagehide', () => {
        if (!closed) flightRecovery.save();
    });
    let statsAt = 0,
        frames = 0;
    const render = () => {
        // RAF consumes the latest state; do not submit duplicate frames here.
    };
    const automation =
        new URLSearchParams(location.search).get('automation') === '1'
            ? createFlightAutomation({
                  planeState,
                  advance: simulate,
                  ready: contactReady,
                  render,
                  reset() {
                      resetFlight();
                      experience.reset();
                  }
              })
            : null;
    if (import.meta.env.DEV && automation)
        Object.assign(window, {
            departureTest: {
                world,
                camera,
                scene,
                shore: reflection?.uniforms.shore,
                shipping,
                roadTraffic,
                apron: parkedAircraft.batches.find(
                    (batch) => batch.type === 'airliner'
                )?.group
            }
        });
    const inspection =
        import.meta.env.DEV && draft && automation
            ? draft.inspectFlight(world, planeState, automation, () => ({
                  ...budget.stats(),
                  ...world.data.buildingStream?.stats(),
                  ...world.elevationStream?.stats(),
                  ...delivery?.stats(),
                  ...groundTexture.stats(),
                  terrainTiles: airbase.userData.terrainTiles?.stats(),
                  geometries: renderer.info.memory.geometries,
                  textures: renderer.info.memory.textures,
                  calls: renderer.info.render.calls,
                  triangles: renderer.info.render.triangles,
                  parkedAircraft: parkedAircraft.spots.length
              }))
            : null;
    if (automation) {
        Object.assign(window, { planeAutomation: automation });
        const status = document.createElement('div');
        status.className = 'automation-status';
        const statusText = document.createTextNode(
            'Agent control • connecting browser tools'
        );
        status.append(statusText);
        const release = document.createElement('button');
        release.textContent = 'Take control';
        release.onclick = () => automation.release();
        status.append(release);
        container.append(status);
        registerFlightTools(automation)
            .then((available) => {
                statusText.textContent = available
                    ? 'Agent control • browser tools ready '
                    : 'Agent control • JavaScript API ready (WebMCP unavailable) ';
            })
            .catch((error) => {
                console.warn('Flight tools unavailable:', error);
                statusText.textContent =
                    'Agent control • JavaScript API ready (tool registration failed) ';
            });
    }
    const cancelMachineBoost = () => {
        if (automation?.active) automation.pause();
    };
    window.addEventListener('blur', cancelMachineBoost);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) cancelMachineBoost();
    });
    window.addEventListener('keydown', (event) => {
        if (
            automation?.active &&
            [
                ' ',
                'w',
                's',
                'a',
                'd',
                'arrowup',
                'arrowdown',
                'arrowleft',
                'arrowright'
            ].includes(event.key.toLowerCase())
        )
            automation.release();
    });
    document
        .getElementById('touch-controls')
        ?.addEventListener('pointerdown', () => {
            if (automation?.active) automation.release();
        });
    /** @type {{position:()=>void,sample:(timestamp:number,trafficMs:number)=>void}|null} */
    let trafficBench = null;
    if (
        import.meta.env.DEV &&
        new URLSearchParams(location.search).has('trafficBenchmark')
    ) {
        const route = [...roadTraffic.paths]
            .sort((a, b) => b.length - a.length)
            .at(0);
        Object.assign(window, {
            trafficBenchmark: {
                renderer: scene.userData.gpu
                    ? 'WebGPU'
                    : renderer
                          .getContext()
                          .getParameter(renderer.getContext().RENDERER),
                run(/** @type {number} */ count, frames = 90, travel = 0) {
                    return new Promise((resolve, reject) => {
                        roadTraffic.setLimit(count);
                        roadTraffic.reset();
                        let frame = 0,
                            waiting = 0,
                            previous = 0;
                        /** @type {object[]} */
                        const samples = [];
                        trafficBench = {
                            position() {
                                const town = world.data.places.find((p) =>
                                    p.name.includes(
                                        spec.icao === 'LFSX'
                                            ? 'Luxeuil-les-Bains'
                                            : spec.icao === 'LFPB'
                                              ? 'Paris'
                                              : 'Saint-Cyr'
                                    )
                                );
                                const origin = (spec.icao === 'OIII'
                                    ? [
                                          tehranLandmarks(world.data)[1].x,
                                          tehranLandmarks(world.data)[1].z
                                      ]
                                    : town?.point) ||
                                    route?.points[
                                        Math.floor(route.points.length / 2)
                                    ] || [world.spawn.x, world.spawn.z];
                                const p = [
                                    origin[0] + frame * travel,
                                    origin[1]
                                ];
                                const angle = frame * 0.001;
                                planeState.position.x =
                                    p[0] + Math.sin(angle) * 200;
                                planeState.position.z =
                                    p[1] + Math.cos(angle) * 200;
                                planeState.position.y =
                                    world.height(p[0], p[1]) + 75;
                                camera.position.set(
                                    p[0] + Math.sin(angle) * 220,
                                    planeState.position.y + 30,
                                    p[1] + Math.cos(angle) * 220
                                );
                                camera.lookAt(
                                    p[0],
                                    world.height(p[0], p[1]),
                                    p[1]
                                );
                            },
                            sample(
                                /** @type {number} */ timestamp,
                                /** @type {number} */ trafficMs
                            ) {
                                // Hold the camera at the start until the local
                                // lane packs have populated the moving fleet.
                                if (
                                    !frame &&
                                    count &&
                                    !roadTraffic.stats().trafficActive
                                ) {
                                    if (++waiting > 240) {
                                        trafficBench = null;
                                        reject(
                                            new Error(
                                                'No traffic at the benchmark origin'
                                            )
                                        );
                                    }
                                    return;
                                }
                                if (frame >= 15)
                                    samples.push({
                                        frameMs: timestamp - previous,
                                        trafficMs,
                                        cars: roadTraffic.stats().trafficCars,
                                        ...(travel
                                            ? {
                                                  population:
                                                      roadTraffic.snapshot(),
                                                  camera: {
                                                      x: camera.position.x,
                                                      z: camera.position.z
                                                  }
                                              }
                                            : {}),
                                        calls: renderer.info.render.calls,
                                        triangles:
                                            renderer.info.render.triangles
                                    });
                                previous = timestamp;
                                frame++;
                                if (frame >= frames + 15) {
                                    trafficBench = null;
                                    resolve(samples);
                                }
                            }
                        };
                    });
                }
            }
        });
    }
    /** @param {number} timestamp */
    function animate(timestamp) {
        if (closed) return;
        if (!combat && timestamp - lastRecoverySave >= 2000) {
            flightRecovery.save();
            lastRecoverySave = timestamp;
        }
        requestAnimationFrame(animate);
        timer.update(timestamp);
        // A paused draft relocation owns the page requests until it can
        // switch to verified terrain. Never race it with the old camera.
        if (import.meta.env.DEV && inspection?.moving) return;
        const safe = contactReady();
        if (import.meta.env.DEV) inspection?.sample(safe, timestamp);
        if (safe) {
            if (holdStart) waiting.remove();
            holdStart = 0;
        } else {
            holdStart ||= timestamp;
            if (timestamp - holdStart > 350 && !waiting.isConnected)
                container?.append(waiting);
        }
        if (!experience.paused && !photoMode.active && !automation?.active)
            scene.userData.measure(
                timer.getDelta() * 1000,
                planeState.isAirborne
            );
        if (
            safe &&
            automation?.active &&
            !document.hidden &&
            !goldenReview?.active &&
            !goldenPlayable?.active
        )
            automation.update(timer.getDelta());
        if (
            safe &&
            !trafficBench &&
            !automation?.active &&
            !experience.paused &&
            !goldenReview?.active
        ) {
            simulationClock.update(timer.getDelta(), (delta) => {
                if (goldenPlayable?.active) {
                    if (!planeState.isCrashed)
                        motion = impactMotion(planeState);
                    goldenPlayable.advancePrimary(delta);
                } else simulate(delta, keyboard);
            });
            document.querySelector('.automation-status')?.remove();
        }
        if (!photoMode.active)
            updateMirage(airplane, planeState, keyboard, timestamp / 1000, 0);
        syncPlaneMesh({ airplane, propeller, planeState });
        range?.suspend(!!goldenPlayable?.active);
        range?.available();
        const hidden =
            experience.paused || photoMode.active || document.hidden || !safe;
        const followingMica = combat?.prepareView(hidden);
        const mode = photoMode.active ? 'orbit' : cameraMode.getMode();
        const cockpit = mode === 'cockpit' && !followingMica;
        bombing?.render(
            planeState,
            !goldenPlayable?.active && mode === 'cockpit'
        );
        machEffect?.render(cockpit, planeState.isCrashed);
        flightClip(followingMica ? 'follow' : mode);
        const instruments = followingMica ? missileView : cameraMode;
        const modeChanged = instruments.getMode() !== lastCameraMode;
        lastCameraMode = instruments.getMode();
        if (modeChanged && goldenPlayable?.active && !photoMode.active) {
            const feedback = document.getElementById('flight-feedback');
            if (feedback)
                showLandingFeedback(
                    feedback,
                    'Camera: ' + mode[0].toUpperCase() + mode.slice(1)
                );
        }
        updateAirplaneCockpitVisibility({
            airplane,
            propeller,
            isCockpit: !goldenPlayable?.active && cockpit
        });
        if (goldenPlayable?.active && !goldenPlayable.flight.isCrashed)
            displayMotion = impactMotion(goldenPlayable.flight);
        if (
            safe &&
            atlasDisplay &&
            !experience.paused &&
            !photoMode.active &&
            !document.hidden
        ) {
            const pilot = atlasDisplay.pilot;
            const crashed = pilot.flight.isCrashed;
            atlasDisplay.update(timer.getDelta(), keyboard);
            if (pilot.flight.isCrashed && !crashed) {
                goldenPlayable?.atlasCrash();
            } else if (crashed && !pilot.flight.isCrashed)
                goldenPlayable?.atlasRespawn();
        }
        if (atlasDisplay)
            atlasDisplay.root.visible = !(
                atlasDisplay.pilot.mode === 'player' && mode === 'cockpit'
            );
        goldenPlayable?.consumeCommands(safe);
        goldenCrown?.update(
            timer.getDelta(),
            safe &&
                !document.hidden &&
                (goldenReview?.active || !experience.paused),
            scene.userData.quality,
            goldenPlayable?.leading ? keyboard : undefined
        );
        goldenPlayable?.refresh();
        if (goldenCrown)
            goldenCrown.jets[0].jet.visible = !(
                goldenPlayable?.leading && mode === 'cockpit'
            );
        const viewedState = controlledState();
        const viewedRig = controlledRig();
        const viewedModel = controlledModel();
        if (
            crashView.model &&
            (!viewedState.isCrashed || crashView.model !== viewedModel)
        )
            crashView.clear();
        if (viewedState.isCrashed && !crashView.model) {
            crashView.begin(
                viewedModel,
                viewedState,
                goldenPlayable?.active ? displayMotion : motion,
                crashDescription || describeTouchdown(viewedState, viewedState)
            );
            crashSoundPending = true;
        }
        if (crashView.model)
            crashView.update(
                experience.paused || document.hidden
                    ? 0
                    : Math.min(0.25, timer.getDelta())
            );
        else if (goldenReview?.active) goldenReview.update();
        else if (photoMode.active) photoMode.update();
        else
            updateCamera({
                camera,
                controls,
                airplane: viewedRig,
                cameraMode,
                delta: timer.getDelta()
            });
        interior.position(
            cockpit &&
                !photoMode.active &&
                !range?.following &&
                !crashView.model &&
                !goldenReview?.active,
            viewedState,
            viewedRig,
            timer.getDelta()
        );
        if (range) controls.enabled = mode !== 'maverick' && !range.following;
        if (combat) controls.enabled = !followingMica;
        if (trafficBench) trafficBench.position();
        provence?.update(document.hidden ? 0 : Math.min(timer.getDelta(), 0.1));
        combat?.render(cockpit, hidden, flightAudio);
        const specialView =
            followingMica ||
            range?.render(
                experience.paused ? 0 : timer.getDelta(),
                photoMode.active
            );
        bombing?.projectMarker(
            camera,
            planeState,
            !photoMode.active &&
                !goldenPlayable?.active &&
                !crashView.model &&
                !specialView &&
                !range?.guided
        );
        camera.getWorldQuaternion(audioCameraOrientation);
        audioRight.set(1, 0, 0).applyQuaternion(audioCameraOrientation);
        flightAudio.update(
            viewedState,
            keyboard,
            experience.paused || !!goldenReview?.active || !document.hasFocus(),
            cockpit && !crashView.model,
            {
                radio: range?.speaking || combat?.speaking,
                seeker: combat?.seeker,
                crash: crashSoundPending,
                wreck: crashView.sound,
                listener: camera.position,
                right: audioRight,
                formation: goldenPlayable?.leading
                    ? goldenCrown?.pilot.diagnostics
                    : undefined,
                remaining:
                    transport && viewedState.aircraft === roster.transport
                        ? atlasDisplay?.jumpers.remaining
                        : undefined
            }
        );
        crashSoundPending = false;
        if (machBoomPending) {
            flightAudio.sonicBoom();
            machBoomPending = false;
        }
        if (modeChanged || timestamp - lastHudUpdate >= 100) {
            experience.update(viewedState);
            if (!goldenPlayable?.active) jetControls.update();
            hud.update({ planeState: viewedState, cameraMode: instruments });
            lastHudUpdate = timestamp;
        }
        if (timestamp - lastRadarUpdate >= 1000 / 15) {
            /** @type {import("./map/geographicMap.js").AirContact[]} */
            const contacts = goldenCrown
                ? goldenCrown.jets.map(({ jet }, i) => {
                      const position = goldenCrown.target(i);
                      const rotation = jet.getWorldQuaternion(
                          new THREE.Quaternion()
                      );
                      const forward = new THREE.Vector3(
                          1,
                          0,
                          0
                      ).applyQuaternion(rotation);
                      return {
                          position,
                          yawAngle: Math.atan2(-forward.z, forward.x),
                          active: Boolean(goldenPlayable?.leading && i === 0),
                          number: i + 1
                      };
                  })
                : [];
            if (atlasDisplay) {
                const { position, yawAngle } = atlasDisplay.pilot.flight;
                contacts.push({
                    aircraft: 'atlas',
                    active: atlasDisplay.pilot.mode === 'player',
                    position,
                    yawAngle
                });
            }
            miniMap.update({
                planeState: viewedState,
                contacts,
                primary: planeState
            });
            worldMap.update(planeState, contacts);
            lastRadarUpdate = timestamp;
        }
        // Render at most once per browser frame, including automation substeps.
        // A follow camera can be kilometres from the aircraft. Keep all
        // ground detail and shadows on the bomb or missile through impact.
        const weaponView = combat ?? range;
        const followPosition = weaponView?.followPosition;
        const sceneryPosition = followPosition ?? camera.position;
        const detailPosition =
            followPosition ??
            (goldenReview?.active || photoMode.active
                ? camera.position
                : viewedState.position);
        groundTexture.update(
            detailPosition,
            scene.userData.quality,
            Math.min(timer.getDelta(), 0.1)
        );
        updateWeather(
            experience.paused || document.hidden
                ? 0
                : Math.min(timer.getDelta(), 0.1),
            cockpit
        );
        const pixels = focalPixels(camera, renderer.domElement);
        const detailFactor = detailScale(pixels);
        airbase.userData.focalPixels = pixels;
        airbase.userData.detailScale = detailFactor;
        // A chase camera can move kilometres per second independently of
        // the pilot. Use simulation velocity on entry where available.
        if (followPosition) {
            const dt = timer.getDelta();
            const velocity = weaponView?.followVelocity;
            if (velocity) streamVelocity.copy(velocity);
            else if (
                wasFollowing &&
                dt > 0 &&
                previousFollow.distanceToSquared(followPosition) <
                    (4000 * dt) ** 2
            )
                streamVelocity
                    .subVectors(followPosition, previousFollow)
                    .divideScalar(dt);
            else streamVelocity.setScalar(0);
            previousFollow.copy(followPosition);
        } else {
            streamVelocity
                .set(
                    Math.cos(viewedState.yawAngle),
                    0,
                    -Math.sin(viewedState.yawAngle)
                )
                .multiplyScalar(scenerySpeed(viewedState));
        }
        wasFollowing = !!followPosition;
        airbase.userData.streamVelocity = streamVelocity;
        airbase.userData.pilotPosition = planeState.position;
        airbase.userData.followPreview = weaponView?.followPreview;
        groundDetail.update(
            detailPosition,
            scene.userData.quality,
            Math.min(timer.getDelta(), 0.1),
            visualScenario || experience.paused || document.hidden
                ? 0
                : Math.min(timer.getDelta(), 0.1),
            detailFactor,
            streamVelocity
        );
        destinationBeacon.update(
            camera,
            viewedState.position,
            !photoMode.active && !crashView.model && !specialView
        );
        scene.userData.followSun(
            followPosition ?? viewedRig.position,
            camera.position
        );
        parkedAircraft.update(sceneryPosition, scene.userData.quality);
        updateRegionDetail(airbase, sceneryPosition, scene.userData.quality);
        roadStructures.update(
            sceneryPosition,
            scene.userData.quality,
            detailFactor,
            camera.getWorldDirection(roadForward),
            Math.min(timer.getDelta(), 0.1)
        );
        const surfaceChanges = roadStructures.consumeSurfaceChange();
        if (surfaceChanges) groundTexture.invalidate(surfaceChanges);
        serviceVehicles.update(sceneryPosition, scene.userData.quality);
        const trafficStarted = performance.now();
        trains?.update(
            sceneryPosition,
            scene.userData.quality,
            experience.paused || document.hidden
                ? 0
                : Math.min(timer.getDelta(), 0.1)
        );
        roadTraffic.update(
            sceneryPosition,
            scene.userData.quality,
            experience.paused || document.hidden
                ? 0
                : Math.min(timer.getDelta(), 0.1),
            camera
        );
        const trafficMs = performance.now() - trafficStarted;
        goldenCrown?.prepareCamera(camera);
        rural?.update(
            camera.position,
            renderer,
            camera.position.y -
                world.height(camera.position.x, camera.position.z)
        );
        airbase.userData.updateView(
            camera,
            pixels,
            mode === 'cockpit' && !!range,
            planeState.position,
            !!followPosition
        );
        impacts.render(camera, crashView.event);
        const picture =
            mode === 'cockpit' &&
            !crashView.model &&
            !goldenPlayable?.active &&
            !specialView
                ? (range?.cockpitPicture(renderer) ?? null)
                : null;
        cockpitOverlay.update({
            planeState: viewedState,
            cameraMode: instruments,
            picture
        });
        if (range && mode === 'maverick' && !range.following)
            range.tv.render(renderer, scene, camera);
        else interior.render(viewedState, keyboard, picture);
        finishLoading();
        fpsCounter.update(timestamp);
        if (trafficBench) trafficBench.sample(timestamp, trafficMs);
        frames++;
        if (import.meta.env.DEV && timestamp - statsAt > 1000) {
            document.documentElement.dataset.sceneryStats = JSON.stringify({
                fps: Math.round((frames * 1000) / (timestamp - statsAt)),
                calls: renderer.info.render.calls,
                triangles: renderer.info.render.triangles,
                geometries: renderer.info.memory.geometries,
                textures: renderer.info.memory.textures,
                machTransitions: machTransition.count,
                wreckParts: crashView.count,
                ...bombing?.stats(),
                ...world.data.buildingStream?.stats(),
                ...roadTraffic.stats(),
                ...shipping?.stats(),
                ...roadStructures.stats(),
                ...budget.stats(),
                ...rural?.stats(),
                ...groundDetail.stats(),
                ...groundTexture.stats(),
                ...airbase.userData.summary
            });
            statsAt = timestamp;
            frames = 0;
        }
    }
    render();
    requestAnimationFrame(animate);
}
