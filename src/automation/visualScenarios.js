import {PARIS_LANDMARKS} from '../scenery/parisLandmarks.js';
import { isJet } from '../aircraft/capabilities.js';
import {
    tehranLandmarks,
    TEHRAN_LANDMARKS
} from '../scenery/tehranLandmarks.js';
import { buildingLightSeed } from '../scenery/buildingLights.js';
import { airfieldBuilding } from '../scenery/airfieldScenery.js';
import { getGeography, inFeature } from '../scenery/geography.js';
/**
 * @typedef {import('../flight/physics.js').PlaneState} PlaneState
 * @typedef {import('../rendering/camera.js').CameraMode} CameraMode
 */

/**
 * @typedef {object} VisualScenario
 * @property {string} name
 * @property {string} cameraMode
 * @property {Partial<PlaneState> & { position?: Partial<PlaneState['position']> }} plane
 * @property {{ x: number, y: number, z: number }} [cameraPosition]
 * @property {boolean} [showCrash]
 */

/** @type {Record<string, VisualScenario>} */
const VISUAL_SCENARIOS = {
    mach: {
        name: 'mach',
        cameraMode: 'chase',
        plane: {
            position: { x: 0, y: 600, z: -112 },
            speed: 343 / 60,
            thrust: 1.1,
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            afterburner: true,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        }
    },
    exhaust: {
        name: 'exhaust',
        cameraMode: 'chase',
        plane: {
            position: { x: 0, y: 8, z: -112 },
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            afterburner: false,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        }
    },
    exhaustBoost: {
        name: 'exhaust',
        cameraMode: 'chase',
        plane: {
            position: { x: 0, y: 8, z: -112 },
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            thrust: 1.1,
            afterburner: true,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        }
    },
    afterburner: {
        name: 'afterburner',
        cameraMode: 'chase',
        plane: {
            position: { x: 0, y: 8, z: -112 },
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            thrust: 1.1,
            afterburner: true,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        }
    },
    card: {
        name: 'card',
        cameraMode: 'orbit',
        plane: {
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            thrust: 1,
            pitchAngle: 0.04,
            rollAngle: -0.15,
            speed: 2
        }
    },
    chase: {
        name: 'chase',
        cameraMode: 'chase',
        plane: {
            position: { x: 0, y: 0.5, z: -112 },
            speed: 0,
            thrust: 0,
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            flapDeployment: 1,
            isAirborne: false
        }
    },
    'robin-approach': {
        name: 'robin-approach',
        cameraMode: 'cockpit',
        plane: {
            // Runway-relative coordinates, 420 m before the Saint-Cyr spawn.
            position: { x: 0, y: 33.7, z: -540 },
            yawAngle: -Math.PI / 2,
            pitchAngle: -0.055,
            rollAngle: -0.07,
            speed: 1.45,
            thrust: 0.42,
            flapDeployment: 0.75,
            propellerRotation: 0.38,
            isAirborne: true
        }
    },
    cockpit: {
        name: 'cockpit',
        cameraMode: 'cockpit',
        plane: {
            position: { x: 52, y: 74, z: -42 },
            speed: 1.8,
            thrust: 1,
            yawAngle: Math.PI,
            pitchAngle: 0.06,
            rollAngle: 0.12,
            flapDeployment: 0,
            verticalSpeed: 0.04,
            isAirborne: true
        }
    },
    orbit: {
        name: 'orbit',
        cameraMode: 'orbit',
        cameraPosition: { x: -18, y: 8, z: -110 },
        plane: {
            position: { x: 0, y: 0.5, z: -112 },
            speed: 0,
            thrust: 0,
            yawAngle: -Math.PI / 2,
            pitchAngle: 0,
            rollAngle: 0,
            flapDeployment: 1,
            isAirborne: false
        }
    },
    warning: {
        name: 'warning',
        cameraMode: 'chase',
        plane: {
            position: { x: 10, y: 10, z: -40 },
            speed: 0.92,
            thrust: 0.35,
            yawAngle: -Math.PI / 2,
            pitchAngle: -0.04,
            rollAngle: 0,
            flapDeployment: 0.6,
            verticalSpeed: -0.12,
            isAirborne: true
        }
    },
    crash: {
        name: 'crash',
        cameraMode: 'chase',
        showCrash: true,
        plane: {
            position: { x: 0, y: 0.5, z: -70 },
            speed: 0,
            thrust: 0,
            yawAngle: -Math.PI / 2,
            pitchAngle: -0.48,
            rollAngle: 0.34,
            flapDeployment: 0,
            verticalSpeed: 0,
            isAirborne: false,
            isCrashed: true,
            crashImpact: 0.5
        }
    }
};

