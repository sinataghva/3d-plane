import { anchor } from '../rendering/localOrigin.js';

// Convert a completed spatial batch exactly once, including worker results.
// Subtract before the first Float32 write. Translating geometry later cannot
// recover detail already rounded away in a chart-scale position attribute.
/** @param {number[]} points */
export function localBatch(
    points,
    x = anchor(points[0] ?? 0),
    z = anchor(points[2] ?? 0),
    y = 0
) {
    const position = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 3) {
        position[i] = points[i] - x;
        position[i + 1] = points[i + 1] - y;
        position[i + 2] = points[i + 2] - z;
    }
    return { position, x, y, z };
}

// For spatial batches with a translation only, before matrixWorld is updated.
/** @param {import('three').Vector3} center
 * @param {{x:number,y:number,z:number}} origin
 * @param {{x:number,y?:number,z:number}} eye */
export function batchDistanceSq(center, origin, eye) {
    const dx = center.x + origin.x - eye.x,
        dy = center.y + origin.y - (eye.y ?? 0),
        dz = center.z + origin.z - eye.z;
    return dx * dx + dy * dy + dz * dz;
}
