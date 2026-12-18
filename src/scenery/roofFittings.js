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
    /** @type {Map<number,number[]>} */ const cells = new Map();
    /** @type {Map<number,THREE.InstancedMesh>} */ const live = new Map();
    function part(x = 0, z = 0, y = 0, w = 1, d = 1, h = 1, c = 0) {
        const id = Math.floor(x / 500) * 10000 + Math.floor(z / 500);
        const cell = cells.get(id) || [];
        cell.push(x, z, y, w, d, h, c);
        cells.set(id, cell);
    }
    /** @param {import('./geography.js').GeoFeature} f @param {number} x @param {number} z @param {number} y @param {number} area @param {number} rise */
    function register(f, x, z, y, area, rise) {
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
            if (seed % 5 === 1)
                part(x + 1.9, z - 1.6, y, 0.71, 0.83, 1.02, 0x99a6a8);
        }
    }
    let lastX = Infinity,
        lastZ = Infinity,
        last = 0;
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
                        id = a * 10000 + b;
                    if (
                        Math.hypot(a * 500 + 250 - p.x, b * 500 + 250 - p.z) >
                        range + 460
                    )
                        continue;
                    const cell = cells.get(id);
                    if (!cell) continue;
                    keep.add(id);
                    if (live.has(id)) continue;
                    const mesh = new THREE.InstancedMesh(
                        box,
                        paint,
                        cell.length / 7
                    );
                    for (let k = 0; k < cell.length; k += 7) {
                        matrix.makeScale(cell[k + 3], cell[k + 5], cell[k + 4]);
                        matrix.setPosition(
                            cell[k],
                            cell[k + 2] + cell[k + 5] * 0.5,
                            cell[k + 1]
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
                mesh.dispose();
            }
    }
    return { group, register, update };
}
