import { WOOD } from './landGrid.js';
import * as THREE from 'three';
import { treeShapes } from './treeShapes.js';
import { scatterTrees } from './forest.js';

// Store only visible and recently visited cells. Each tree occupies 11 floats,
// including its precomputed rotation/scale and stable detail bias.
/** @param {import('./geography.js').Geography} world @param {Record<string,number[]|Uint32Array>} cells @param {Pick<ReturnType<typeof import('./landStream.js').landStream>,'revision'|'arrivalTime'>|undefined} stream @param {boolean} small @param {import('./sceneryBudget.js').Budget} [budget] */
export function treeDetail(world, cells, stream, small, budget) {
    const group = new THREE.Group(),
        shapes = treeShapes(group, small);
    /** @typedef {{id:string,i:number,j:number,x:number,y:number,z:number,source:number[]|Uint32Array,arrival:number,until:number,lease?:import('./sceneryBudget.js').Lease,data:Float32Array|null}} Cell */
    /** @type {Map<string,Cell>} */
    const grid = new Map();
    const sphere = new THREE.Sphere();
    const draws = Array.from({ length: 32 }, (_, l) => {
        const b = shapes[l >> 2][l & 3];
        if (!b.instanceColor) throw Error('Missing tree palette');
        return { b, M: b.instanceMatrix.array, C: b.instanceColor.array, n: 0 };
    });
    /** @param {number} index @param {number} j @param {number} x @param {number} y @param {number} z @param {number} h @param {Float32Array} F */
    function put(index, j, F, x, y, z, h) {
        const out = draws[index],
            u = out.n;
        if (u >= out.b.instanceMatrix.count) return;
        out.n++;
        const a = u * 16,
            c = u * 3,
            M = out.M,
            C = out.C;
        M[a] = M[a + 10] = F[j + 5];
        M[a + 2] = -(M[a + 8] = F[j + 6]);
        M[a + 5] = h;
        M[a + 12] = x - group.position.x;
        M[a + 13] = y;
        M[a + 14] = z - group.position.z;
        C[c] = F[j + 7];
        C[c + 1] = F[j + 8];
        C[c + 2] = F[j + 9];
    }

    /** @param {Cell} cell @param {number} capacity */
    function build(cell, capacity) {
        const F = new Float32Array(capacity * 11);
        let n = 0;
        scatterTrees(
            world,
            cell.source,
            cell.i,
            cell.j,
            null,
            (x, y, z, h, w, a, key, kind, c, shade) => {
                F[n++] = x - cell.x;
                F[n++] = y;
                F[n++] = z - cell.z;
                F[n++] = h;
                F[n++] = key;
                F[n++] = Math.cos(a) * w;
                F[n++] = Math.sin(a) * w;
                F[n++] = c.r * shade;
                F[n++] = c.g * shade;
                F[n++] = c.b * shade;
                F[n++] = kind;
            }
        );
        return n < F.length * 0.65 ? F.slice(0, n) : F.subarray(0, n);
    }
    let previous = '',
        revision = -1;
    /** @type {Cell[]} */
    let nearby = [];
    /** @param {THREE.Vector3} eye @param {number} pixels @param {THREE.Frustum} fr */
    function update(eye, pixels, fr) {
        const ex = eye.x,
            ey = eye.y,
            ez = eye.z,
            time = performance.now(),
            planes = fr.planes;
        const cx = Math.floor(ex / 400),
            cz = Math.floor(ez / 400),
            center = cx + ',' + cz;
        const version = stream?.revision ?? 0;
        if (previous !== center || revision !== version) {
            group.position.set(cx * 400 + 200, 0, cz * 400 + 200);
            previous = center;
            revision = version;
            nearby = [];
            for (let i = cx - 12; i <= cx + 12; i++)
                for (let j = cz - 12; j <= cz + 12; j++) {
                    const id = i + ',' + j,
                        source = cells[id];
                    if (!source) continue;
                    let cell = grid.get(id);
                    if (cell?.source !== source) {
                        cell?.lease?.release();
                        const x = i * 400 + 200,
                            z = j * 400 + 200;
                        cell = {
                            id,
                            source,
                            i,
                            j,
                            x,
                            z,
                            y: world.height(x, z),
                            arrival: stream?.arrivalTime(source) ?? -Infinity,
                            until: 0,
                            data: null
                        };
                        grid.set(id, cell);
                    }
                    nearby.push(cell);
                }
            nearby.sort(
                (a, b) =>
                    (a.x - ex) ** 2 +
                    (a.z - ez) ** 2 -
                    (b.x - ex) ** 2 -
                    (b.z - ez) ** 2
            );
        }
        for (const o of draws) o.n = 0;
        let spent = 0;
        for (const cell of nearby) {
            const dx = cell.x - ex,
                dz = cell.z - ez;
            sphere.center.set(cell.x, cell.y, cell.z);
            sphere.radius = 820;
            if (dx * dx + dz * dz > 4380 * 4380 || !fr.intersectsSphere(sphere))
                continue;
            cell.until = time + 525;
            if (!cell.data) {
                if (spent > 1.5) continue;
                const start = performance.now();
                // scatterTrees can emit two extra neighbours in woodland.
                // Keep room for the trimmed copy until the build completes.
                let capacity = cell.source.length;
                for (const code of cell.source) {
                    if (code & (WOOD << 1)) capacity++;
                    if (code & (WOOD << 2)) capacity++;
                }
                const bytes = capacity * 11 * Float32Array.BYTES_PER_ELEMENT;
                const lease = budget?.reserve(
                    bytes,
                    bytes,
                    dx * dx + dz * dz < 2200 ** 2
                );
                if (budget && !lease) continue;
                cell.lease = lease;
                cell.data = build(cell, capacity);
                lease?.ready(cell.data.buffer.byteLength);
                spent += performance.now() - start;
            }
            sphere.radius = 410;
            if (!fr.intersectsSphere(sphere) || dx * dx + dz * dz > 3935 * 3935)
                continue;
            const all = planes.every(
                (plane) => plane.distanceToPoint(sphere.center) >= 410
            );
            const F = cell.data;
            // Under network delay, interleave full-sized crowns rather than
            // revealing a rectangular block. Prefetched cells skip this path.
            const arrival = (time - cell.arrival) / 450;
            const distant =
                dx * dx + dz * dz > ((pixels * 19.52 * 1.151) / 7.6 + 300) ** 2;
            for (let j = 0; j < F.length; j += 11) {
                const u = F[j] + cell.x,
                    v = F[j + 1],
                    w = F[j + 2] + cell.z,
                    h = F[j + 3],
                    key = F[j + 4],
                    kind = F[j + 10];
                if (arrival < 1 && (key * 127) % 1 > arrival) continue;
                if (!all) {
                    sphere.center.set(u, v + 10, w);
                    sphere.radius = 27;
                    if (!fr.intersectsSphere(sphere)) continue;
                }
                const xx = u - ex,
                    yy = v + h * 0.64 - ey,
                    zz = w - ez,
                    ds = xx * xx + yy * yy + zz * zz,
                    r = 2730 + key * 900;
                if (ds > r * r) continue;
                const t = 1.6 + key * 2.1,
                    denom = ds < 1 ? 1 : ds,
                    H = pixels * h;
                if (H * H < t * t * denom) continue;
                put(kind, j, F, u, v, w, h);
                if (distant) continue;
                const span = (H * (0.85 + 0.3 * key)) / Math.sqrt(denom);
                if (span < 7.6) continue;
                if (span > 16) put(kind + 28, j, F, u, v, w, h);
                let m = (key * 6) | 0;
                for (let l = 0; l < 6 && span >= 7.6 + 2.35 * l; l++) {
                    put(4 + (m << 2) + kind, j, F, u, v, w, h);
                    if (++m === 6) m = 0;
                }
            }
        }

        for (const [id, cell] of grid)
            if (time > cell.until || cell.source !== cells[id]) {
                cell.lease?.release();
                cell.lease = undefined;
                cell.data = null;
                if (
                    Math.abs(cell.i - cx) > 12 ||
                    Math.abs(cell.j - cz) > 12 ||
                    cell.source !== cells[id]
                )
                    grid.delete(id);
            }
        for (const { b, n } of draws) {
            b.count = n;
            b.visible = n > 0;
            if (n) {
                // The pool can hold an entire forest. Only its active prefix
                // was rewritten. Three copies these ranges to its GPU wrappers.
                const { instanceMatrix, instanceColor } = b;
                instanceMatrix.clearUpdateRanges();
                instanceMatrix.addUpdateRange(0, n * 16);
                instanceMatrix.needsUpdate = true;
                if (instanceColor) {
                    instanceColor.clearUpdateRanges();
                    instanceColor.addUpdateRange(0, n * 3);
                    instanceColor.needsUpdate = true;
                }
            }
        }
    }
    return {
        group,
        update,
        dispose() {
            for (const cell of grid.values()) cell.lease?.release();
            grid.clear();
            nearby = [];
        }
    };
}