/**
 * @returns {VisualScenario | null}
 */
export function getVisualScenario() {
    const params = new URLSearchParams(window.location.search);
    const scenarioName = params.get('visual');
    if (scenarioName?.startsWith('bombs-'))
        return {
            name: scenarioName,
            cameraMode: 'orbit',
            plane: {
                isAirborne: true,
                gearDown: false,
                gearExtension: 0,
                speed: 0,
                pitchAngle: 0,
                rollAngle: 0,
                yawAngle: 0
            }
        };
    if ([...TEHRAN_LANDMARKS,...PARIS_LANDMARKS].some((l) => scenarioName === `landmark-${l.id}`))
        return {
            name: scenarioName || '',
            cameraMode: 'chase',
            plane: { isAirborne: true }
        };

    if (
        [
            'traffic-detail',
            'paris-seine',
            'paris-roofs',
            'paris-saint-cloud',
            'paris-patrouille',
            'paris-cdg',
            'paris-orly',
            'paris-versailles',
            'tehran-city',
            'tehran-desert',
            'tehran-north',
            'tehran-south',
            'azadi-detail',
            'milad-detail',
            'tehran-horizon',
            'town-detail',
            'airfield-detail',
            'shelter-detail',
            'tower-detail',
            'parking-detail',
            'service-detail',
            'rail-detail',
            'road-detail',
            'water-detail',
            'river-detail'
        ].includes(scenarioName || '')
    )
        return {
            name: scenarioName || '',
            cameraMode: 'chase',
            plane: { isAirborne: true }
        };
    if (!scenarioName) {
        return null;
    }

    return VISUAL_SCENARIOS[scenarioName] || VISUAL_SCENARIOS.chase;
}

/**
 * @param {object} args
 * @param {PlaneState} args.planeState
 * @param {CameraMode} args.cameraMode
 * @param {VisualScenario} args.visualScenario
 */
