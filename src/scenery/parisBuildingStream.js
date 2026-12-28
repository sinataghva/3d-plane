import { batchDistanceSq } from './localBatch.js';
import * as THREE from 'three';

/** Build nearby city building batches from the resident map. Collision and the
 * regional ground image stay available when the camera or aircraft changes.
 * @param {Map<string, import('./geography.js').GeoFeature[]>} tiles
 * @param {(features:import('./geography.js').GeoFeature[],deadline:number)=>THREE.Mesh|undefined} build
 */
export function createParisBuildingStream(tiles, build) {
    const group = new THREE.Group();
    group.name = 'Paris neighbourhoods';
    /** @type {Map<string, THREE.Mesh>} */
    const meshes = new Map();
    /** @type {string[]} */
    let pending = [];
    let last = '';
    return {
        group,
        invalidate() {
            last = '';
        },
        /** @param {{x:number,z:number,y?:number}} position @param {string} quality @param {number} [range] */
        update(position, quality, range = Infinity) {
            const x = Math.floor(position.x / 500);
            const z = Math.floor(position.z / 500);
            // Preload beyond the material's fade distance, including the
            // diagonal span across the camera and building cells.
            const radius = Math.max(
                quality === 'low' ? 6 : quality === 'high' ? 11 : 9,
                Number.isFinite(range) ? Math.ceil(range / 500 + Math.SQRT2) : 0
            );
            const key = x + ',' + z + '/' + quality + '/' + radius;
            if (key !== last) {
                last = key;
                const wanted = new Map();
                for (let dz = -radius; dz <= radius; dz++)
                    for (let dx = -radius; dx <= radius; dx++) {
                        const distance = dx * dx + dz * dz;
                        const tile = x + dx + ',' + (z + dz);
                        if (distance <= radius * radius && tiles.has(tile))
                            wanted.set(tile, distance);
                    }
                for (const [tile, mesh] of meshes) {
                    if (wanted.has(tile)) {
                        // A quality change keeps nearby batches resident.
                        mesh.castShadow = quality !== 'low';
                        continue;
                    }
                    group.remove(mesh);
                    mesh.geometry.dispose();
                    meshes.delete(tile);
                }
                pending = [...wanted.keys()]
                    .filter((k) => !meshes.has(k))
                    .sort((a, b) => wanted.get(a) - wanted.get(b));
            }
            // This ring preloads full facades for flight in any direction.
            // Keep off-range batches off the render and shadow queues.
            for (const mesh of meshes.values()) {
                const sphere = mesh.geometry.boundingSphere;
                if (!sphere) continue;
                const d = batchDistanceSq(
                    sphere.center,
                    mesh.position,
                    position
                );
                mesh.visible = d < (range + sphere.radius) ** 2;
                mesh.castShadow =
                    quality !== 'low' && d < (1500 + sphere.radius) ** 2;
            }
            const deadline = performance.now() + 1;
            while (pending.length && performance.now() < deadline) {
                const tile = pending.shift();
                if (tile === undefined) break;
                const mesh = build(tiles.get(tile) || [], deadline);
                if (!mesh) {
                    pending.unshift(tile);
                    break;
                }
                mesh.castShadow = quality !== 'low';
                meshes.set(tile, mesh);
                group.add(mesh);
            }
        }
    };
}
