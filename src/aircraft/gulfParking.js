// Provence stand layout on the mapped apron beside 13R. Offsets are measured
// from the runway spawn, leaving the parallel taxi route unobstructed.
import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { createRenderedHeight } from '../scenery/groundDetail.js';
import { setAnchor } from '../rendering/localOrigin.js';
import { focalPixels } from '../scenery/projectedDetail.js';
import { detailLifetime } from './aircraftDetail.js';
import { parkingOrigin } from './parkingOrigin.js';
import { gulfFade } from './gulfFade.js';
import { disposeModel } from './modelResources.js';

const assets = import.meta.env.BASE_URL + 'aircraft/provence/parking/';
/** @param {import('../scenery/geography.js').Geography} world @param {number} left */
function stand(world, left) {
    const { x, z, yaw } = world.spawn,
        c = Math.cos(yaw),
        s = Math.sin(yaw);
    return { x: x - 88 * c - left * s, z: z + 88 * s - left * c, yaw };
}

/** @param {import('../scenery/geography.js').Geography} world */
export function gulfApronStart(world) {
    const p = stand(world, 90);
    return { ...p, y: world.height(p.x, p.z) + 0.5 };
}

/** Like Mehrabad, fit the pose to all three tyres. The baked Rafale wheels
 * reach -0.5 m and the stock apron surface sits just above the terrain.
 * @param {ReturnType<typeof stand>} p @param {(x:number,z:number)=>number} height @param {T.Vector3} origin */
function place(p, height, origin) {
    const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw);
    const left = height(p.x - 1.8 * c - 1.2 * s, p.z + 1.8 * s - 1.2 * c);
    const right = height(p.x - 1.8 * c + 1.2 * s, p.z + 1.8 * s + 1.2 * c);
    const back = (left + right) / 2;
    const grade = (height(p.x + 3.3 * c, p.z - 3.3 * s) - back) / 5.1;
    const y = back + 1.8 * grade + 0.535;
    const matrix = new T.Matrix4()
        .makeRotationY(p.yaw)
        .multiply(
            new T.Matrix4().makeRotationFromEuler(
                new T.Euler(Math.atan2(left - right, 2.4), 0, Math.atan(grade))
            )
        )
        .setPosition(p.x - origin.x, y - origin.y, p.z - origin.z);
    const ball = new T.Sphere(new T.Vector3(p.x, y + 1.6, p.z), 9);
    return { ...p, y, matrix, ball, px: 0, alpha: 0, gear: 1, ammo: 0 };
}

// The two Provence parking GLBs append three fixed landing gear assemblies
// to the common surface (732 indices each). Restrict the draw only for these
// known bakes. A substituted mesh must never lose arbitrary triangles.
const airframeCount = { near: 94503, far: 23040 };
const gearCount = 3 * 732;

/** Share immutable GLB buffers and give each batch an independent fade.
 * @param {T.BufferGeometry} source @param {T.MeshStandardMaterial} material @param {number} capacity */
function batch(source, material, capacity) {
    const geometry = new T.BufferGeometry();
    geometry.setIndex(source.index);
    for (const [name, attr] of Object.entries(source.attributes))
        geometry.setAttribute(name, attr);
    geometry.setAttribute(
        'aircraftDetail',
        new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
    );
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.visible = mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = !material.transparent;
    return mesh;
}

/** @typedef {Pick<NonNullable<Awaited<ReturnType<typeof import('./gulfPilot.js').loadGulfPilot>>['stores']>,'props'|'group'>} Loadout */
/** The pilot owns both GLBs. Only the instance transforms and fade materials
 * belong to this group. The station sequence matches fireFriendly().
 * @param {Loadout} loadout @param {boolean} gpu */
function patrolStores(loadout, gpu) {
    const { props, group } = loadout;
    const offsets = props.map((p) =>
        new T.Matrix4().makeTranslation(
            p.position.x,
            p.position.y,
            p.position.z
        )
    );
    const pose = new T.Matrix4();
    /** @type {ReturnType<typeof batch>[]} */
    const draws = [];
    for (const [i, source] of [group.children[0], props[0]].entries()) {
        source.traverse((o) => {
            if (!(o instanceof T.Mesh)) return;
            const material = o.material.clone();
            gulfFade(material, gpu, false);
            const mesh = batch(o.geometry, material, i ? 40 : 5);
            mesh.name = i ? 'Provence · MICA' : 'Provence · pylons';
            mesh.userData.missile = !!i;
            draws.push(mesh);
        });
    }
    return {
        draws,
        /** @param {ReturnType<typeof place>[]} stands */
        update(stands) {
            for (const mesh of draws) {
                let count = 0;
                const fade = mesh.geometry.attributes.aircraftDetail;
                for (const { matrix, alpha, ammo } of stands) {
                    if (alpha <= 0) continue;
                    if (!mesh.userData.missile) {
                        mesh.setMatrixAt(count, matrix);
                        fade.setX(count++, alpha);
                        continue;
                    }
                    for (let i = 8 - ammo; i < 8; i++) {
                        mesh.setMatrixAt(
                            count,
                            pose.multiplyMatrices(matrix, offsets[i])
                        );
                        fade.setX(count++, alpha);
                    }
                }
                mesh.count = count;
                mesh.visible = count > 0;
                if (count)
                    fade.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
            }
        },
        dispose() {
            for (const mesh of draws) {
                mesh.removeFromParent();
                mesh.geometry.dispose();
                mesh.material.dispose();
                mesh.dispose();
            }
        }
    };
}

