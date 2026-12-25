// Three r184's compileAsync bypasses setRenderObjectFunction. Submit the real
// zero-coverage panels through that hook instead, in the main view's lighting
// and render target. Keep the distant mesh intact until every pipeline is ready.
/** @param {any} renderer */
export function aircraftWarmup(renderer) {
    const pipelines = renderer._pipelines;
    /** @type {Map<import('three').Mesh[],number>} */
    const queue = new Map();
    let frame = 0;
    let armed = false;
    return {
        /** @param {import('three').Mesh[]} meshes */
        enqueue(meshes) {
            const remaining = meshes.slice();
            // The model was just decoded and baked between animation callbacks.
            // Leave that interval free of shader setup and buffer uploads.
            queue.set(remaining, frame + 2);
            return {
                ready: () => !queue.has(remaining),
                cancel: () => queue.delete(remaining)
            };
        },
        beginFrame() {
            frame++;
            armed = queue.size > 0;
        },
        get armed() {
            return armed;
        },
        /** @param {(mesh:import('three').Mesh)=>void} submit */
        run(submit) {
            armed = false;
            const deadline = performance.now() + 3;
            const update = pipelines.updateForRender;
            let ready;
            // Request Three's asynchronous WebGPU path only for these draws.
            // A pipeline may be shared or still compiling from a previous frame.
            pipelines.updateForRender = (/** @type {any} */ record) => {
                if (!record.material.userData.aircraftFade)
                    return update.call(pipelines, record);
                pipelines.getForRender(record, []);
                if (!pipelines.isReady(record)) ready = false;
            };
            try {
                for (const [batch, first] of queue) {
                    if (frame < first) break;
                    const count = batch.length;
                    for (let i = 0; i < count; i++) {
                        const mesh = /** @type {import('three').Mesh} */ (
                            batch.shift()
                        );
                        ready = true;
                        submit(mesh);
                        if (!ready) batch.push(mesh);
                        if (performance.now() >= deadline) break;
                    }
                    if (!batch.length) queue.delete(batch);
                    if (performance.now() >= deadline) break;
                }
            } finally {
                pipelines.updateForRender = update;
            }
        }
    };
}