export function applyVisualScenario({
    planeState,
    cameraMode,
    visualScenario
}) {
    const { position, ...planeValues } = visualScenario.plane;
    Object.assign(planeState, planeValues);

    if (position) {
        Object.assign(planeState.position, position);
    }

    const world = getGeography();
    if (world) {
        const dx = planeState.position.x,
            dz = planeState.position.z + 120;
        const fx = Math.cos(world.spawn.yaw),
            fz = -Math.sin(world.spawn.yaw);
        planeState.position.x = world.spawn.x + dx * fz + dz * fx;
        planeState.position.z = world.spawn.z - dx * fx + dz * fz;
        planeState.position.y += world.height(
            planeState.position.x,
            planeState.position.z
        );
        planeState.yawAngle += world.spawn.yaw + Math.PI / 2;
    }
    if (
        world &&
        planeState.aircraft === 'phantom' &&
        [
            'tehran-city',
            'tehran-desert',
            'tehran-north',
            'tehran-south'
        ].includes(visualScenario.name)
    ) {
        const desert = visualScenario.name === 'tehran-desert';
        const north = visualScenario.name === 'tehran-north';
        const south = visualScenario.name === 'tehran-south';
        const x = south
            ? world.spawn.x
            : north
              ? (51.427 - world.data.origin[1]) *
                111320 *
                Math.cos((world.data.origin[0] * Math.PI) / 180)
              : world.width * (desert ? 0.32 : 0.06);
        const z = south
            ? world.spawn.z + 4000
            : north
              ? (world.data.origin[0] - 35.829) * 111320
              : world.depth * (desert ? 0.3 : -0.2);
        Object.assign(planeState, {
            position: { x, y: world.height(x, z) + (south ? 300 : 700), z },
            yawAngle: south
                ? -Math.PI / 2
                : north
                  ? Math.PI / 2
                  : desert
                    ? -0.8
                    : 0.3,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 2,
            thrust: 0.7,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        });
    }
    if (
        world?.data.airfield?.includes('LFPB') &&
        ['paris-seine', 'paris-roofs'].includes(visualScenario.name)
    ) {
        // Repeatable urban views from the Louvre and the rooftops near Saint-Lazare.
        const roofs = visualScenario.name === 'paris-roofs';
        const x =
            ((roofs ? 2.32 : 2.337) - world.data.origin[1]) *
            111320 *
            Math.cos((world.data.origin[0] * Math.PI) / 180);
        const z = (world.data.origin[0] - (roofs ? 48.877 : 48.86)) * 111320;
        Object.assign(planeState, {
            position: { x, y: world.height(x, z) + (roofs ? 49 : 360), z },
            yawAngle: Math.PI + (roofs ? 0.52 : 0),
            pitchAngle: 0,
            rollAngle: 0,
            speed: 2,
            thrust: 0.65,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        });
    }
    if (
        world?.data.airfield?.includes('LFPB') &&
        visualScenario.name === 'paris-saint-cloud'
    ) {
        // Follow the moorings toward the road bridge and the A13 viaduct.
        const x = -7450,
            z = 3360;
        Object.assign(planeState, {
            position: { x, y: world.height(x, z) + 89, z },
            yawAngle: Math.PI / 2 + 0.05,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 2,
            thrust: 0.65,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        });
    }
    if (world && visualScenario.name === 'card') {
        const palace = world.data.features.find((f) => f.palace);
        const p =
            planeState.aircraft === 'phantom'
                ? [world.spawn.x + 1000, world.spawn.z + 500]
                : isJet(planeState.aircraft)
                  ? [900, -1250]
                  : palace?.points[0] || [world.spawn.x, world.spawn.z];
        planeState.position = {
            x: p[0] - 80,
            y: world.height(p[0], p[1]) + 110,
            z: p[1] + 100
        };
        planeState.yawAngle = 0.4;
    }
    if (
        world &&
        ['airfield-detail', 'shelter-detail', 'tower-detail'].includes(
            visualScenario.name
        )
    ) {
        const boundaries = world.data.features.filter(
            (f) => f.kind === 'airfield'
        );
        const kind =
            visualScenario.name === 'shelter-detail'
                ? 'shelter'
                : visualScenario.name === 'tower-detail'
                  ? 'tower'
                  : 'hangar';
        const feature = world.data.features
            .filter(
                (f) => f.aeroway === kind && airfieldBuilding(f, boundaries)
            )
            .sort(
                (a, b) =>
                    Math.hypot(
                        a.points[0][0] - world.spawn.x,
                        a.points[0][1] - world.spawn.z
                    ) -
                    Math.hypot(
                        b.points[0][0] - world.spawn.x,
                        b.points[0][1] - world.spawn.z
                    )
            )[0];
        if (feature) {
            const ring = feature.points.slice(0, -1),
                x = ring.reduce((s, p) => s + p[0], 0) / ring.length,
                z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
            planeState.position = { x, y: world.height(x, z) + 8, z };
        }
    } else if (world && visualScenario.name === 'town-detail') {
        const boundaries = world.data.features.filter(
            (f) => f.kind === 'airfield'
        );
        const feature = world.data.features.find(
            (f) =>
                f.kind === 'building' &&
                !f.palace &&
                buildingLightSeed(f.id, f.buildingType) &&
                (f.height || 8) >= 6 &&
                !boundaries.some((b) =>
                    inFeature(f.points[0][0], f.points[0][1], b)
                )
        );
        if (feature) {
            const ring = feature.points.slice(0, -1);
            const x = ring.reduce((s, p) => s + p[0], 0) / ring.length;
            const z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
            planeState.position = { x, y: world.height(x, z) + 8, z };
        }
    } else if (world && visualScenario.name.endsWith('-detail')) {
        const kind =
            visualScenario.name === 'road-detail'
                ? 'road'
                : visualScenario.name === 'rail-detail'
                  ? 'rail'
                  : visualScenario.name === 'river-detail'
                    ? 'waterway'
                    : 'water';
        const feature = world.data.features
            .filter(
                (f) =>
                    f.kind === kind &&
                    (kind !== 'road' ||
                        (f.line &&
                            !['footway', 'path', 'steps', 'cycleway'].includes(
                                f.class || ''
                            ))) &&
                    !f.tunnel &&
                    !f.covered &&
                    f.points.length > 3
            )
            .sort((a, b) => {
                const score = (
                    /** @type {import('../scenery/geography.js').GeoFeature} */ f
                ) =>
                    kind === 'road'
                        ? Math.hypot(
                              f.points[0][0] - f.points[f.points.length - 1][0],
                              f.points[0][1] - f.points[f.points.length - 1][1]
                          ) < 0.01
                            ? 0
                            : 1e8
                        : kind === 'water'
                          ? f.name === 'Grand Canal' ||
                            f.name === 'Lac des Sept Chevaux'
                              ? 0
                              : 1e8
                          : kind === 'waterway'
                            ? f.name === 'La Lanterne' ||
                              f.name === 'Ru de Gally'
                                ? 0
                                : 1e8
                            : 0;
                return (
                    score(a) -
                    score(b) +
                    Math.hypot(
                        a.points[0][0] - world.spawn.x,
                        a.points[0][1] - world.spawn.z
                    ) -
                    Math.hypot(
                        b.points[0][0] - world.spawn.x,
                        b.points[0][1] - world.spawn.z
                    )
                );
            })[0];
        if (feature) {
            const p = feature.points[Math.floor(feature.points.length / 2)];
            planeState.position = {
                x: p[0],
                y: world.height(p[0], p[1]) + 8,
                z: p[1]
            };
            planeState.yawAngle = 0;
        }
    }
    if (
        world &&
        planeState.aircraft === 'phantom' &&
        ['card', 'azadi-detail', 'milad-detail', 'tehran-horizon'].includes(
            visualScenario.name
        )
    ) {
        const l = tehranLandmarks(world.data)[
            visualScenario.name === 'milad-detail' ? 1 : 0
        ];
        planeState.position = {
            x: l.x + (visualScenario.name === 'card' ? -112 : 12),
            y:
                world.height(l.x, l.z) +
                (visualScenario.name === 'tehran-horizon'
                    ? 900
                    : visualScenario.name === 'card'
                      ? 54
                      : 62),
            z: l.z + (visualScenario.name === 'card' ? 33 : 20)
        };
        planeState.yawAngle = visualScenario.name === 'card' ? -1.1 : -0.3;
        planeState.gearDown = false;
        planeState.gearExtension = 0;
        planeState.isAirborne = true;
    }
    cameraMode.setMode(visualScenario.cameraMode);
}

/**
 * @param {number} seed
 * @returns {() => void}
 */
export function useSeededRandom(seed) {
    const originalRandom = Math.random;
    let state = seed >>> 0;

    Math.random = () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };

    return () => {
        Math.random = originalRandom;
    };
}