/** One draw each for common skin, glass and the two painted surfaces.
 * Per-paint instance counts differ, so give each its own fade attribute.
 * @param {T.Group} model @param {boolean} gpu @param {boolean} far */
function instance(model, gpu, far) {
    /** @type {T.InstancedMesh<T.BufferGeometry,T.MeshStandardMaterial>[]} */
    const draws = [];
    const body = far ? airframeCount.far : airframeCount.near;
    const fold = new T.Matrix4(),
        pose = new T.Matrix4();
    /** @type {T.InstancedMesh|undefined} */
    let wheels;
    let textureMiB = 0,
        geometryMiB = 0;
    const buffers = new Set();
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const material = o.material;
        const source = o.geometry;
        for (const attr of Object.values(source.attributes))
            buffers.add(attr.array);
        if (source.index) buffers.add(source.index.array);
        if (material.map) {
            material.map.anisotropy = 4;
            const { width, height } = material.map.image;
            textureMiB += (width * height * 4 * 4) / 3 / 1048576;
        }
        gulfFade(material, gpu, far);
        if (material.transparent) material.depthWrite = false;
        const draw = batch(source, material, 5);
        draw.name =
            'Provence · ' + material.name + (far ? ' · distant' : ' · detail');
        draws.push(draw);
        // A single extra batch per level during taxi. Reuse the common skin
        // buffers, so moving a jet off the ground adds no model or texture.
        if (
            material.name === 'common' &&
            source.index?.count === body + gearCount
        ) {
            const assembly = batch(source, material, 5);
            assembly.geometry.setDrawRange(body, gearCount);
            assembly.name = draw.name + ' · gear';
            wheels = assembly;
            draws.push(assembly);
        }
    });
    for (const b of buffers) geometryMiB += b.byteLength / 1048576;
    return {
        draws,
        geometryMiB,
        textureMiB,
        /** @param {(ReturnType<typeof place>&{paint:string})[]} stands @param {boolean} airborne */
        update(stands, airborne) {
            for (const mesh of draws) {
                let count = 0;
                const fade = mesh.geometry.attributes.aircraftDetail;
                const label = mesh.material.name;
                if (
                    mesh !== wheels &&
                    label === 'common' &&
                    mesh.geometry.index?.count === body + gearCount
                )
                    mesh.geometry.setDrawRange(
                        0,
                        airborne ? body : body + gearCount
                    );
                for (const { paint, px, alpha, matrix, gear } of stands) {
                    if (px < 1.5 || (far ? alpha >= 1 : alpha <= 0)) continue;
                    if (
                        (label === 'a' || label === 'b') &&
                        label.toUpperCase() !== paint
                    )
                        continue;
                    if (mesh === wheels) {
                        if (!airborne || gear <= 0.001) continue;
                        // Fold each assembly into its own wheel well datum.
                        fold.makeScale(1, gear, 1).setPosition(
                            0,
                            1.05 * (1 - gear),
                            0
                        );
                        mesh.setMatrixAt(
                            count,
                            pose.multiplyMatrices(matrix, fold)
                        );
                    } else mesh.setMatrixAt(count, matrix);
                    fade.setX(
                        count++,
                        far
                            ? Math.max(
                                  alpha,
                                  1 - T.MathUtils.smoothstep(px, 1.5, 5)
                              )
                            : alpha
                    );
                }
                mesh.count = count;
                mesh.visible = count > 0;
                if (count)
                    fade.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
            }
        },
        dispose() {
            for (const mesh of draws) {
                mesh.removeFromParent();
                mesh.geometry.dispose();
                mesh.dispose();
            }
            disposeModel(model);
        }
    };
}

/** @param {import('../scenery/geography.js').Geography} world
 * @param {T.PerspectiveCamera} camera @param {T.Scene} scene
 * @param {HTMLCanvasElement} canvas */
