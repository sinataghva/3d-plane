import { streamParking } from '../aircraft/parkedDetail.js';
import { streamAircraft } from '../aircraft/aircraftDetail.js';
import { focalPixels } from './projectedDetail.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { landmarkSizes, landmarkFallback } from './landmarkAssets.js';

/** @param {T.Scene} scene @param {T.PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas @param {boolean} range
 * @param {[string,T.Object3D[]][]} fleet
 * @param {import('../regions.js').Region} [spec] @param {import('./sceneryBudget.js').Budget} [budget]
 * @param {{library:import('../aircraft/fleet.js').AircraftLibrary,
 * parking:import('../aircraft/parkedDetail.js').ParkedBatch[],
 * gear:Record<string,T.Group|undefined>}} [aircraft] */
export async function loadScenery(
    scene,
    camera,
    canvas,
    range,
    fleet,
    spec,
    budget,
    aircraft
) {
    const loader = new GLTFLoader();
    const resources = new Set();
    /** @param {string} key */
    async function read(key) {
        try {
            const { scene: asset } = await loader.loadAsync(
                import.meta.env.BASE_URL + 'scenery/' + key + '.glb'
            );
            asset.traverse((o) => {
                if (!(o instanceof T.Mesh)) return;
                resources.add(o.geometry);
                resources.add(o.material);
                o.castShadow = o.receiveShadow = true;
                o.material.side = T.DoubleSide;
                o.material.shadowSide = T.BackSide;
            });
            return asset;
        } catch (error) {
            console.warn('Using procedural scenery for ' + key, error);
            return null;
        }
    }
    const props = (scene.userData.rangeAssets = Object.create(null));
    const tasks = range
        ? ['shed', 'rubble', 'armor', 'wreck'].map(async (key) => {
              props[key] = await read(key);
          })
        : [];
    /** @type {((pixels:number)=>void)[]} */
    const changes = [];
    const position = new T.Vector3(),
        eye = new T.Vector3();
    /** @type {ReturnType<typeof streamAircraft>[]} */
    const teams = [];
    const frustum = new T.Frustum(),
        vp = new T.Matrix4();

    // Keep the coarse mesh as the permanent parent. An independently owned
    // child can be evicted without invalidating the parent's WebGPU buffers or
    // hiding its other children (flags, lights and architectural details).
    /** @typedef {{lease?:import('./sceneryBudget.js').Lease,mesh:T.Mesh,key:string,size:number,mask:number,detail:T.Mesh|null,
     * distance:number,time:number,far:boolean,away:number,retry:number,failures:number}} Landmark */
    /** @type {Landmark[]} */
    const landmarks = [];
    let busy = false,
        disposed = false,
        latency = 0.3;
    scene.traverse((mesh) => {
        const key = mesh.userData.landmark;
        if (!(mesh instanceof T.Mesh) || !key) return;
        let size = spec ? spec.landmarks[key] : landmarkSizes.get(key);
        if (size === 0) {
            mesh.geometry.computeBoundingBox();
            const span = mesh.geometry.boundingBox.getSize(new T.Vector3());
            size = Math.max(span.x, span.y, span.z);
        }
        if (!size) {
            mesh.geometry = landmarkFallback(mesh.geometry);
            return;
        }
        landmarks.push({
            mesh,
            key,
            size,
            mask: mesh.layers.mask,
            detail: null,
            distance: Infinity,
            time: -Infinity,
            far: false,
            away: Infinity,
            retry: 0,
            failures: 0
        });
        tasks.push(
            (async () => {
                const model = await read(key + '-far');
                const base = model?.getObjectByName('base');
                if (base instanceof T.Mesh) {
                    mesh.geometry.dispose();
                    mesh.geometry = base.geometry;
                    mesh.material = base.material;
                } else mesh.geometry = landmarkFallback(mesh.geometry);
            })()
        );
    });
    /** @param {T.Mesh} mesh */
    function release(mesh) {
        if (resources.delete(mesh.geometry)) mesh.geometry.dispose();
        if (resources.delete(mesh.material))
            for (const material of Array.isArray(mesh.material)
                ? mesh.material
                : [mesh.material])
                material.dispose();
    }
    /** @param {Landmark} entry */
    async function promote(entry) {
        // The GLB, decoded geometry and GPU buffers overlap during promotion.
        const bytes = spec?.landmarkBytes[entry.key] ?? 0;
        const lease = budget?.reserve(2 * bytes, bytes, !entry.far);
        if (budget && !lease) {
            entry.retry = performance.now() / 1000 + 0.35;
            return;
        }
        entry.lease = lease;
        busy = true;
        try {
            const start = performance.now() / 1000;
            const asset = await read(entry.key);
            const base = asset?.getObjectByName('base');
            const now = performance.now() / 1000;
            if (!(base instanceof T.Mesh)) {
                entry.retry = now + Math.min(18, 2 ** ++entry.failures);
                return;
            }
            if (disposed || now - entry.away > 1.8) {
                release(base);
                return;
            }
            latency = Math.max(0.15, latency * 0.6 + (now - start) * 0.4);
            const detail = new T.Mesh(base.geometry, base.material);
            detail.layers.mask = entry.mask;
            detail.castShadow = entry.mesh.castShadow;
            detail.receiveShadow = entry.mesh.receiveShadow;
            detail.visible = false;
            entry.mesh.add(detail);
            entry.detail = detail;
            lease?.ready();
            entry.failures = 0;
        } finally {
            if (!entry.detail) lease?.release();
            busy = false;
        }
    }
    changes.push((pixels) => {
        const now = performance.now() / 1000;
        let pick = null,
            score = -Infinity;
        for (const entry of landmarks) {
            const { mesh, size } = entry;
            const distance = mesh.getWorldPosition(position).distanceTo(eye);
            const dt = now - entry.time;
            const speed =
                dt > 0 && dt < 0.5
                    ? Math.min(
                          1400,
                          Math.max(0, (entry.distance - distance) / dt)
                      )
                    : 0;
            entry.distance = distance;
            entry.time = now;
            const px = (size * pixels) / Math.max(0.01, distance);
            entry.far = px < 86 * (entry.far ? 1.24 : 1);
            // Start before the switch. Bound prediction after a camera cut and
            // avoid repeated downloads for tiny objects that cannot yet be seen.
            const lead = Math.max(
                200,
                speed * Math.min(2.5, latency * 2 + 0.38)
            );
            const eta =
                ((size * pixels) / (86 * 1.24) + lead - distance) /
                Math.max(1, speed);
            const wanted = px >= 83 || (speed > 0 && eta >= 0);
            if (px >= 60 || wanted) entry.away = Infinity;
            else {
                entry.away = Math.min(now, entry.away);
                if (entry.detail && now - entry.away > 1.8) {
                    mesh.remove(entry.detail);
                    release(entry.detail);
                    entry.lease?.release();
                    entry.detail = null;
                }
            }
            if (!entry.detail && entry.retry <= now && wanted) {
                const priority = (entry.far ? 0 : 1000) + px + Math.min(5, eta);
                if (priority > score) {
                    pick = entry;
                    score = priority;
                }
            }
            const show = !!entry.detail && !entry.far;
            mesh.layers.mask = show ? 0 : entry.mask;
            if (entry.detail) entry.detail.visible = show;
        }
        if (!busy && pick && !disposed) void promote(pick);
    });
    const warmup = scene.userData.shadows?.aircraft;
    if (aircraft) {
        const { library, parking, gear } = aircraft;
        for (const [key, roots] of fleet.slice(1)) {
            tasks.push(
                (async () => {
                    const fallback = await read(key + '-far');
                    // On a missing far asset retain the original procedural rig.
                    if (fallback)
                        teams.push(
                            streamAircraft(
                                key,
                                roots,
                                fallback,
                                library,
                                scene.userData.gpu,
                                warmup?.enqueue
                            )
                        );
                })()
            );
        }
        for (const batch of parking) {
            teams.push(
                streamParking(
                    batch,
                    library,
                    gear[batch.type],
                    scene.userData.gpu,
                    warmup?.enqueue
                )
            );
        }
    }
    await Promise.all(tasks);
    scene.userData.prepareDetails = () => {
        camera.getWorldPosition(eye);
        const pixels = focalPixels(camera, canvas);
        frustum.setFromProjectionMatrix(
            vp.multiplyMatrices(
                camera.projectionMatrix,
                camera.matrixWorldInverse
            ),
            camera.coordinateSystem
        );
        const now = performance.now() / 1000;
        for (const team of teams) team.update(camera, frustum, pixels, now);
        for (const update of changes) update(pixels);
        warmup?.beginFrame();
    };
    scene.userData.settleAircraft = async () => {
        scene.userData.prepareDetails();
        await Promise.all(teams.map((team) => team.settle()));
    };
    scene.userData.releaseDetails = () => {
        disposed = true;
        for (const team of teams) team.dispose();
        for (const entry of landmarks) entry.lease?.release();
        for (const r of resources) r.dispose();
        resources.clear();
    };
}
