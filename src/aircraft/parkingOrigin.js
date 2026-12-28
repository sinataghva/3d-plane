import { Vector3 } from 'three';
import { anchor } from '../rendering/localOrigin.js';

/** One static origin for the entire pooled row, shared by every detail level.
 * Keep even the initial cell draws local before writing their instance buffers.
 * @param {{x:number,z:number}[]} spots Non-empty set of stands
 * @param {(x:number,z:number)=>number} height */
export function parkingOrigin(spots, height) {
    const x = spots.map((p) => p.x);
    const z = spots.map((p) => p.z);
    return new Vector3(
        anchor((Math.min(...x) + Math.max(...x)) / 2),
        anchor(height(x[0], z[0])),
        anchor((Math.min(...z) + Math.max(...z)) / 2)
    );
}
