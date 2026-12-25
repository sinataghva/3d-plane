import * as T from 'three';

/** @typedef {ReturnType<typeof import('../rendering/aircraftWarmup.js').aircraftWarmup>['enqueue']} PrepareAircraft */
/** @typedef {{release:()=>void, preparation?:ReturnType<PrepareAircraft>}} DetailLease */

/** Prefetch before detail resolves. Keep one shared asset through brief
 * camera cuts and give every aircraft its own projected-size transition.
 * @param {(stillWanted:()=>boolean)=>Promise<DetailLease>} acquire */
export function detailLifetime(acquire) {
    let dead = false,
        wanted = false,
        away = Infinity,
        retry = 0,
        arrival = Infinity;
    /** @type {DetailLease|undefined} */
    let asset;
    /** @type {Promise<void>|undefined} */
    let pending;
    function drop() {
        asset?.preparation?.cancel();
        asset?.release();
        asset = undefined;
        arrival = Infinity;
    }
    return {
        /** @param {number} pixels @param {number} now */
        update(pixels, now) {
            if (dead) return 0;
            if (pixels >= 15) away = Infinity;
            else away = Math.min(away, now);
            wanted = now - away < 3;
            if (!wanted) drop();
            if (pixels >= 24 && !asset && !pending && now >= retry) {
                pending = acquire(() => !dead && wanted)
                    .then((handle) => {
                        if (dead || !wanted) {
                            handle.preparation?.cancel();
                            handle.release();
                        } else asset = handle;
                    })
                    .catch((error) => {
                        retry = performance.now() / 1000 + 12;
                        console.warn('Keeping distant aircraft mesh', error);
                    })
                    .finally(() => {
                        pending = undefined;
                    });
            }
            if (!asset || (asset.preparation && !asset.preparation.ready()))
                return 0;
            arrival = Math.min(arrival, now);
            return T.MathUtils.smoothstep(now - arrival, 0, 0.26);
        },
        // Static captures have no subsequent animation frames to finish a fade.
        async settle() {
            await pending;
            asset?.preparation?.cancel();
            if (asset) arrival = -Infinity;
        },
        dispose() {
            dead = true;
            drop();
        }
    };
}

/** @param {T.Object3D} root @param {T.Group} far @param {string} key */
function prepareRig(root, far, key) {
    const low = far.clone();
    if (key === 'atlas') low.rotation.y = -Math.PI / 2;
    /** @type {Map<string,{joint:T.Object3D,inverse:T.Matrix4}>} */
    const joints = new Map();
    const hidden = new T.MeshBasicMaterial({ visible: false });
    if (root instanceof T.Mesh) root.material = hidden;
    for (const obj of [...root.children]) {
        if (obj.userData.originalSkin) root.remove(obj);
        const name =
            obj.userData.engineJoint || (obj.userData.f5Control && obj.name);
        if (!name) continue;
        obj.clear();
        if (obj instanceof T.Mesh) obj.material = hidden;
        obj.updateMatrix();
        joints.set(name, { joint: obj, inverse: obj.matrix.clone().invert() });
    }
    root.add(low);
    const change = { value: 0 };
    /** @type {T.Mesh<T.BufferGeometry,T.Material>[]} */
    const panels = [];
    low.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.material = o.material.clone();
        o.material.userData.aircraftFade = { change, far: true };
    });
    function clear() {
        for (const mesh of panels) {
            mesh.removeFromParent();
            mesh.material.dispose();
        }
        panels.length = 0;
        low.visible = true;
        change.value = 0;
    }
    return {
        root,
        panels,
        px: 0,
        clear,
        /** @param {T.Group} model */
        install(model) {
            // Bind against the resting hinge, even when a propeller or
            // control surface is moving as the asynchronous load finishes.
            model.updateMatrixWorld(true);
            const axis = new T.Matrix4().makeRotationY(
                key === 'atlas' ? -Math.PI / 2 : 0
            );
            model.traverse((o) => {
                if (!(o instanceof T.Mesh)) return;
                const name = o.userData.joint;
                const hinge = joints.get(name);
                if (
                    o.userData.airframe !== key ||
                    (!hinge && name !== 'Hull' && name !== 'Cockpit')
                )
                    throw Error('Missing aircraft hinge ' + name);
                const mesh = o.clone(false);
                mesh.material = o.material.clone();
                mesh.material.userData.aircraftFade = { change, far: false };
                mesh.castShadow = mesh.receiveShadow =
                    !mesh.material.transparent;
                if (mesh.material.transparent) mesh.material.depthWrite = false;
                const matrix = new T.Matrix4().multiplyMatrices(
                    axis,
                    o.matrixWorld
                );
                if (hinge) matrix.premultiply(hinge.inverse);
                matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
                mesh.visible = false;
                panels.push(mesh);
                (hinge?.joint ?? root).add(mesh);
            });
        },
        /** @param {number} fraction */
        show(fraction) {
            change.value = fraction;
            low.visible = fraction < 1;
            for (const m of panels) m.visible = fraction > 0;
        },
        dispose() {
            clear();
            low.removeFromParent();
            low.traverse((o) => {
                if (o instanceof T.Mesh) o.material.dispose();
            });
            hidden.dispose();
        }
    };
}

/** @param {string} key @param {T.Object3D[]} roots @param {T.Group} far
 * @param {import('./fleet.js').AircraftLibrary} library @param {boolean} gpu @param {PrepareAircraft} [prepare] */
export function streamAircraft(key, roots, far, library, gpu, prepare) {
    const rigs = roots.map((r) => prepareRig(r, far, key));
    const radius = key === 'atlas' ? 21 : 7;
    const eye = new T.Vector3(),
        sphere = new T.Sphere(new T.Vector3(), radius);
    const life = detailLifetime(async (stillWanted) => {
        const handle = await library.acquire(key);
        if (!stillWanted()) return handle;
        function release() {
            for (const rig of rigs) rig.clear();
            handle.release();
        }
        try {
            for (const rig of rigs) rig.install(handle.model);
            return {
                release,
                preparation: prepare?.(rigs.flatMap((rig) => rig.panels))
            };
        } catch (e) {
            release();
            throw e;
        }
    });
    return {
        /** @param {T.PerspectiveCamera} camera @param {T.Frustum} frustum @param {number} focal @param {number} now */
        update(camera, frustum, focal, now) {
            camera.getWorldPosition(eye);
            let peak = 0;
            for (const rig of rigs) {
                rig.root.getWorldPosition(sphere.center);
                rig.px =
                    (2 * radius * focal) /
                    Math.max(1, sphere.center.distanceTo(eye));
                if (frustum.intersectsSphere(sphere))
                    peak = Math.max(peak, rig.px);
            }
            const ready = life.update(peak, now);
            for (const rig of rigs) {
                const amount = ready * T.MathUtils.smoothstep(rig.px, 44, 80);
                rig.show(gpu ? amount : Number(amount >= 0.5));
            }
        },
        settle: life.settle,
        dispose() {
            life.dispose();
            for (const rig of rigs) rig.dispose();
        }
    };
}
