import { setAnchor } from '../rendering/localOrigin.js';
import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { gulfFade } from '../aircraft/gulfFade.js';
import { disposeModel } from '../aircraft/modelResources.js';
import { focalPixels } from '../scenery/projectedDetail.js';
import { createSalvos } from './salvos.js';
import { MAX_DRONES as capacity } from './waves.js';

const assets = import.meta.env.BASE_URL + 'aircraft/provence/';
const fade = T.MathUtils.smoothstep;

/** @param {T.Group} root @param {T.Object3D} model @param {boolean} gpu
 * @param {'full'|'compact'|'mica'} level */
function batch(root, model, gpu, level) {
    const missile = level === 'mica';
    const spin = new T.Matrix4(),
        matrix = new T.Matrix4();
    /** @type {{mesh:T.InstancedMesh,hub:T.Matrix4|null}[]} */
    const parts = [];
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        // The airborne missiles borrow the player's geometry and finish.
        // Never set fade attributes or dispose those shared resources.
        if (!missile) {
            o.geometry.setAttribute(
                'aircraftDetail',
                new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
            );
            gulfFade(o.material, gpu, level === 'compact');
        }
        const mesh = new T.InstancedMesh(o.geometry, o.material, capacity);
        mesh.name = level + ' · ' + o.name;
        mesh.frustumCulled = mesh.visible = false;
        mesh.receiveShadow = true;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        root.add(mesh);
        o.updateMatrix();
        parts.push({
            mesh,
            hub: o.userData.joint === 'propeller' ? o.matrix.clone() : null
        });
    });
    let count = 0;
    return {
        /** @param {T.Matrix4} pose @param {number} [blend] @param {number} [angle] */
        add(pose, blend = 0, angle = 0) {
            if (count === capacity) return;
            for (const { mesh, hub } of parts) {
                if (hub)
                    matrix
                        .multiplyMatrices(pose, hub)
                        .multiply(spin.makeRotationX(angle));
                mesh.setMatrixAt(count, hub ? matrix : pose);
                if (!missile)
                    mesh.geometry.attributes.aircraftDetail.setX(count, blend);
            }
            count++;
        },
        publish() {
            for (const { mesh } of parts) {
                mesh.visible = count > 0;
                mesh.count = count;
                if (count) {
                    mesh.instanceMatrix.needsUpdate = true;
                    if (!missile)
                        mesh.geometry.attributes.aircraftDetail.needsUpdate = true;
                }
            }
            count = 0;
        },
        count: () => parts[0]?.mesh.count ?? 0,
        dispose() {
            for (const { mesh } of parts) mesh.dispose();
        }
    };
}

/** @param {T.Scene} scene @param {T.PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas @param {T.Object3D} airplane */
export async function createActors(scene, camera, canvas, airplane) {
    const root = new T.Group();
    root.name = 'Gulf · arcade flight';
    const gpu = scene.userData.gpu;
    const mounts = Array.from({ length: 8 }, (_, i) =>
        airplane.getObjectByName('MICA ' + (i + 1))
    );
    /** @param {string} key */
    async function read(key) {
        try {
            return (await loadModel(assets + key + '.glb')).scene;
        } catch (error) {
            console.warn('Missing intercept asset ' + key, error);
        }
    }
    const [far, near, backup] = await Promise.all([
        read('shahed/compact'),
        read('shahed/full'),
        mounts[0] ? null : read('mica/compact')
    ]);
    if (!(near || far)) {
        if (backup) disposeModel(backup);
        throw Error('No drone model available');
    }
    const compact = far && batch(root, far, gpu, 'compact');
    const full = near && batch(root, near, gpu, 'full');
    const model = mounts[0] ?? backup;
    const mica = model && batch(root, model, gpu, 'mica');
    scene.add(root);
    const fx = createSalvos(scene, camera);
    const frustum = new T.Frustum(),
        ball = new T.Sphere(new T.Vector3(), 1.9);
    const pose = new T.Matrix4(),
        vp = new T.Matrix4(),
        orientation = new T.Euler(0, 0, 0, 'YZX');
    let drones = 0,
        disposed = false;
    function publish() {
        full?.publish();
        compact?.publish();
        mica?.publish();
    }
    function reset() {
        drones = 0;
        for (const m of mounts) if (m) m.visible = true;
        publish();
        fx.reset();
    }
    reset();
    return {
        /** @param {import('./types').Game} game */
        update(game) {
            if (disposed) return;
            for (let i = 0; i < mounts.length; i++) {
                const m = mounts[i];
                if (m) m.visible = i >= mounts.length - game.ammo;
            }
            camera.updateMatrixWorld();
            const focal = focalPixels(camera, canvas);
            const origin = root.position;
            setAnchor(origin, camera.position);
            frustum.setFromProjectionMatrix(
                vp.multiplyMatrices(
                    camera.projectionMatrix,
                    camera.matrixWorldInverse
                ),
                camera.coordinateSystem
            );
            drones = 0;
            for (const d of game.drones) {
                ball.center.copy(d);
                if (!frustum.intersectsSphere(ball)) continue;
                const pixels =
                    (3.5 * focal) /
                    Math.max(1, camera.position.distanceTo(ball.center));
                if (pixels <= 1 || drones === capacity) continue;
                const mix = !full ? 0 : !compact ? 1 : fade(pixels, 44, 80);
                const angle = (game.time * 3.25 + d.id * 0.618) * Math.PI * 2;
                pose.makeRotationY(d.yaw).setPosition(
                    d.x - origin.x,
                    d.y - origin.y,
                    d.z - origin.z
                );
                if (mix < 1)
                    compact?.add(
                        pose,
                        Math.max(mix, 1 - fade(pixels, 1, 2)),
                        angle
                    );
                if (mix > 0)
                    full?.add(pose, compact ? mix : fade(pixels, 1, 2), angle);
                drones++;
            }
            for (const s of game.shots) {
                ball.center.copy(s);
                if (
                    !frustum.intersectsSphere(ball) ||
                    camera.position.distanceTo(ball.center) > 3.1 * focal
                )
                    continue;
                mica?.add(
                    pose
                        .makeRotationFromEuler(
                            orientation.set(s.roll, s.yaw, s.pitch)
                        )
                        .setPosition(
                            s.x - origin.x,
                            s.y - origin.y,
                            s.z - origin.z
                        )
                );
            }
            publish();
            fx.update(game, focal);
        },
        // Submit one clipped instance of each material on the loading frame.
        // These batches bypass frustum culling. Updating them next frame clears
        // all draw counts without allocating or retaining temporary objects.
        warm() {
            pose.makeTranslation(0, -1000000, 0);
            full?.add(pose);
            compact?.add(pose);
            mica?.add(pose);
            publish();
            fx.warm();
        },
        reset,
        stats: () => ({
            mounted: mounts.filter((m) => m?.visible).length,
            drones,
            full: full?.count() ?? 0,
            compact: compact?.count() ?? 0,
            shots: mica?.count() ?? 0,
            calls:
                root.children.filter((child) => child.visible).length +
                fx.calls(),
            ...fx.stats()
        }),
        dispose() {
            if (disposed) return;
            disposed = true;
            reset();
            root.removeFromParent();
            // Release owned geometry before detaching WebGPU draw listeners.
            for (const model of [near, far, backup])
                if (model) disposeModel(model);
            full?.dispose();
            compact?.dispose();
            mica?.dispose();
            fx.dispose();
        }
    };
}
