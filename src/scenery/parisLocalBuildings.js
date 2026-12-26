import { schedulePage } from './pageScheduler.js';
import { parisDistrictStream } from './parisDistrictStream.js';
import * as THREE from 'three';

/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {[string,number,number[][],number[][][]]} PackedBuilding */
/** Decode neighborhood packs on approach and batch small groups over successive frames.
 * @param {import('./geography.js').Geography} world @param {Set<string>} excluded
 * @param {(features:Feature[],deadline:number)=>THREE.Mesh|undefined} build
 * @param {Float32Array} heights @param {THREE.MeshLambertMaterial} skin */
export function createParisLocalBuildings(
    world,
    excluded,
    build,
    heights,
    skin
) {
    const group = new THREE.Group();
    group.name = 'Paris local street fronts';
    const districts = parisDistrictStream(world, excluded, heights, skin);
    group.add(districts.group);
    const span = world.width / 32;
    const url = import.meta.env.BASE_URL + 'paris-detail/';
    /** @type {Set<string>|undefined} */ let available;
    const lifetime = new AbortController();
    let nextManifest = 0;
    async function manifest() {
        nextManifest = Infinity;
        const { signal } = lifetime;
        try {
            const keys = await schedulePage('detail', signal, async () => {
                const r = await fetch(url + 'buildings.json', { signal });
                if (!r.ok) throw Error('Missing Paris building index');
                return r.json();
            });
            if (!signal.aborted) available = new Set(keys);
        } catch {
            nextManifest = performance.now() + 2500;
        }
    }
    void manifest();
    /** @typedef {{x:number,z:number,features:Feature[],key:string, rows:number[],mesh?:THREE.Mesh,remove?:()=>void}} Batch */
    /** @type {Map<string,{batches:Batch[],controller:AbortController,retry:number}>} */
    const packs = new Map();
    function drop(/** @type {Batch} */ batch) {
        if (!batch.mesh) return;
        districts.detail(batch.key, batch.rows);
        group.remove(batch.mesh);
        batch.mesh.geometry.dispose();
        batch.remove?.();
        batch.mesh = undefined;
    }
    const load = async (/** @type {string} */ key) => {
        const controller = new AbortController();
        const pack = {
            controller,
            retry: Infinity,
            batches: /** @type {Batch[]} */ ([])
        };
        packs.set(key, pack);
        try {
            const bytes = new Uint8Array(
                await districts.bytesFor(key, controller.signal)
            );
            if (controller.signal.aborted) return;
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
            for (const [index, [id, height, points, holes]] of rows.entries()) {
                if (excluded.has(id) || points.length < 4) continue;
                const x = Math.floor(points[0][0] / 210),
                    z = Math.floor(points[0][1] / 210);
                const subkey = x + ',' + z;
                let batch = cells.get(subkey);
                if (!batch || batch.features.length >= 64) {
                    batch = {
                        x: (x + 0.5) * 210,
                        z: (z + 0.5) * 210,
                        key,
                        rows: [],
                        features: []
                    };
                    cells.set(subkey, batch);
                    pack.batches.push(batch);
                }
                batch.rows.push(index);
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
            pack.batches.length = 0;
            pack.retry = performance.now() + 2500;
        }
    };
    let lastX = NaN,
        lastZ = NaN,
        lastTime = 0,
        vx = 0,
        vz = 0;
    return {
        group,
        dispose() {
            lifetime.abort();
            for (const pack of packs.values()) {
                pack.controller.abort();
                for (const batch of pack.batches) drop(batch);
            }
            packs.clear();
            districts.dispose();
        },
        update(
            /** @type {{x:number,y?:number,z:number}} */ p,
            /** @type {number} */ visibleRange,
            pixels = 704
        ) {
            if (lifetime.signal.aborted) return;
            if (!available) {
                if (performance.now() >= nextManifest) void manifest();
                return;
            }
            districts.update(p, available, pixels);
            const altitude = Math.max(
                0,
                (p.y ?? 0) - world.height(p.x, p.z) - 120
            );
            const radius = Math.sqrt(
                Math.max(0, (visibleRange + 275) ** 2 - altitude ** 2)
            );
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
            if (radius > 0) {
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
                        const prior = packs.get(key);
                        if (!prior || now * 1000 >= prior.retry) void load(key);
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
                        b.mesh.visible = distance < (visibleRange + 245) ** 2;
                }
            }
            candidates.sort((a, b) => a.score - b.score);
            const deadline = performance.now() + 1.6;
            for (const { batch } of candidates.slice(0, 4)) {
                batch.mesh = build(batch.features, deadline);
                if (!batch.mesh) break;
                districts.detail(
                    batch.key,
                    batch.rows,
                    batch.mesh.geometry.attributes.buildingBorn.getX(0)
                );
                batch.mesh.castShadow = false;
                group.add(batch.mesh);
                // Streamed contacts are owned by the active flight paths.
                if (!world.data.city?.safety?.hasSupplemental)
                    batch.remove = world.addLocalBuildings(batch.features);
                if (performance.now() >= deadline) break;
            }
        }
    };
}