export function createGulfParking(world, camera, scene, canvas) {
    const group = new T.Group();
    group.name = 'EC 1/7 Provence · static row';
    const spots = ['A', 'B', 'A', 'B', 'A'].map((paint, i) => ({
        ...stand(world, 110 + i * 20),
        paint,
        apron: 'w990491629-0',
        radius: 8.5
    }));
    const height = createRenderedHeight(world);
    group.position.copy(parkingOrigin(spots, height));
    const stands = spots.map((p) => ({
        ...place(p, height, group.position),
        paint: p.paint
    }));
    const orientation = new T.Euler(),
        vp = new T.Matrix4(),
        frustum = new T.Frustum();
    /** @type {readonly import('../intercept/types').Friendly[]|undefined} */
    let patrol;
    /** @type {ReturnType<typeof patrolStores>|undefined} */
    let stores;
    let dead = false,
        loads = 0,
        releases = 0,
        ready = 0;
    /** @type {ReturnType<typeof instance>|undefined} */
    let proxy;
    /** @type {ReturnType<typeof instance>|undefined} */
    let high;
    const gpu = scene.userData.gpu;
    const distant = loadModel(assets + 'far.glb')
        .then(({ scene: model }) => {
            if (dead) return disposeModel(model);
            proxy = instance(model, gpu, true);
            group.add(...proxy.draws);
        })
        .catch((error) => console.warn('Missing Provence proxy', error));
    const life = detailLifetime(async (wanted) => {
        const { scene: model } = await loadModel(assets + 'near.glb');
        if (!wanted())
            return {
                release() {
                    disposeModel(model);
                }
            };
        const detail = instance(model, gpu, false);
        group.add(...detail.draws);
        high = detail;
        loads++;
        return {
            preparation: scene.userData.shadows?.aircraft?.enqueue(
                stores ? detail.draws.concat(stores.draws) : detail.draws
            ),
            release() {
                detail.dispose();
                high = undefined;
                releases++;
            }
        };
    });
    return {
        group,
        spots,
        batches: [],
        /** Replace the static row with the five simulated L16 participants.
         * The producer keeps this array live across retries.
         * @param {readonly import('../intercept/types').Friendly[]} friends @param {Loadout|null} [loadout] */
        patrol(friends, loadout) {
            if (loadout && !stores) {
                stores = patrolStores(loadout, gpu);
                group.add(...stores.draws);
            }
            patrol = friends;
            group.name = 'EC 1/7 Provence · patrol';
            spots.length = 0;
        },
        update() {
            if (dead) return;
            camera.updateMatrixWorld();
            const focal = focalPixels(camera, canvas);
            frustum.setFromProjectionMatrix(
                vp.multiplyMatrices(
                    camera.projectionMatrix,
                    camera.matrixWorldInverse
                ),
                camera.coordinateSystem
            );
            let peak = 0;
            if (patrol) setAnchor(group.position, camera.position);
            for (let i = 0; i < stands.length; i++) {
                const p = stands[i];
                if (patrol) {
                    const id = 'P' + (i + 1);
                    const jet = patrol.find(
                        (j) => j.id === id && j.kind === 'fighter'
                    );
                    if (!jet) {
                        p.px = 0;
                        continue;
                    }
                    // Report positions refer to the centre, not the GLB's wheel datum.
                    p.x = jet.x;
                    p.y = jet.y - 1.6;
                    p.z = jet.z;
                    p.yaw = jet.yaw;
                    p.gear = jet.gear ?? 0;
                    p.ammo = jet.ammo ?? 8;
                    p.ball.center.copy(jet);
                    const origin = group.position;
                    p.matrix
                        .makeRotationFromEuler(
                            orientation.set(
                                jet.roll ?? 0,
                                p.yaw,
                                jet.pitch ?? 0,
                                'YZX'
                            )
                        )
                        .setPosition(
                            p.x - origin.x,
                            p.y - origin.y,
                            p.z - origin.z
                        );
                }
                p.px = frustum.intersectsSphere(p.ball)
                    ? (15.3 * focal) /
                      Math.max(1, camera.position.distanceTo(p.ball.center))
                    : 0;
                peak = Math.max(peak, p.px);
            }
            ready = life.update(peak, performance.now() / 1000);
            for (const p of stands)
                p.alpha = ready * T.MathUtils.smoothstep(p.px, 32, 55);
            proxy?.update(stands, !!patrol);
            high?.update(stands, !!patrol);
            stores?.update(stands);
        },
        async settle() {
            await Promise.all([distant, life.settle()]);
        },
        stats() {
            const levels = [proxy, high];
            const active = levels
                .flatMap((level) => level?.draws ?? [])
                .concat(stores?.draws ?? [])
                .filter((draw) => draw.visible);
            const visible = stands.filter((s) => s.px >= 1.5);
            return {
                stands: stands.map(({ x, y, z, yaw, paint, px, alpha }) => ({
                    x,
                    y,
                    z,
                    yaw,
                    paint,
                    px,
                    alpha
                })),
                loads,
                releases,
                ready,
                draws: active.length,
                visible: visible.length,
                near: high ? visible.filter((p) => p.alpha > 0).length : 0,
                far: proxy ? visible.filter((p) => p.alpha < 1).length : 0,
                textureMiB: levels.reduce(
                    (sum, o) => sum + (o?.textureMiB ?? 0),
                    0
                ),
                geometryMiB: levels.reduce(
                    (sum, o) => sum + (o?.geometryMiB ?? 0),
                    0
                ),
                triangles: active.reduce(
                    (sum, o) =>
                        sum +
                        (Math.min(
                            o.geometry.index?.count ?? 0,
                            o.geometry.drawRange.count
                        ) /
                            3) *
                            o.count,
                    0
                )
            };
        },
        dispose() {
            dead = true;
            life.dispose();
            stores?.dispose();
            proxy?.dispose();
            proxy = undefined;
        }
    };
}
