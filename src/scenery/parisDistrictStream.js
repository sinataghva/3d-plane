import { batchDistanceSq } from './localBatch.js';
import { schedulePage } from './pageScheduler.js';
import * as THREE from 'three';
import { addRegionDistanceFade } from './regionDetail.js';

/** @param {import('./geography.js').Geography} world @param {Set<string>} excluded
 * @param {Float32Array} heights @param {THREE.MeshLambertMaterial} close */
export function parisDistrictStream(world, excluded, heights, close) {
    const group = new THREE.Group();
    group.name = 'Paris · distant street blocks';
    const material = new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true
    });
    addRegionDistanceFade(material, true, true);
    const data = material.userData;
    const worker = new Worker(
        new URL('./parisDistrict.worker.js', import.meta.url),
        { type: 'module' }
    );
    const { minX, minZ, width, depth } = world,
        span = width / 32;
    worker.postMessage(
        { grid: { minX, minZ, width, depth, heights }, excluded },
        [heights.buffer]
    );
    /** @typedef {{mesh:THREE.Mesh, offsets:Uint32Array, born:THREE.BufferAttribute}} Block */
    /** @type {Map<string,Block>} */
    const blocks = new Map();
    /** @type {Map<string,Map<number,number>>} */
    const dates = new Map();
    /** @type {Map<string,AbortController>} */
    const pending = new Map();
    /** @type {Map<string,number>} */
    const retry = new Map();
    /** @type {Map<string,number>} */
    let wanted = new Map();
    /** @param {Block} block @param {number} i @param {number} t */
    function setBorn({ offsets, born }, i, t) {
        born.array.fill(t, offsets[i], offsets[i + 1]);
    }
    worker.onmessage = ({ data: { key, result } }) => {
        pending.delete(key);
        if (!wanted.has(key)) return;
        if (!result || !result.position.length) {
            retry.set(key, result ? Infinity : performance.now() + 2500);
            if (!result) packs.delete(key);
            return;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            'position',
            new THREE.BufferAttribute(result.position, 3)
        );
        geometry.setAttribute(
            'color',
            new THREE.BufferAttribute(result.color, 4, true)
        );
        geometry.setAttribute(
            'buildingSize',
            new THREE.BufferAttribute(result.size, 1)
        );
        geometry.setIndex(new THREE.BufferAttribute(result.indices, 1));
        const born = new THREE.BufferAttribute(
            new Float32Array(result.size.length).fill(1e9),
            1
        );
        geometry.setAttribute('buildingBorn', born);
        geometry.setAttribute(
            'blockLoaded',
            new THREE.BufferAttribute(
                new Float32Array(result.size.length).fill(
                    performance.now() / 1000
                ),
                1
            )
        );
        geometry.boundingBox = new THREE.Box3(
            new THREE.Vector3(
                result.minX - result.x,
                result.minY,
                result.minZ - result.z
            ),
            new THREE.Vector3(
                result.maxX - result.x,
                result.maxY,
                result.maxZ - result.z
            )
        );
        geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(
            new THREE.Sphere()
        );
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(result.x, 0, result.z);
        const block = { mesh, offsets: result.offsets, born };
        blocks.set(key, block);
        dates.get(key)?.forEach((t, i) => setBorn(block, i, t));
        group.add(mesh);
    };
    // Near and distant meshes use the same local pack. Share the fetch and
    // retain only compressed bytes while this neighbourhood is in range.
    /** @type {Map<string,{request:Promise<ArrayBuffer>,controller:AbortController,near?:AbortSignal}>} */
    const packs = new Map();
    /** @param {string} key @param {AbortSignal} [near] */
    function bytesFor(key, near) {
        let job = packs.get(key);
        if (!job) {
            const controller = new AbortController();
            const { signal } = controller;
            const request = schedulePage('detail', signal, async () => {
                const response = await fetch(
                    import.meta.env.BASE_URL + 'paris-detail/b-' + key + '.gz',
                    { signal }
                );
                if (!response.ok) throw Error('Missing local buildings');
                return response.arrayBuffer();
            }).catch((error) => {
                if (packs.get(key)?.controller === controller)
                    packs.delete(key);
                throw error;
            });
            job = { request, controller };
            packs.set(key, job);
        }
        if (near) job.near = near;
        return job.request;
    }
    /** @param {string} key */
    async function load(key) {
        const controller = new AbortController();
        pending.set(key, controller);
        try {
            const bytes = new Uint8Array((await bytesFor(key)).slice(0));
            if (!controller.signal.aborted)
                worker.postMessage({ key, bytes }, [bytes.buffer]);
        } catch {
            if (!controller.signal.aborted) {
                if (wanted.has(key)) retry.set(key, performance.now() + 2500);
                pending.delete(key);
            }
        }
    }
    let previousX = Infinity,
        previousZ = Infinity,
        lastReach = 0;
    return {
        group,
        bytesFor,
        /** @param {string} key @param {number[]} rows @param {number} [time] */
        detail(key, rows, time) {
            let seen = dates.get(key);
            if (!seen) dates.set(key, (seen = new Map()));
            const block = blocks.get(key);
            for (const i of rows) {
                if (time === undefined) seen.delete(i);
                else seen.set(i, time);
                if (block) setBorn(block, i, time ?? 1e9);
            }
            if (!seen.size) dates.delete(key);
            if (block) block.born.needsUpdate = true;
        },
        /** @param {{x:number,y?:number,z:number}} p @param {Set<string>} available @param {number} pixels */
        update(p, available, pixels) {
            const reach = Math.min(5600, Math.max(3600, pixels * 5.8));
            data.regionDetailRange.value =
                close.userData.regionDetailRange.value;
            data.buildingClock.value = close.userData.buildingClock.value;
            data.blockRange.value = reach;
            data.focalPixels.value = pixels;
            const y = (p.y ?? 0) - world.height(p.x, p.z);
            const radius = Math.sqrt(Math.max(0, (reach + 650) ** 2 - y * y));
            if (
                Math.hypot(previousX - p.x, previousZ - p.z) > 160 ||
                Math.abs(lastReach - radius) > 120
            ) {
                lastReach = radius;
                previousX = p.x;
                previousZ = p.z;
                wanted = new Map();
                for (
                    let z = Math.floor((p.z - radius - minZ) / span);
                    z <= Math.floor((p.z + radius - minZ) / span);
                    z++
                )
                    for (
                        let x = Math.floor((p.x - radius - minX) / span);
                        x <= Math.floor((p.x + radius - minX) / span);
                        x++
                    ) {
                        const key = x + '-' + z;
                        if (!available.has(key)) continue;
                        const dx = Math.max(
                            0,
                            Math.abs(p.x - minX - (x + 0.5) * span) - span / 2
                        );
                        const dz = Math.max(
                            0,
                            Math.abs(p.z - minZ - (z + 0.5) * span) - span / 2
                        );
                        const d = Math.hypot(dx, dz);
                        if (d < radius) wanted.set(key, d);
                    }
                for (const key of retry.keys())
                    if (!wanted.has(key)) retry.delete(key);
                for (const [key, job] of packs)
                    if (!wanted.has(key) && (!job.near || job.near.aborted)) {
                        job.controller.abort();
                        packs.delete(key);
                    }
                for (const [key, block] of blocks)
                    if (!wanted.has(key)) {
                        group.remove(block.mesh);
                        block.mesh.geometry.dispose();
                        blocks.delete(key);
                    }
            }
            // Keep the prefetched ring resident, but never submit triangles
            // beyond the last visible pixel of the shader's fade.
            for (const { mesh } of blocks.values()) {
                const sphere = mesh.geometry.boundingSphere;
                if (sphere)
                    mesh.visible =
                        batchDistanceSq(sphere.center, mesh.position, p) <
                        (reach + sphere.radius) ** 2;
            }
            if (pending.size < 2) {
                const now = performance.now();
                let next = '',
                    best = Infinity;
                for (const [key, d] of wanted)
                    if (
                        d < best &&
                        !blocks.has(key) &&
                        !pending.has(key) &&
                        now >= (retry.get(key) ?? 0)
                    ) {
                        best = d;
                        next = key;
                    }
                if (next) void load(next);
            }
        },
        dispose() {
            worker.terminate();
            for (const { controller } of packs.values()) controller.abort();
            packs.clear();
            for (const c of pending.values()) c.abort();
            for (const b of blocks.values()) b.mesh.geometry.dispose();
            pending.clear();
            retry.clear();
            blocks.clear();
            dates.clear();
            wanted.clear();
            group.clear();
            material.dispose();
        }
    };
}
