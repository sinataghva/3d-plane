import * as T from 'three';

// Do not start a second scene render for a glancing sample where the
// altitude and water footprint leave only a few percent of reflection.
const MIN_WEIGHT = 0.08;
// Leave room for the main view and an indivisible shader build that can
// overrun the budget. The mirror only spends this on newly visible draws.
const WARMUP_MS = 3;

// Reproject the existing textures between draws. Changing the mobile tier
// can then save whole scene passes without reallocating either mirror.
/** @param {T.Scene} scene */
export function reflectionIntervalScale(scene) {
    if (!scene.userData.mobileDisplay) return 1;
    const tier = scene.userData.tier;
    return tier === 'standard' ? 1.8 : tier === 'high' ? 1.35 : 1;
}

/** Sample the visible water footprint in screen space, independent of the
 * source region. Favor the closest surface when lakes differ in elevation.
 * @param {T.PerspectiveCamera} camera
 * @param {Pick<import('../scenery/geography.js').Geography,'height'|'obstacle'>} world */
export function visibleWater(camera, world) {
    const p = camera.position;
    const ground = world.height(p.x, p.z);
    if (p.y - ground > 255) return null;
    const direction = new T.Vector3();
    let hits = 0,
        nearest = Infinity,
        plane = 0;
    for (const y of [-0.7, -0.3, 0.12])
        for (const x of [-0.64, 0, 0.64]) {
            direction.set(x, y, 0.5).unproject(camera).sub(p).normalize();
            if (direction.y >= -0.025) continue;
            let h = ground;
            for (let i = 0; i < 2; i++) {
                const d = (h - p.y) / direction.y;
                if (d <= 0 || d > 1250) break;
                const a = p.x + direction.x * d,
                    b = p.z + direction.z * d;
                h = world.height(a, b);
                if (i === 1 && world.obstacle(a, b, h - 0.5) === 'water') {
                    hits++;
                    if (d < nearest) {
                        nearest = d;
                        plane = h;
                    }
                }
            }
        }
    if (!hits || p.y <= plane) return null;
    return {
        level: plane,
        weight:
            T.MathUtils.smoothstep(hits, 0, 3) *
            (1 - T.MathUtils.smoothstep(p.y - plane, 105, 235))
    };
}

/** One bounded, reprojected reflection. The sky and the independently
 * rendered aircraft remain available even when the shore pass is idle.
 * @param {T.Scene} scene @param {T.WebGLRenderer} renderer
 * @param {T.PerspectiveCamera} camera @param {T.Object3D} aircraft
 * @param {import('../scenery/geography.js').Geography} world */
