import * as THREE from 'three';

/**
 * Three may bake the length of small instance buffers into a WebGPU
 * pipeline. Reuse a few common capacities instead of compiling a new
 * shader variant for every tree or roof cell that comes into view.
 * @param {THREE.BufferGeometry} geometry
 * @param {THREE.Material} material
 * @param {number} [minimum]
 */
export function instancePool(geometry, material, minimum = 128) {
    /** @type {THREE.InstancedMesh[]} */
    const free = [];
    return {
        /** @param {number} count */
        acquire(count, x = 0, z = 0) {
            const capacity = Math.max(
                minimum,
                2 ** Math.ceil(Math.log2(count))
            );
            const index = free.findIndex(
                (m) => m.instanceMatrix.count === capacity
            );
            const mesh =
                index < 0
                    ? new THREE.InstancedMesh(geometry, material, capacity)
                    : free.splice(index, 1)[0];
            mesh.position.set(x, 0, z);
            mesh.count = count;
            mesh.boundingSphere = null;
            mesh.boundingBox = null;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            return mesh;
        },
        /** @param {THREE.InstancedMesh} mesh */
        release(mesh) {
            if (mesh.instanceMatrix.count > 8192) mesh.dispose();
            else {
                free.push(mesh);
                if (free.length > 12) free.shift()?.dispose();
            }
        }
    };
}
