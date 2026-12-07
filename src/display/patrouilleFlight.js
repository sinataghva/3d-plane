import * as THREE from 'three';
import { wrapTime } from './goldenCrownFlight.js';

// Eight-ship silhouettes from the 2010 Patrouille programme, p.17. Game
// spacing leaves room to see each tricolour trail and to transition in flight.
const diamant = [
    [0, 0, 0],
    [-24, -1, -21],
    [-24, -1, 21],
    [-48, -2, 0],
    [-48, -2, -43],
    [-48, -2, 43],
    [-72, -3, -21],
    [-72, -3, 21]
];
// The July 2024 finale opens three blue lanes, a white center pair and three red lanes.
const openFan = [
    [0, 0, 0],
    [-40, 78, -64],
    [-40, 78, 64],
    [-42, 164, 0],
    [-60, 2, -116],
    [-60, 2, 116],
    [-86, -57, -157],
    [-86, -57, 157]
];
export const FAN_RISE = 245;
export const PATROUILLE_COUNT = diamant.length;
/** @param {number} i @param {number} blend */
export function patrouilleSlot(i, blend) {
    const closed = new THREE.Vector3(...diamant[i]);
    const delta = new THREE.Vector3(...openFan[i]).sub(closed);
    // Pull up together before the outer smoke trails peel away.
    delta.z *= blend;
    return closed.addScaledVector(delta, blend);
}
/** @param {number} age */
export function fanOpening(age) {
    return (
        THREE.MathUtils.smoothstep(age, 0, 8) *
        (1 - THREE.MathUtils.smoothstep(age, 12, 26))
    );
}
/** @param {number} t */
export function scriptedShape(t) {
    return fanOpening((wrapTime(t) % 120) - 12);
}
/** Sweeping ribbon around the field with an ascending bank on the far side.
 * @param {number} t @param {number} index */
export function samplePatrouille(t, index) {
    const theta = ((t - 8) * Math.PI) / 60,
        c = Math.cos(theta),
        s = Math.sin(theta),
        rate = Math.PI / 60;
    const center = new THREE.Vector3(
        440 + 1530 * (1 - c),
        205 + 92 * (1 - c) + 31 * s * s,
        180 + 1790 * s
    );
    const velocity = new THREE.Vector3(
        1530 * s,
        92 * s + 62 * s * c,
        1790 * c
    ).multiplyScalar(rate);
    const forward = velocity.clone().normalize(),
        right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();
    const up = right.clone().cross(forward);
    const basis = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(forward, up, right)
    );
    const blend = scriptedShape(t);
    const change = (scriptedShape(t + 0.02) - scriptedShape(t - 0.02)) / 0.04;
    const slot = patrouilleSlot(index, blend);
    const position = center.add(slot.applyQuaternion(basis));
    position.y += blend * FAN_RISE;
    const outward = new THREE.Vector3(...openFan[index]).sub(
        new THREE.Vector3(...diamant[index])
    );
    outward.z *= 2 * blend;
    const direction = velocity
        .clone()
        .add(outward.clone().multiplyScalar(change).applyQuaternion(basis));
    direction.y += FAN_RISE * change;
    const tangent = direction.normalize(),
        lateral = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(
            tangent,
            lateral.clone().cross(tangent),
            lateral
        )
    );
    const bank =
        (-0.45 - 0.14 * s * s) * (1 - blend) +
        THREE.MathUtils.clamp((outward.z * change) / 26, -0.98, 0.98);
    q.multiply(
        new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            bank
        )
    );
    return {
        position,
        quaternion: q,
        speed: velocity.length(),
        gear: 0,
        smoke: true,
        phase:
            blend < 0.02
                ? 'Ruban · Diamant'
                : change < 0
                  ? 'Rejoining'
                  : 'Éclatement'
    };
}
