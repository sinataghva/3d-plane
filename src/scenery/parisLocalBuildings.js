import * as THREE from 'three';

/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {[string,number,number[][],number[][][]]} PackedBuilding */
/** Decode neighborhood packs on approach and batch small groups over successive frames.
 * @param {import('./geography.js').Geography} world @param {Set<string>} excluded
 * @param {(features:Feature[])=>THREE.Mesh} build */
export function createParisLocalBuildings(world, excluded, build) {
    const group = new THREE.Group();
    group.name = 'Paris local street fronts';
    const span = world.width / 32;
    const url = import.meta.env.BASE_URL + 'paris-detail/';
    /** @type {Set<string>|undefined} */ let available;
    fetch(url + 'buildings.json')
        .then((r) => r.json())
        .then((keys) => {
            available = new Set(keys);
        })
        .catch(() => {});
    /** @typedef {{x:number,z:number,features:Feature[],mesh?:THREE.Mesh,remove?:()=>void}} Batch */
    /** @type {Map<string,{batches:Batch[],controller:AbortController}>} */
    const packs = new Map();
    function drop(/** @type {Batch} */ batch) {
        if (!batch.mesh) return;
        group.remove(batch.mesh);
        batch.mesh.geometry.dispose();
        batch.remove?.();
        batch.mesh = undefined;
    }
    const load = async (/** @type {string} */ key) => {
        const controller = new AbortController();
        const pack = { controller, batches: /** @type {Batch[]} */ ([]) };
        packs.set(key, pack);
        try {
            const response = await fetch(url + 'b-' + key + '.gz', {
                signal: controller.signal
            });
            if (!response.ok || !response.body)
                throw new Error('Missing local buildings');
            // Static hosts may serve the pack with or without HTTP gzip encoding.
            // Fetch has already decoded the transport encoding in the first case.
            const bytes = new Uint8Array(await response.arrayBuffer());
            const blob = new Blob([bytes]);
            const decoded =
                bytes[0] === 0x1f && bytes[1] === 0x8b
                    ? new Response(
                          blob
                              .stream()
                              .pipeThrough(new DecompressionStream('gzip'))
                      )
                    : new Response(blob);
            /** @type {PackedBuilding[]} */
            const rows = await decoded.json();
            if (controller.signal.aborted) return;
            /** @type {Map<string,Batch>} */ const cells = new Map();
            for (const [id, height, points, holes] of rows) {
                if (excluded.has(id) || points.length < 4) continue;
                const x = Math.floor(points[0][0] / 120),
                    z = Math.floor(points[0][1] / 120);
                const subkey = x + ',' + z;
                let batch = cells.get(subkey);
                if (!batch || batch.features.length >= 32) {
                    batch = {
                        x: (x + 0.5) * 120,
                        z: (z + 0.5) * 120,
                        features: []
                    };
                    cells.set(subkey, batch);
                    pack.batches.push(batch);
                }
                batch.features.push({
                    kind: 'building',
                    id,
                    height,
                    points,
                    holes,
                    line: false,
                    name: ''
                });
            }
        } catch {
            /* The regional buildings cover a missing or cancelled pack. */
        }
    };
    let lastX = NaN,
        lastZ = NaN,
        lastTime = 0,
        vx = 0,
        vz = 0;
    return {
        group,
        update(
            /** @type {{x:number,y?:number,z:number}} */ p,
            /** @type {number} */ visibleRange
        ) {
            if (!available) return;
            const radius = visibleRange + 180;
            const now = performance.now() / 1000,
                dt = now - lastTime;
            const dx = p.x - lastX,
                dz = p.z - lastZ;
            if (dt > 0 && dt < 0.4 && Math.hypot(dx, dz) < 120) {
                vx = THREE.MathUtils.damp(vx, dx / dt, 3, dt);
                vz = THREE.MathUtils.damp(vz, dz / dt, 3, dt);
            } else vx = vz = 0;
            lastTime = now;
            lastX = p.x;
            lastZ = p.z;
            const lead = Math.min(2.4, 480 / Math.max(1, Math.hypot(vx, vz)));
            const focusX = p.x + vx * lead,
                focusZ = p.z + vz * lead;
            const wanted = new Set();
            if ((p.y ?? 0) - world.height(p.x, p.z) < 2100) {
                for (
                    let z = Math.floor(
                        (Math.min(p.z, focusZ) - radius - world.minZ) / span
                    );
                    z <=
                    Math.floor(
                        (Math.max(p.z, focusZ) + radius - world.minZ) / span
                    );
                    z++
                )
                    for (
                        let x = Math.floor(
                            (Math.min(p.x, focusX) - radius - world.minX) / span
                        );
                        x <=
                        Math.floor(
                            (Math.max(p.x, focusX) + radius - world.minX) / span
                        );
                        x++
                    ) {
                        const key = x + '-' + z;
                        if (!available.has(key)) continue;
                        wanted.add(key);
                        if (!packs.has(key)) void load(key);
                    }
            }
            /** @type {{batch:Batch,score:number}[]} */ const candidates = [];
            for (const [key, pack] of packs) {
                if (!wanted.has(key)) {
                    pack.controller.abort();
                    for (const batch of pack.batches) drop(batch);
                    packs.delete(key);
                    continue;
                }
                for (const b of pack.batches) {
                    const distance = (p.x - b.x) ** 2 + (p.z - b.z) ** 2;
                    const ahead = (focusX - b.x) ** 2 + (focusZ - b.z) ** 2;
                    const score = Math.min(distance, ahead);
                    if (score > (radius + 200) ** 2) drop(b);
                    else if (!b.mesh && score < radius ** 2)
                        candidates.push({ batch: b, score });
                    if (b.mesh)
                        b.mesh.visible = distance < (visibleRange + 160) ** 2;
                }
            }
            candidates.sort((a, b) => a.score - b.score);
            const deadline = performance.now() + 1.6;
            for (const { batch } of candidates.slice(0, 4)) {
                batch.mesh = build(batch.features);
                batch.mesh.castShadow = false;
                group.add(batch.mesh);
                batch.remove = world.addLocalBuildings(batch.features);
                if (performance.now() >= deadline) break;
            }
        }
    };
}
