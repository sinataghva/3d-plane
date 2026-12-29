import { test, expect } from '@playwright/test';

test('partial canvas uploads match a complete CPU-backed upload, including cropped strips and wrap edges', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const result = await page.evaluate(async () => {
        const THREE =
            await import('/3d-plane/node_modules/three/build/three.module.js');
        const { createGroundAtlas } =
            await import('/3d-plane/src/scenery/groundAtlas.js');
        const renderer = new THREE.WebGLRenderer();
        renderer.setSize(128, 128);
        const staging = document.createElement('canvas');
        const atlas = createGroundAtlas(128, staging, renderer);
        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
        camera.position.z = 1;
        const geometry = new THREE.PlaneGeometry(2, 2);
        const material = new THREE.MeshBasicMaterial({ map: atlas.texture });
        scene.add(new THREE.Mesh(geometry, material));
        const target = new THREE.WebGLRenderTarget(128, 128);
        renderer.setRenderTarget(target);
        const samples = [];
        for (const [x, y, w, h] of [
            [0, 0, 128, 128],
            [4, 7, 16, 32],
            [120, 0, 8, 80],
            [0, 120, 87, 8],
            [57, 53, 5, 9]
        ]) {
            staging.width = w + 4;
            staging.height = h + 4;
            const ctx = staging.getContext('2d');
            // Asymmetric pattern exposes both row reversal and wrong offsets.
            for (let row = 0; row < h + 4; row++)
                for (let col = 0; col < w + 4; col++) {
                    ctx.fillStyle = `rgb(${(row * 13 + x) % 256},${(col * 7 + y) % 256},${(col + row * 3) % 256})`;
                    ctx.fillRect(col, row, 1, 1);
                }
            atlas.upload(x, y, w, h, 2);
            renderer.render(scene, camera);
            const partial = new Uint8Array(128 * 128 * 4);
            renderer.readRenderTargetPixels(target, 0, 0, 128, 128, partial);
            atlas.texture.needsUpdate = true;
            renderer.render(scene, camera);
            const full = new Uint8Array(partial.length);
            renderer.readRenderTargetPixels(target, 0, 0, 128, 128, full);
            samples.push(
                partial.reduce((sum, v, i) => sum + (v !== full[i] ? 1 : 0), 0)
            );
        }
        atlas.dispose();
        target.dispose();
        material.dispose();
        geometry.dispose();
        renderer.dispose();
        return samples;
    });
    expect(result).toEqual([0, 0, 0, 0, 0]);
});

for (const mission of ['tehran', 'luxeuil']) {
    test(`${mission} photo detail follows the camera and returns to the aircraft on exit`, async ({
        page
    }) => checkPhotoAnchor(page, mission));
}

async function checkPhotoAnchor(page, mission) {
    test.setTimeout(90000);
    await page.route('**/src/main.js*', async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
            'groundTexture.update(\n            detailPosition,',
            'window.__detailAnchor = {anchor:{...detailPosition}, camera:camera.position.toArray(), aircraft:{...viewedState.position}}; groundTexture.update(\n            detailPosition,'
        );
        await route.fulfill({ response, body });
    });
    await page.goto(`/3d-plane/?mission=${mission}`);
    await page.waitForFunction(() => window.__detailAnchor);
    await page.locator('#photo-button').click();
    await expect
        .poll(() =>
            page.evaluate(() => {
                const a = window.__detailAnchor;
                return Math.hypot(
                    a.anchor.x - a.camera[0],
                    a.anchor.y - a.camera[1],
                    a.anchor.z - a.camera[2]
                );
            })
        )
        .toBe(0);
    const offset = await page.evaluate(() => {
        const a = window.__detailAnchor;
        return Math.hypot(
            a.anchor.x - a.aircraft.x,
            a.anchor.y - a.aircraft.y,
            a.anchor.z - a.aircraft.z
        );
    });
    expect(offset).toBeGreaterThan(1);
    await expect
        .poll(async () =>
            page.evaluate(
                (legacy) => {
                    const stats = JSON.parse(
                        document.documentElement.dataset.sceneryStats || '{}'
                    );
                    const gpu =
                        document.querySelector('canvas[data-backend]')?.dataset
                            .backend === 'webgpu';
                    if (gpu && stats.groundMetric) {
                        return (
                            stats.groundMetersPerPixel.join(',') ===
                                '9,5,3,1' &&
                            Math.abs(
                                stats.groundTextureResolution * 3 -
                                    stats.groundCloseResolution
                            ) <= 2
                        );
                    }
                    return !gpu && stats.groundCloseResolution === legacy;
                },
                mission === 'tehran' ? 32768 : 16384
            )
        )
        .toBe(true);
    await page.locator('#photo-exit').click();
    await expect
        .poll(() =>
            page.evaluate(() => {
                const a = window.__detailAnchor;
                return Math.hypot(
                    a.anchor.x - a.aircraft.x,
                    a.anchor.y - a.aircraft.y,
                    a.anchor.z - a.aircraft.z
                );
            })
        )
        .toBe(0);
}

test('WebGPU rolling ground strips keep the canvas row order while moving', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const errors = await page.evaluate(async () => {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter) return null;
        const { createGroundAtlas } =
            await import('/3d-plane/src/scenery/groundAtlas.js');
        const device = await adapter.requestDevice();
        const size = 128;
        const texture = device.createTexture({
            size: [size, size],
            format: 'rgba8unorm-srgb',
            usage:
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.COPY_SRC |
                GPUTextureUsage.RENDER_ATTACHMENT
        });
        const staging = document.createElement('canvas');
        const atlas = createGroundAtlas(size, staging, {
            isWebGPURenderer: true,
            backend: { device, get: () => ({ texture }) }
        });
        const mismatches = [];
        for (const [x, y, w, h] of [
            [0, 0, size, size],
            [112, 0, 16, 94],
            [0, 94, 70, 34],
            [0, 0, 103, 16],
            [38, 42, 16, 64]
        ]) {
            staging.width = w + 4;
            staging.height = h + 4;
            const ctx = staging.getContext('2d');
            for (let row = 0; row < h + 4; row++) {
                ctx.fillStyle = `rgb(${(row * 13 + x) % 256},${y},75)`;
                ctx.fillRect(0, row, w + 4, 1);
            }
            atlas.upload(x, y, w, h, 2);
            const bytes = size * size * 4;
            const buffer = device.createBuffer({
                size: bytes,
                usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
            });
            const encoder = device.createCommandEncoder();
            encoder.copyTextureToBuffer(
                { texture },
                { buffer, bytesPerRow: size * 4 },
                [size, size]
            );
            device.queue.submit([encoder.finish()]);
            await buffer.mapAsync(GPUMapMode.READ);
            const actual = new Uint8Array(buffer.getMappedRange());
            const expected = atlas.canvas
                .getContext('2d')
                .getImageData(0, 0, size, size).data;
            mismatches.push(
                actual.reduce(
                    (n, v, i) => n + (Math.abs(v - expected[i]) > 1 ? 1 : 0),
                    0
                )
            );
            buffer.unmap();
            buffer.destroy();
        }
        atlas.dispose();
        texture.destroy();
        device.destroy();
        return mismatches;
    });
    test.skip(errors === null, 'WebGPU adapter unavailable');
    expect(errors).toEqual([0, 0, 0, 0, 0]);
});
