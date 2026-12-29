import { test, expect } from '@playwright/test';
import { requireWebGPU } from './quality.js';

// Use the actual flight renderer and shadow path. The whole scene translates
// together. Pixel differences must not grow with distance from chart zero.
for (const gpu of [false, true]) {
    test(`translated meshes, instances and sun shadows stay aligned on ${gpu ? 'WebGPU' : 'WebGL 2'}`, async ({
        page
    }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (m) => {
            if (
                /validation error|invalid command buffer|shader error/i.test(
                    m.text()
                )
            )
                errors.push(m.text());
        });
        await page.goto('/3d-plane/?renderer=' + (gpu ? 'webgpu' : 'webgl'));
        if (gpu)
            requireWebGPU(
                await page.evaluate(
                    async () => !!(await navigator.gpu?.requestAdapter())
                )
            );
        const result = await page.evaluate(async () => {
            const { flightBackend } =
                await import('/3d-plane/src/rendering/backend.js');
            const { installWebGLPrecision } =
                await import('/3d-plane/src/rendering/webglPrecision.js');
            const T = await import(
                performance
                    .getEntriesByType('resource')
                    .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
            );
            const { renderer, gpu, shadows } = await flightBackend();
            const scene = new T.Scene(),
                camera = new T.PerspectiveCamera(54, 1, 0.05, 30);
            const light = new T.DirectionalLight(0xffffff, 2);
            light.castShadow = true;
            Object.assign(light.shadow.camera, {
                left: -2,
                right: 2,
                top: 2,
                bottom: -2,
                near: 0.1,
                far: 10
            });
            light.shadow.camera.updateProjectionMatrix();
            light.shadow.normalBias = 0.003;
            scene.add(light, light.target, new T.AmbientLight(0xffffff, 0.25));
            if (gpu) shadows.attach(light, camera);
            else installWebGLPrecision(renderer, light);
            const root = new T.Group();
            scene.add(root);
            const floor = new T.Mesh(
                new T.PlaneGeometry(4, 4),
                new T.MeshLambertMaterial()
            );
            floor.rotation.x = -Math.PI / 2;
            floor.receiveShadow = true;
            const shape = new T.BoxGeometry(0.185, 0.3, 0.2);
            const paint = new T.MeshLambertMaterial({ color: 0xb94628 });
            const mesh = new T.Mesh(shape, paint);
            mesh.position.set(-0.24731, 0.15, 0.15423);
            const instances = new T.InstancedMesh(shape, paint, 2);
            instances.setMatrixAt(
                0,
                new T.Matrix4().makeTranslation(0.13787, 0.15, 0.07119)
            );
            instances.setMatrixAt(
                1,
                new T.Matrix4().makeTranslation(0.31527, 0.15, -0.24312)
            );
            root.add(mesh, instances, floor);
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = T.PCFShadowMap;
            const size = 256,
                target = new T.WebGLRenderTarget(size, size);
            renderer.setRenderTarget(target);
            async function read(x, z, t, shadow = true, reflect = false) {
                await new Promise(requestAnimationFrame);
                root.position.set(x, 0, z);
                mesh.castShadow = instances.castShadow = shadow;
                camera.position.set(x + 0.08 + t, 0.72, z + 1.1412);
                camera.lookAt(x + t, 0.12, z);
                light.position.set(x - 1.42, 2.1, z + 0.61);
                light.target.position.set(x, 0, z);
                if (reflect) {
                    // The shoreline mirror runs first with aircraft hidden.
                    // Its refresh must not erase the main view's shadows.
                    const mirror = camera.clone();
                    mirror.userData.shorePass = true;
                    mesh.visible = instances.visible = false;
                    renderer.render(scene, mirror);
                    mesh.visible = instances.visible = true;
                }
                renderer.render(scene, camera);
                if (gpu)
                    return renderer.readRenderTargetPixelsAsync(
                        target,
                        0,
                        0,
                        size,
                        size
                    );
                const bytes = new Uint8Array(size * size * 4);
                renderer.readRenderTargetPixels(
                    target,
                    0,
                    0,
                    size,
                    size,
                    bytes
                );
                return bytes;
            }
            function difference(a, b) {
                let total = 0;
                for (let i = 0; i < a.length; i += 4)
                    total += Math.abs(a[i] - b[i]);
                return total / (size * size);
            }
            const control = await read(0, 0, 0, false);
            const shadowStrength = difference(
                control,
                await read(0, 0, 0, true, gpu)
            );
            let max = 0;
            for (const step of [0, 0.0013, 0.0171, 0.0325, 0.0013, 0]) {
                const near = await read(0, 0, step);
                for (const [x, z] of [
                    [-129486, 170577],
                    [500000, -500000]
                ])
                    max = Math.max(
                        max,
                        difference(near, await read(x, z, step))
                    );
            }
            renderer.setRenderTarget(null);
            target.dispose();
            light.dispose();
            shadows?.contacts.map.dispose();
            renderer.dispose();
            return { gpu, max, shadowStrength };
        });
        expect(errors).toEqual([]);
        expect(result.gpu).toBe(gpu);
        expect(result.shadowStrength).toBeGreaterThan(1);
        expect(result.max).toBeLessThan(0.1);
    });
}
