import { instancePool } from './instancePool.js';
import * as THREE from 'three';
import { unlitFacadeSeed } from './closeBuildingDetail.js';
import { addRegionDistanceFade } from './regionDetail.js';
import { inFeature } from './geography.js';

// A single box prototype covers all chimney stacks, stair heads and vents.
// Keep positions, not individual meshes or matrices, for distant blocks.
export function roofFittings(dry = false) {
    const group = new THREE.Group(),
        paint = new THREE.MeshLambertMaterial();
    addRegionDistanceFade(paint);
    const box = new THREE.BoxGeometry(1, 1, 1),
        matrix = new THREE.Matrix4(),
        color = new THREE.Color();
    /** @type {Map<string,Set<number[]>>} */ const cells = new Map();
    /** @type {Map<string,THREE.InstancedMesh>} */ const live = new Map();
    /** @param {number[]} out @param {import('./geography.js').GeoFeature} f @param {number} x @param {number} z @param {number} y @param {number} area @param {number} rise */
    function register(out, f, x, z, y, area, rise) {
        function part(x = 0, z = 0, y = 0, w = 1, d = 1, h = 1, c = 0) {
            out.push(x, z, y, w, d, h, c);
        }
        const seed = -unlitFacadeSeed(f.id);
        if (
            f.aeroway ||
            f.holes.length ||
            f.palace ||
            area < 65 ||
            area > 1750 ||
            (f.height || 0) < 6 ||
            seed % 4 === 0
        )
            return;
        if (!dry && rise > 0) {
            if (!inFeature(x, z, f)) return;
            part(
                x,
                z,
                y + rise - 0.9,
                0.85,
                0.66,
                1.94,
                seed % 2 ? 0xa66046 : 0xbdaa95
            );
            part(x, z, y + rise + 0.99, 1, 0.85, 0.23, 0x676060);
            for (const sign of [-1, 1])
                part(
                    x + sign * 0.21,
                    z,
                    y + rise + 1.22,
                    0.21,
                    0.23,
                    0.34,
                    0x964934
                );
            if (seed % 7 === 2) {
                part(x, z, y + rise + 1.22, 0.045, 0.045, 2.1, 0x494647);
                part(x, z, y + rise + 3.1, 1.35, 0.04, 0.05, 0x494647);
            }
        } else if (dry && area > 115 && (!f.roof || f.roof === 'flat')) {
            if (
                !inFeature(x - 2, z - 2, f) ||
                !inFeature(x + 2, z + 2, f) ||
                !inFeature(x - 2, z + 2, f) ||
                !inFeature(x + 2, z - 2, f)
            )
                return;
            const size = seed % 3 === 0 ? 1.45 : 3.1,
                h = seed % 3 === 0 ? 1.2 : 2.1;
            part(
                x,
                z,
                y,
                size,
                size * 0.84,
                h,
                seed % 3 === 0 ? 0x85969a : 0xb8a894
            );
            part(x, z, y + h, size + 0.23, size * 0.84 + 0.23, 0.17, 0xe0d4c3);
            if (seed % 3 === 0) {
                part(x, z, y + h + 0.17, 1.03, 0.86, 0.06, 0x404547);
                for (let l = -2; l <= 2; l++)
                    part(
                        x + 0.19 * l,
                        z,
                        y + h + 0.23,
                        0.045,
                        0.92,
                        0.035,
                        0xabb0ac
                    );
            } else if (seed % 5 === 3) {
                part(x, z, y + h + 0.17, 1.47, 1.28, 1.22, 0x7d9595);
                for (const level of [0.35, 1.27])
                    part(x, z, y + h + level, 1.52, 1.33, 0.06, 0x546565);
                part(x, z, y + h + 1.39, 0.51, 0.51, 0.12, 0x36454b);
            }
            if (seed % 5 === 1)
                part(x + 1.9, z - 1.6, y, 0.71, 0.83, 1.02, 0x99a6a8);
        }
    }
    // Three r184 emits a distinct uniform-buffer shader per small mesh.
    // Above 64 KiB the transforms use vertex attributes, so new rooftop
    // cells can share one pipeline throughout a flight.
    const pool = instancePool(box, paint, 1025);
    let lastX = Infinity,
        lastZ = Infinity,
        last = 0;
    /** @param {string} id */
    function invalidate(id) {
        const m = live.get(id);
        if (m) {
            group.remove(m);
            pool.release(m);
            live.delete(id);
        }
        last = -1;
    }
    /** @param {THREE.BufferGeometry} geometry @param {number[]} parts */
    function attach(geometry, parts) {
        if (!parts.length) return;
        /** @type {Map<string,number[]>} */
        const owned = new Map();
        for (let i = 0; i < parts.length; i += 7) {
            const key =
                Math.floor(parts[i] / 500) +
                ',' +
                Math.floor(parts[i + 1] / 500);
            const cell = owned.get(key) ?? [];
            for (let j = 0; j < 7; j++) cell.push(parts[i + j]);
            owned.set(key, cell);
        }
        for (const [key, cell] of owned) {
            if (!cells.has(key)) cells.set(key, new Set());
            cells.get(key)?.add(cell);
            invalidate(key);
        }
        geometry.addEventListener('dispose', () => {
            for (const [key, cell] of owned) {
                const bucket = cells.get(key);
                bucket?.delete(cell);
                if (!bucket?.size) cells.delete(key);
                invalidate(key);
            }
            owned.clear();
        });
    }
    /** @param {{x:number,z:number}} p @param {string} quality */
    function update(p, quality) {
        const range =
            quality === 'high' ? 800 : quality === 'balanced' ? 575 : 0;
        if (last === range && Math.hypot(lastX - p.x, lastZ - p.z) < 100)
            return;
        last = range;
        lastX = p.x;
        lastZ = p.z;
        paint.userData.regionDetailRange.value = range;
        const keep = new Set();
        if (range)
            for (let i = -3; i <= 3; i++)
                for (let j = -3; j <= 3; j++) {
                    const a = Math.floor(p.x / 500) + i,
                        b = Math.floor(p.z / 500) + j,
                        id = a + ',' + b;
                    if (
                        Math.hypot(a * 500 + 250 - p.x, b * 500 + 250 - p.z) >
                        range + 460
                    )
                        continue;
                    const bucket = cells.get(id);
                    if (!bucket) continue;
                    keep.add(id);
                    if (live.has(id)) continue;
                    const cell = [...bucket].flat();
                    const mesh = pool.acquire(
                        cell.length / 7,
                        a * 500 + 250,
                        b * 500 + 250
                    );
                    for (let k = 0; k < cell.length; k += 7) {
                        matrix.makeScale(cell[k + 3], cell[k + 5], cell[k + 4]);
                        matrix.setPosition(
                            cell[k] - mesh.position.x,
                            cell[k + 2] + cell[k + 5] * 0.5,
                            cell[k + 1] - mesh.position.z
                        );
                        mesh.setMatrixAt(k / 7, matrix);
                        mesh.setColorAt(k / 7, color.setHex(cell[k + 6]));
                    }
                    group.add(mesh);
                    live.set(id, mesh);
                }
        for (const [id, mesh] of live)
            if (!keep.has(id)) {
                group.remove(mesh);
                live.delete(id);
                pool.release(mesh);
            }
    }
    return { group, register, attach, update };
}
