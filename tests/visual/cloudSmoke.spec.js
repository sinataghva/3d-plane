import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

test('soft clouds respect camera depth for smoke and afterburners', async ({
    page
}, info) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/3d-plane/');
    const result = await page.evaluate(async () => {
        const { addClouds } = await import('/3d-plane/src/effects/clouds.js');
        const { createLayeredSmoke, transparentLayer } =
            await import('/3d-plane/src/rendering/transparency.js');
        const resources = performance
            .getEntriesByType('resource')
            .map((r) => r.name);
        const THREE = await import(
            resources.find((n) => /\/three\.js(?:\?|$)/.test(n))
        );
        const renderer = new THREE.WebGLRenderer({
            antialias: true,
            preserveDrawingBuffer: true
        });
        renderer.setSize(240, 160);
        renderer.setPixelRatio(1);
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x4488cc);
        const camera = new THREE.PerspectiveCamera(45, 1.5, 1, 2000);
        const texture = new THREE.DataTexture(
            new Uint8Array([255, 255, 255, 255]),
            1,
            1
        );
        texture.needsUpdate = true;
        const clouds = addClouds(scene, texture);
        clouds.update(0, camera);
        // Isolate one cloud puff at a known depth using the production shader.
        const batches = scene.children[0].children;
        for (const mesh of batches) {
            mesh.count = 0;
            mesh.visible = false;
        }
        const cloud = batches[transparentLayer(500)];
        cloud.count = 1;
        cloud.visible = true;
        cloud.setMatrixAt(
            0,
            new THREE.Matrix4().compose(
                new THREE.Vector3(0, 0, -500),
                new THREE.Quaternion(),
                new THREE.Vector3(500, 500, 1)
            )
        );
        cloud.instanceMatrix.needsUpdate = true;
        cloud.geometry.attributes.cloudOpacity.setX(0, 0.8);
        cloud.geometry.attributes.cloudOpacity.needsUpdate = true;
        cloud.geometry.attributes.cloudVariant.setX(0, 0);
        cloud.geometry.attributes.cloudVariant.needsUpdate = true;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
                [-100, -100, 0, 100, -100, 0, -100, 100, 0, 100, 100, 0],
                3
            )
        );
        geometry.setIndex([0, 1, 2, 1, 3, 2]);
        const smoke = createLayeredSmoke(
            geometry,
            new THREE.MeshBasicMaterial({
                color: 0xff0000,
                transparent: true,
                opacity: 0.6,
                depthWrite: false,
                side: THREE.DoubleSide
            })
        );
        scene.add(smoke.group);
        const pixel = new Uint8Array(4);
        const gl = renderer.getContext();
        const capture = (depth) => {
            smoke.group.position.z = -depth;
            smoke.update(camera);
            renderer.render(scene, camera);
            gl.readPixels(120, 80, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            return {
                pixel: [...pixel],
                image: renderer.domElement.toDataURL()
            };
        };
        const front = capture(200);
        const behind = capture(800);
        smoke.group.visible = false;
        // A dark cloud makes occlusion of the white-hot core measurable.
        cloud.material.uniforms.cloudTint.value.setRGB(0.1, 0.18, 0.4);
        const { createJetAfterburner, orderJetPlumes } =
            await import('/3d-plane/src/aircraft/jetAfterburner.js');
        const flame = new THREE.Group();
        scene.add(flame);
        createJetAfterburner(flame, undefined, 40)(true, false, 1);
        scene.onBeforeRender = (_, __, view) => orderJetPlumes(flame, view);
        const exhaust = (depth) => {
            flame.position.set(6, 0, -depth);
            renderer.render(scene, camera);
            gl.readPixels(120, 80, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            return {
                pixel: [...pixel],
                image: renderer.domElement.toDataURL()
            };
        };
        const nearJet = exhaust(200);
        const farJet = exhaust(800);
        renderer.dispose();
        return { front, behind, nearJet, farJet };
    });
    // A foreground white cloud washes out the red; a background cloud must not.
    expect(result.front.pixel[1]).toBeLessThan(result.behind.pixel[1] - 50);
    expect(result.front.pixel[0]).toBeGreaterThan(result.front.pixel[1] + 60);
    expect(result.nearJet.pixel[0]).toBeGreaterThan(235);
    expect(result.farJet.pixel[0]).toBeLessThan(result.nearJet.pixel[0] - 50);
    expect(errors).toEqual([]);
    for (const [name, shot] of Object.entries(result))
        await writeFile(
            info.outputPath(`smoke-${name}-cloud.png`),
            Buffer.from(shot.image.split(',')[1], 'base64')
        );
});

test('WebGPU cloud coverage stays continuous while crossing depth bands', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?renderer=webgpu');
    const result = await page.evaluate(async () => {
        if (!(await navigator.gpu?.requestAdapter())) return null;
        const { flightBackend } =
            await import('/3d-plane/src/rendering/backend.js');
        const { addClouds } = await import('/3d-plane/src/effects/clouds.js');
        const THREE = await import(
            performance
                .getEntriesByType('resource')
                .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
        );
        const { renderer, gpu } = await flightBackend();
        const scene = new THREE.Scene();
        scene.userData.gpu = gpu;
        const w = 480,
            h = 240;
        renderer.setSize(w, h);
        scene.background = new THREE.Color(0x418bc0);
        const camera = new THREE.PerspectiveCamera(65, 2, 3, 30000);
        const clouds = addClouds(scene);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        // A 3 m step on this Tehran route used to drop entire puffs.
        // Compare consecutive changes so gradual camera motion is allowed.
        for (let i = 0; i < 210; i++) clouds.update(1 / 60, camera);
        let previous,
            last,
            peak = 0,
            minimum = w * h;
        for (let i = 210; i < 245; i++) {
            camera.position.set(-5250 + i * 3, 710, -2140);
            camera.rotation.set(
                0.02,
                -Math.PI / 2 + 0.02 * Math.sin(i / 70),
                0.08 * Math.sin(i / 40),
                'YXZ'
            );
            clouds.update(1 / 60, camera);
            renderer.render(scene, camera);
            ctx.drawImage(renderer.domElement, 0, 0);
            const frame = ctx.getImageData(0, 0, w, h).data;
            let flashes = 0,
                white = 0;
            for (let j = 0; j < frame.length; j += 4) {
                if (frame[j] > 145) white++;
                if (
                    previous &&
                    Math.abs(frame[j] + previous[j] - 2 * last[j]) > 25
                )
                    flashes++;
            }
            peak = Math.max(peak, flashes);
            minimum = Math.min(minimum, white);
            previous = last;
            last = frame;
            await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        renderer.dispose();
        return { gpu, peak, minimum, image: canvas.toDataURL() };
    });
    test.skip(!result, 'WebGPU adapter unavailable');
    await writeFile(
        info.outputPath('tehran-cloud-crossing.png'),
        Buffer.from(result.image.split(',')[1], 'base64')
    );
    expect(result.gpu).toBe(true);
    expect(result.minimum).toBeGreaterThan(5000);
    expect(result.peak).toBeLessThan(500);
});
