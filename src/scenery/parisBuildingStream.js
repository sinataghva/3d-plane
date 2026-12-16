import * as THREE from 'three';

/** Build nearby Paris building batches from the resident map. Collision and the
 * regional ground image stay available when the camera or aircraft changes.
 * @param {Map<string, import('./geography.js').GeoFeature[]>} tiles
 * @param {(features:import('./geography.js').GeoFeature[])=>THREE.Mesh} build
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
        /** @param {{x:number,z:number}} position @param {string} quality */
        update(position, quality) {
            const x = Math.floor(position.x / 500);
            const z = Math.floor(position.z / 500);
            const key = x + ',' + z + '/' + quality;
            if (key !== last) {
                last = key;
                const radius =
                    quality === 'low' ? 6 : quality === 'high' ? 11 : 9;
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
            const deadline = performance.now() + 2;
            while (pending.length && performance.now() < deadline) {
                const tile = pending.shift();
                if (tile === undefined) break;
                const mesh = build(tiles.get(tile) || []);
                mesh.castShadow = quality !== 'low';
                meshes.set(tile, mesh);
                group.add(mesh);
            }
        }
    };
}