export function shoreReflection(scene, renderer, camera, aircraft, world) {
    const width =
        !scene.userData.mobileDisplay && renderer.domElement.width <= 950
            ? 256
            : 352;
    const target = new T.WebGLRenderTarget(width, (width * 9) / 16, {
        type: T.HalfFloatType
    });
    const eye = new T.PerspectiveCamera(),
        toward = new T.Vector3();
    const uniforms = {
        map: target.texture,
        projection: { value: new T.Matrix4() },
        gain: { value: 0 },
        level: { value: 0 }
    };
    let scan = -Infinity,
        last = -Infinity,
        previous = -Infinity,
        average = 16;
    /** @type {ReturnType<typeof visibleWater>} */
    let water = null;
    // Three builds new WebGPU materials synchronously on the first mirror
    // pass. Keep incomplete passes hidden while the programs enter the cache.
    const warmup = { remaining: 0, deferred: false, charged: new WeakSet() };
    let ready = false,
        retryAt = -Infinity;
    // As in aircraftWarmup, request asynchronous pipeline creation for
    // hidden draws only. The mirror has a separate target and shader layout.
    const pipelines = /** @type {any} */ (renderer)._pipelines;
    function drawMirror() {
        if (ready || !pipelines) return renderer.render(scene, eye);
        const update = pipelines.updateForRender;
        try {
            pipelines.updateForRender = (/** @type {any} */ record) => {
                if (record.camera !== eye)
                    return update.call(pipelines, record);
                pipelines.getForRender(record, []);
                if (!pipelines.isReady(record)) warmup.deferred = true;
            };
            renderer.render(scene, eye);
        } finally {
            pipelines.updateForRender = update;
        }
    }
    const position = new T.Vector3(),
        pose = new T.Quaternion();
    /** @type {T.Object3D[]} */
    const hidden = [];
    function render(level = 0) {
        eye.copy(camera, false);
        eye.userData.shorePass = true;
        if (!ready) {
            warmup.remaining = WARMUP_MS;
            warmup.deferred = false;
            eye.userData.shoreWarmup = warmup;
        }
        camera.getWorldDirection(toward);
        toward.y *= -1;
        eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        eye.up.y *= -1;
        eye.position.y = 2 * level - camera.position.y;
        eye.lookAt(toward.add(eye.position));
        eye.fov = Math.min(145, camera.fov * 1.12);
        eye.updateProjectionMatrix();
        eye.updateMatrixWorld();
        uniforms.projection.value.multiplyMatrices(
            eye.projectionMatrix,
            eye.matrixWorldInverse
        );
        uniforms.level.value = level;
        const active = renderer.getRenderTarget();
        try {
            scene.traverseVisible((o) => {
                if (
                    o === aircraft ||
                    o.userData.skipShore ||
                    o.name === 'Regional wind-driven clouds' ||
                    (o instanceof T.Mesh && o.material?.userData.water)
                ) {
                    o.visible = false;
                    hidden.push(o);
                }
            });
            renderer.setRenderTarget(target);
            drawMirror();
        } finally {
            renderer.setRenderTarget(active);
            for (const o of hidden) o.visible = true;
            hidden.length = 0;
        }
    }
    return {
        uniforms,
        prepare() {
            renderer.initRenderTarget(target);
        },
        update() {
            const now = performance.now();
            const dt = Math.min(60, now - previous);
            previous = now;
            average += (dt - average) * 0.05;
            camera.updateMatrixWorld();
            const turn = pose.angleTo(camera.quaternion),
                step = position.distanceTo(camera.position);
            // A cut to a distant follow camera (or back to the aircraft)
            // can project a rectangle of the previous view onto the water.
            // Discard its contribution immediately without forcing a draw.
            const cut = step >= 180 || turn >= 0.6;
            if (cut) uniforms.gain.value = 0;
            if (
                now - scan > 110 ||
                ((turn > 0.21 || step > 35) && now - scan > 45)
            ) {
                scan = now;
                water = visibleWater(camera, world);
            }
            const weight = water?.weight ?? 0;
            const strength =
                weight *
                T.MathUtils.smoothstep(weight, MIN_WEIGHT, MIN_WEIGHT * 2) *
                (1 - T.MathUtils.smoothstep(average, 22, 36));
            if (water && strength > 0) {
                // Preserve a frame budget even during large turns. Slow movement
                // reuses the previous image longer. Its matrix stays paired with it.
                const moving = turn > 0.037 || step > 2.5;
                const base = (moving ? 52 : 96) * Math.max(1, average / 15);
                // Leave one slow frame before the 250 ms stale-image cutoff.
                const interval = Math.max(
                    base,
                    Math.min(210, base * reflectionIntervalScale(scene))
                );
                if (now - last >= interval && now >= retryAt) {
                    if (
                        now - last > 300 ||
                        Math.abs(uniforms.level.value - water.level) > 5
                    )
                        uniforms.gain.value = 0;
                    render(water.level);
                    if (warmup.deferred) {
                        // A wider view can reveal several batches together.
                        // Space out partial passes instead of repeating all
                        // prior mirror draws on successive animation frames.
                        if (pipelines) retryAt = now + 85;
                        return;
                    }
                    ready = true;
                    position.copy(camera.position);
                    pose.copy(camera.quaternion);
                    last = now;
                }
            }
            const visible = (now - last < 250 && !cut) || last === now;
            uniforms.gain.value +=
                ((visible ? strength : 0) - uniforms.gain.value) *
                (1 - Math.exp(-dt / 145));
        },
        dispose() {
            target.dispose();
        }
    };
}
