import * as THREE from 'three';
import { createMirageAfterburner } from './mirageAfterburner.js';
import { mirageExterior, mirageFlamePosition } from './mirageExterior.js';

const noseX = 3.3,
    mainX = -1.8,
    halfTrack = 1.2;
const slope = new THREE.Euler(0, 0, 0, 'YZX');
const tilt = new THREE.Quaternion();

/** Fit the grounded mesh to the plane under its three tires. Apply after
 * syncing the flight pose so elevator input and simulation state stay intact.
 * @param {THREE.Object3D} airplane
 * @param {number} yaw
 * @param {(x:number,z:number)=>number} height */
export function alignMirageGear(airplane, yaw, height) {
    const { x, z } = airplane.position;
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    const nose = height(x + noseX * c, z - noseX * s);
    const left = height(
        x + mainX * c - halfTrack * s,
        z - mainX * s - halfTrack * c
    );
    const right = height(
        x + mainX * c + halfTrack * s,
        z - mainX * s + halfTrack * c
    );
    const main = (left + right) / 2;
    const grade = (nose - main) / (noseX - mainX);
    airplane.position.y += main - grade * mainX - height(x, z);
    slope.set(Math.atan2(left - right, 2 * halfTrack), 0, Math.atan(grade));
    airplane.quaternion.multiply(tilt.setFromEuler(slope));
}

/** Game-native stylized Mirage 2000; +X is forward, shared with the light aircraft. */
export function createMirage(parked = false) {
    const airplane = new THREE.Group();
    airplane.name = 'Mirage 2000';
    airplane.userData.jet = true;
    airplane.userData.cockpitPosition = [4.38, 2.09, 0];
    const exterior = mirageExterior(
        airplane,
        [
            [noseX, 0],
            [mainX, -halfTrack],
            [mainX, halfTrack]
        ],
        parked
    );
    const flame = new THREE.Group();
    flame.name = 'afterburner';
    flame.position.copy(mirageFlamePosition);
    airplane.add(flame);
    flame.visible = false;
    const animatePlume = parked ? undefined : createMirageAfterburner(flame);
    const propeller = new THREE.Group();
    airplane.add(propeller); // Shared rendering contract; no rotating jet geometry.
    airplane.userData.jetParts = { ...exterior, flame, animatePlume };
    return { airplane, propeller };
}
/** @param {THREE.Object3D} airplane @param {import('../flight/physics.js').PlaneState} state @param {import('../flight/input.js').KeyboardState} input @param {number} time */
export function updateMirage(airplane, state, input, time) {
    const parts = airplane.userData.jetParts;
    if (!parts) return;
    const extension = state.gearExtension ?? (state.gearDown ? 1 : 0);
    const folded = 1 - extension * extension * (3 - 2 * extension);
    parts.gear.visible = extension > 0.001;
    parts.gearLegs.forEach((/** @type {THREE.Object3D} */ leg) => {
        leg.rotation.x = (leg.userData.side * folded * Math.PI) / 2;
        leg.rotation.z = leg.userData.side ? 0 : (-folded * Math.PI) / 2;
    });
    parts.brakes.forEach((/** @type {THREE.Object3D} */ p) => {
        p.rotation.z =
            -0.8 * (state.airbrakeExtension ?? (state.airbrake ? 1 : 0));
    });
    if (parts.animatePlume) {
        parts.animatePlume(Boolean(state.afterburner), state.isCrashed, time);
    } else {
        parts.flame.visible = Boolean(state.afterburner && !state.isCrashed);
        parts.flame.scale.set(
            1 + 0.1 * Math.sin(time * 47),
            1 + 0.04 * Math.sin(time * 29),
            1
        );
    }
    const pitch =
        (input.arrowDown ? 1 : 0) - (input.arrowUp ? 1 : 0) + input.stickPitch;
    const roll =
        (input.arrowRight ? 1 : 0) -
        (input.arrowLeft ? 1 : 0) +
        input.stickRoll;
    parts.elevons.forEach(
        (/** @type {THREE.Object3D} */ p, /** @type {number} */ i) => {
            p.rotation.z = pitch * 0.25 + roll * (i ? 0.3 : -0.3);
        }
    );
}
