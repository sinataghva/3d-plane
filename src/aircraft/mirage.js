import * as THREE from 'three';
import { createJetAfterburner } from './jetAfterburner.js';
import {
    mirageExterior,
    mirageFlamePosition,
    mirageLandingGear
} from './mirageExterior.js';

const noseX = 3.3,
    mainX = -1.8,
    halfTrack = 1.2;
const feet = [
    [noseX, 0],
    [mainX, -halfTrack],
    [mainX, halfTrack]
];
export const createMirageGear = () => mirageLandingGear(feet);
const slope = new THREE.Euler(0, 0, 0, 'YZX');
const tilt = new THREE.Quaternion();
const groundPivotOffset = new THREE.Vector3();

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
    // The three tyre contacts above are measured from the ground datum.
    // Keep that datum fixed while fitting the grounded mesh to the slope.
    if (airplane.pivot)
        airplane.position.add(
            groundPivotOffset
                .copy(airplane.pivot)
                .applyQuaternion(airplane.quaternion)
                .sub(airplane.pivot)
        );
}

/** Game-native stylized Mirage 2000; +X is forward, shared with the light aircraft. */
export function createMirage(parked = false) {
    const airplane = new THREE.Group();
    airplane.name = 'Mirage 2000';
    airplane.pivot = new THREE.Vector3(0, 1.4, 0);
    airplane.userData.jet = true;
    airplane.userData.chaseReference = [-4.22, 1.012];
    airplane.userData.cockpitPosition = [4.38, 2.09, 0];
    const exterior = mirageExterior(airplane, feet, parked);
    const flame = new THREE.Group();
    flame.name = 'afterburner';
    flame.position.copy(mirageFlamePosition);
    airplane.add(flame);
    flame.visible = false;
    const animatePlume = parked ? undefined : createJetAfterburner(flame);
    const propeller = new THREE.Group();
    airplane.add(propeller); // Shared rendering contract; no rotating jet geometry.
    airplane.userData.jetParts = { ...exterior, flame, animatePlume };
    const rig = airplane.userData.jetParts;
    const live = new Set([
        propeller,
        rig.gear,
        rig.flame,
        rig.canopy,
        rig.rudder,
        ...rig.elevons,
        ...rig.brakes
    ]);
    for (const part of airplane.children)
        if (!live.has(part)) part.userData.originalSkin = true;
    return { airplane, propeller };
}
/** @param {THREE.Object3D} airplane @param {import('../flight/physics.js').PlaneState} state @param {import('../flight/input.js').KeyboardState} input @param {number} time @param {number} [delta] Seconds of simulation, or an immediate pose for static photographs. */
export function updateMirage(airplane, state, input, time, delta = Infinity) {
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
    parts.animatePlume?.(Boolean(state.afterburner), state.isCrashed, time);
    // The flight model consumes the command immediately. The exterior surfaces
    // take about a quarter second to cover 90 percent of the travel.
    const blend = 1 - Math.exp(-9 * delta);
    const pitch =
        (input.arrowDown ? 1 : 0) - (input.arrowUp ? 1 : 0) + input.stickPitch;
    const roll =
        (input.arrowRight ? 1 : 0) -
        (input.arrowLeft ? 1 : 0) +
        input.stickRoll;
    if (parts.rudder) {
        const yaw =
            (input.a ? 1 : 0) - (input.d ? 1 : 0) - (input.stickRudder || 0);
        parts.rudder.userData.deflection = THREE.MathUtils.lerp(
            parts.rudder.userData.deflection || 0,
            -THREE.MathUtils.clamp(yaw, -1, 1) * 0.46,
            blend
        );
        parts.rudder.quaternion.setFromAxisAngle(
            parts.rudder.userData.axis,
            parts.rudder.userData.deflection
        );
    }
    // The flight computer already rate-limits the moving surfaces.
    if (state.rafale) {
        for (const canard of parts.canards)
            canard.rotation.z = state.rafale.canard;
        parts.elevons[0].rotation.z = state.rafale.leftElevon;
        parts.elevons[1].rotation.z = state.rafale.rightElevon;
        return;
    }
    for (const canard of parts.canards || [])
        canard.rotation.z = THREE.MathUtils.lerp(
            canard.rotation.z,
            THREE.MathUtils.clamp(pitch, -1, 1) * 0.27 -
                (state.airbrakeExtension ?? 0) * 0.48,
            blend
        );
    parts.elevons.forEach(
        (/** @type {THREE.Object3D} */ p, /** @type {number} */ i) => {
            p.rotation.z = THREE.MathUtils.lerp(
                p.rotation.z,
                pitch * 0.25 + roll * (i ? 0.3 : -0.3),
                blend
            );
        }
    );
}
