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

/** Both Shahed exports have a starboard wing section between 0.75 and
 * 1 metre. Pinch its two skins onto the same torn edge and remove the tip.
 * @param {T.BufferGeometry} source */
function damagedWing(source) {
    const geometry = source.clone();
    const { position, color } = geometry.attributes;
    const index = geometry.index;
    if (!index || !color) return geometry;
    let end = 0;
    for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i),
            b = index.getX(i + 1),
            c = index.getX(i + 2);
        if (Math.max(position.getZ(a), position.getZ(b), position.getZ(c)) > 1)
            continue;
        index.setXYZ(end, a, b, c);
        end += 3;
    }
    geometry.setDrawRange(0, end);
    for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i);
        if (z <= 0.22 || z > 1) continue;
        const x = position.getX(i);
        const tear = Math.sin(37 * x) * Math.cos(9 * x);
        if (z > 0.75)
            position.setXYZ(i, x, 0.052 * Math.sin(23 * x), 0.82 + 0.1 * tear);
        const soot = 1 - 0.98 * fade(z + tear * 0.09, 0.3, 0.73);
        color.setXYZ(
            i,
            color.getX(i) * soot,
            color.getY(i) * soot,
            color.getZ(i) * soot
        );
    }
    return geometry;
}

/** @param {T.Group} root @param {T.Object3D} model @param {boolean} gpu
 * @param {'full'|'compact'|'mica'} level */
function batch(root, model, gpu, level, damaged = false) {
    const missile = level === 'mica';
    const spin = new T.Matrix4(),
        matrix = new T.Matrix4();
    /** @type {{mesh:T.InstancedMesh,hub:T.Matrix4|null}[]} */
    const parts = [];
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        // The rotor tears away. The wreck shares the intact material and
        // its LOD mask, but owns its cut geometry and instance attributes.
        if (damaged && o.userData.joint === 'propeller') return;
        const geometry = damaged ? damagedWing(o.geometry) : o.geometry;
        // The airborne missiles borrow the player's geometry and finish.
        // Never set fade attributes or dispose those shared resources.
        if (!missile) {
            geometry.setAttribute(
                'aircraftDetail',
                new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
            );
            if (!damaged) gulfFade(o.material, gpu, level === 'compact');
        }
        const mesh = new T.InstancedMesh(geometry, o.material, capacity);
        mesh.name = (damaged ? 'wreck · ' : '') + level + ' · ' + o.name;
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
            for (const { mesh } of parts) {
                if (damaged) mesh.geometry.dispose();
                mesh.dispose();
            }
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
    const brokenFar = far && batch(root, far, gpu, 'compact', true);
    const brokenNear = near && batch(root, near, gpu, 'full', true);
    const model = mounts[0] ?? backup;
    const mica = model && batch(root, model, gpu, 'mica');
    const batches = [full, compact, brokenNear, brokenFar, mica];
    scene.add(root);
    const fx = createSalvos(scene, camera);
    const frustum = new T.Frustum(),
        ball = new T.Sphere(new T.Vector3(), 1.9);
    const pose = new T.Matrix4(),
        vp = new T.Matrix4(),
        orientation = new T.Euler(0, 0, 0, 'YZX');
    let drones = 0,
        wrecks = 0,
        disposed = false;
    function publish() {
        for (const part of batches) part?.publish();
    }
    function reset() {
        drones = wrecks = 0;
        for (const m of mounts) if (m) m.visible = true;
        publish();
        fx.reset();
    }
    /** @param {import('./types').Drone | import('./types').Wreck} d
     * @param {number} focal @param {number} time */
    function drawDrone(d, focal, time) {
        const damaged = 'landed' in d;
        if (
            damaged ? d.landed >= 0 || wrecks === capacity : drones === capacity
        )
            return;
        ball.center.copy(d);
        if (!frustum.intersectsSphere(ball)) return;
        const pixels =
            (3.5 * focal) /
            Math.max(1, camera.position.distanceTo(ball.center));
        if (pixels <= 1) return;
        const mix = !full ? 0 : !compact ? 1 : fade(pixels, 44, 80);
        let angle = 0;
        if (damaged) {
            pose.makeRotationFromEuler(orientation.set(d.roll, d.yaw, d.pitch));
            wrecks++;
        } else {
            angle = (time * 3.25 + d.id * 0.618) * Math.PI * 2;
            pose.makeRotationY(d.yaw);
            drones++;
        }
        const origin = root.position;
        pose.setPosition(d.x - origin.x, d.y - origin.y, d.z - origin.z);
        if (mix < 1)
            (damaged ? brokenFar : compact)?.add(
                pose,
                Math.max(mix, 1 - fade(pixels, 1, 2)),
                angle
            );
        if (mix > 0)
            (damaged ? brokenNear : full)?.add(
                pose,
                compact ? mix : fade(pixels, 1, 2),
                angle
            );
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
            drones = wrecks = 0;
            for (const d of game.drones) drawDrone(d, focal, game.time);
            if (game.wrecks)
                for (const w of game.wrecks) drawDrone(w, focal, game.time);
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
            for (const part of batches) part?.add(pose);
            publish();
            fx.warm();
        },
        reset,
        stats: () => ({
            mounted: mounts.filter((m) => m?.visible).length,
            drones,
            wrecks,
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
            for (const part of batches) part?.dispose();
            fx.dispose();
        }
    };
}
