import * as THREE from 'three';
import { createAtlas } from '../aircraft/atlas.js';

// Closed entertainment circuit in Paris map metres. A wide outer leg gives
// several minutes between passes with no teleport or mid-flight reset.
const knots = [
    [9150, 280, -11080],
    [8640, 162, -10160],
    [8335, 122, -9520],
    [7920, 113, -9050],
    [7290, 131, -8780],
    [6070, 195, -9430],
    [3850, 506, -11210],
    [1650, 786, -13470],
    [1970, 930, -15880],
    [4950, 1010, -17200],
    [8700, 820, -16300],
    [10500, 580, -14000],
    [9940, 375, -12200]
];
const route = new THREE.CatmullRomCurve3(
    knots.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'centripetal'
);
route.arcLengthDivisions = 1200;
const speed = 103,
    length = route.getLength();
// Average the turn across several seconds so a spline knot cannot snap the wings level.
const turnWindow = 240;
const tangent = new THREE.Vector3(),
    ahead = new THREE.Vector3(),
    behind = new THREE.Vector3();
export const atlasPeriod = length / speed;
const wrap = (/** @type {number} */ t) => THREE.MathUtils.euclideanModulo(t, 1);
/** Visual attitude in radians and altitude relative to the airfield.
 * @param {number} time @param {THREE.Vector3} pos @param {THREE.Euler} attitude */
export function sampleAtlas(time, pos, attitude) {
    const u = wrap(time / atlasPeriod);
    route.getPointAt(u, pos);
    route.getTangentAt(u, tangent);
    route.getTangentAt(wrap(u - turnWindow / length), behind);
    route.getTangentAt(wrap(u + turnWindow / length), ahead);
    const turn = Math.atan2(
        behind.z * ahead.x - behind.x * ahead.z,
        behind.x * ahead.x + behind.z * ahead.z
    );
    const roll = THREE.MathUtils.clamp(
        -Math.atan((turn * speed * speed) / (2 * turnWindow * 9.81)),
        -0.64,
        0.64
    );
    attitude.set(
        -Math.asin(tangent.y),
        Math.atan2(tangent.x, tangent.z),
        roll,
        'YXZ'
    );
}
/** @param {import('../scenery/geography.js').Geography} world */
export function createAtlasDisplay(world) {
    const { root, blades } = createAtlas(),
        base = world.height(8056, -8956);
    let elapsed = 0;
    function update(/** @type {number} */ delta) {
        elapsed = (elapsed + delta) % atlasPeriod;
        sampleAtlas(elapsed, root.position, root.rotation);
        root.position.y += base;
        for (const { mesh, hand } of blades) {
            // Preserve shaft phase through a circuit wrap and through photo pause.
            mesh.rotation.z =
                (mesh.rotation.z + delta * hand * 67.7) % (Math.PI * 2);
        }
    }
    update(0);
    return { root, engines: blades.map(({ mesh }) => mesh), update };
}
