import * as THREE from 'three';
import { isEditableTarget } from '../flight/input.js';

/**
 * @typedef {object} CameraMode
 * @property {() => boolean} isOrbitMode
 * @property {() => string} getMode
 * @property {() => string} [getSelection]
 * @property {() => void} [dispose]
 * @property {(mode: string) => void} setMode
 * @property {() => void} [cycle]
 * @property {(enabled:boolean)=>void} [enableTV]
 */

const CHASE_FOV = 60;
const CHASE_SCREEN_Y = 0.65; // Fraction of viewport height from the top.
const ORIGINAL_TAN = Math.tan(THREE.MathUtils.degToRad(75 / 2));
const LOOK_AHEAD = 2;
const CAMERA_MODES = ['chase', 'cockpit', 'orbit'];

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {number} fov
 */
function setCameraFov(camera, fov) {
    if (camera.fov === fov) return;

    camera.fov = fov;
    camera.updateProjectionMatrix();
}

/**
 * @param {string} [initialMode]
 * @param {()=>boolean} [cockpitReady]
 * @returns {CameraMode}
 */
export function createCameraModeToggle(
    initialMode = 'chase',
    cockpitReady = () => true
) {
    let modes = CAMERA_MODES;
    let mode = modes.includes(initialMode) ? initialMode : modes[0];
    // Cycle the requested mode even while the first cockpit load is pending.
    // The renderer, exterior visibility and overlay must change together.
    let exterior = 'chase';
    /** @param {string} next */
    function setMode(next) {
        if (!modes.includes(next))
            throw new Error('Unknown camera mode: ' + next);
        if (next === 'cockpit' && mode !== 'cockpit')
            exterior = mode === 'orbit' ? 'orbit' : 'chase';
        mode = next;
    }
    const cycle = () =>
        setMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
    /** @param {KeyboardEvent} event */
    function onKey(event) {
        if (
            !event.repeat &&
            !isEditableTarget(event.target) &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            event.key.toLowerCase() === 'v' &&
            !document.querySelector('dialog[open], #scenery-loading')
        ) {
            cycle();
        }
    }
    window.addEventListener('keydown', onKey);

    return {
        cycle,
        setMode,
        getSelection: () => mode,
        dispose: () => window.removeEventListener('keydown', onKey),
        isOrbitMode() {
            return this.getMode() === 'orbit';
        },
        getMode() {
            return mode === 'cockpit' && !cockpitReady() ? exterior : mode;
        },
        enableTV(enabled) {
            modes = enabled
                ? ['chase', 'cockpit', 'maverick', 'orbit']
                : CAMERA_MODES;
            if (!enabled && mode === 'maverick') mode = 'chase';
        }
    };
}

const offset = new THREE.Vector3();
const target = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const inverseRotation = new THREE.Quaternion();
const worldUp = new THREE.Vector3(0, 1, 0);

/**
 * @param {object} args
 * @param {THREE.PerspectiveCamera} args.camera
 * @param {import('three/addons/controls/OrbitControls.js').OrbitControls} args.controls
 * @param {THREE.Object3D} args.airplane
 * @param {number} [args.delta]
 * @param {CameraMode} args.cameraMode
 */
export function updateCamera({
    camera,
    controls,
    airplane,
    cameraMode,
    delta = 0
}) {
    const activeMode = cameraMode.getMode();
    // Chase snaps to its preset on large jumps. Orbit has no preset to
    // restore, so carry the player's zoom and angle even on stepped flights.
    const previous = camera.userData.flightPosition;
    if (
        previous &&
        camera.userData.flightMode === activeMode &&
        (activeMode === 'orbit' ||
            (activeMode === 'chase' &&
                delta > 0 &&
                airplane.position.distanceToSquared(previous) < 2500))
    ) {
        camera.position.sub(previous).add(airplane.position);
    }
    if (!previous) camera.userData.flightPosition = new THREE.Vector3();
    camera.userData.flightPosition.copy(airplane.position);

    if (activeMode === 'chase') {
        setCameraFov(camera, airplane.userData.chaseFov ?? CHASE_FOV);

        // Follow horizontal heading, retaining the last bearing at vertical flight.
        lookTarget.set(1, 0, 0).applyQuaternion(airplane.quaternion);
        if (Math.hypot(lookTarget.x, lookTarget.z) > 0.15)
            camera.userData.chaseHeading = Math.atan2(
                -lookTarget.z,
                lookTarget.x
            );
        const heading = camera.userData.chaseHeading ?? 0;
        const distance =
            airplane.userData.chaseDistance ??
            (airplane.userData.jet ? 23 : 10);
        const height =
            airplane.userData.chaseHeight ?? (airplane.userData.jet ? 8 : 4);
        // Keep the original 75° wingspan. Match the projected depth of the
        // wingtip or outer formation slot [forward, up] after reframing.
        const tipX = airplane.userData.chaseReference?.[0] ?? 0;
        const tipY = airplane.userData.chaseReference?.[1] ?? 0;
        const forward = distance + LOOK_AHEAD;
        const originalDepth =
            ((distance + tipX) * forward + (height - tipY) * height) /
            Math.hypot(forward, height);
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const tilt = Math.atan((2 * CHASE_SCREEN_Y - 1) * tangent);
        const pitch = Math.atan2(-height, distance) + tilt;
        const tipDepth = tipX * Math.cos(pitch) + tipY * Math.sin(pitch);
        const radius =
            (originalDepth * (ORIGINAL_TAN / tangent) - tipDepth) /
            Math.cos(tilt);
        offset
            .set(
                -Math.cos(heading) * distance,
                height,
                Math.sin(heading) * distance
            )
            .setLength(radius);
        target.copy(airplane.position).add(offset);
        const snap =
            delta === 0 ||
            camera.userData.flightMode !== activeMode ||
            camera.position.distanceToSquared(target) > 2500;
        camera.position.lerp(target, snap ? 1 : 1 - Math.exp(-3 * delta));
        camera.up.copy(worldUp);

        lookTarget
            .set(LOOK_AHEAD, 0, 0)
            .applyQuaternion(airplane.quaternion)
            .add(airplane.position);
        camera.lookAt(lookTarget);
        // Keep the look-ahead yaw as the camera lags through a turn. Pitch
        // relative to the actual aircraft direction, including during climbs.
        offset
            .subVectors(airplane.position, camera.position)
            .applyQuaternion(inverseRotation.copy(camera.quaternion).invert());
        camera.rotateX(tilt + Math.atan2(offset.y, -offset.z));
    } else if (activeMode === 'maverick') {
        return;
    } else if (activeMode === 'cockpit') {
        setCameraFov(camera, 68);

        offset
            .set(
                airplane.userData.cockpitPosition?.[0] ??
                    (airplane.userData.jet ? 3.5 : 2.14),
                airplane.userData.cockpitPosition?.[1] ??
                    (airplane.userData.jet ? 2.1 : 1.03),
                airplane.userData.cockpitPosition?.[2] ?? 0
            )
            .applyQuaternion(airplane.quaternion);
        camera.position.copy(airplane.position).add(offset);
        // Keep the eye on the cockpit when a model uses an offset rotation axis.
        if (airplane.pivot)
            camera.position
                .add(airplane.pivot)
                .sub(
                    target
                        .copy(airplane.pivot)
                        .applyQuaternion(airplane.quaternion)
                );
        camera.up.copy(worldUp).applyQuaternion(airplane.quaternion);
        lookTarget
            .set(
                airplane.userData.jet ? 20 : 12,
                (airplane.userData.cockpitPosition?.[1] ??
                    (airplane.userData.jet ? 2.1 : 0.92)) -
                    (airplane.userData.cockpitLookDown ?? 0),
                airplane.userData.cockpitPosition?.[2] ?? 0
            )
            .applyQuaternion(airplane.quaternion)
            .add(airplane.position);
        if (airplane.pivot)
            lookTarget
                .add(airplane.pivot)
                .sub(
                    target
                        .copy(airplane.pivot)
                        .applyQuaternion(airplane.quaternion)
                );
        camera.lookAt(lookTarget);
    } else {
        setCameraFov(camera, 75);

        camera.up.copy(worldUp);
        if (camera.userData.flightMode !== 'orbit') {
            // Orbit follows cockpit in the cycle; do not inherit its close-up.
            offset.set(-14, 0, 12).applyQuaternion(airplane.quaternion);
            offset.y = 0;
            if (offset.lengthSq() < 0.01) offset.set(-14, 0, 12);
            offset.setLength(
                airplane.userData.orbitDistance ??
                    (airplane.userData.jet ? 32 : 18)
            );
            offset.y = airplane.userData.jet ? 12 : 7;
            camera.position.copy(airplane.position).add(offset);
        }
        controls.target.copy(airplane.position);
        controls.update();
    }
    camera.userData.flightMode = activeMode;
}
