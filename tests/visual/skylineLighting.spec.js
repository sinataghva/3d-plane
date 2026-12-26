import { expect, test } from '@playwright/test';
import { requireWebGPU } from './quality.js';

test(
    'WebGPU skyline tracks the lit colour of roofs and walls as the sun moves',
    { tag: '@quality' },
    async ({ page }) => {
        await page.goto('/3d-plane/?renderer=webgpu');
        const samples = await page.evaluate(async () => {
            if (!(await navigator.gpu?.requestAdapter())) return null;
            const { flightBackend } =
                await import('/3d-plane/src/rendering/backend.js');
            const { districtStream } =
                await import('/3d-plane/src/scenery/districtStream.js');
            const { addRegionDistanceFade } =
                await import('/3d-plane/src/scenery/regionDetail.js');
            const T = await import(
                performance
                    .getEntriesByType('resource')
                    .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
            );
            const { renderer, shadows, gpu } = await flightBackend();
            if (!gpu) throw Error('Expected the WebGPU backend');
            renderer.setSize(128, 128);
            const scene = new T.Scene(),
                camera = new T.OrthographicCamera(-64, 64, 64, -64, 1, 2000);
            const sky = new T.HemisphereLight(0xcfe8ff, 0x807971, 1),
                sun = new T.DirectionalLight(0xffe6c6, 2.4);
            scene.add(sky, sun);
            // Feed one white 100 m building to the real skyline loader. No
            // district has arrived yet, so the proxy covers the entire footprint.
            const skin = new T.MeshLambertMaterial();
            addRegionDistanceFade(skin, true);
            const city = {
                register(key, load) {
                    if (key === 'h')
                        load([
                            {
                                x: 0,
                                y: 0,
                                z: 0,
                                length: 1,
                                ceiling: 100,
                                codes: new Uint16Array([
                                    0,
                                    0,
                                    0,
                                    100 * 256 + 100
                                ]),
                                tints: new Uint16Array([65535, 65535])
                            }
                        ]);
                }
            };
            const stream = districtStream(
                new Map(),
                () => {},
                skin,
                { data: { city, landscape: 'arid' } },
                scene
            );
            skin.userData.buildingClock.value = performance.now() / 1000 + 2;
            stream.update({ x: 0, z: 500 }, 'balanced');
            const skyline = scene.getObjectByName(
                'Mapped city in the distance'
            );
            // A round tower presents all wall bearings in their projected
            // proportions. At mid-height the base-to-eaves shade averages 0.8.
            const tower = new T.Mesh(new T.CylinderGeometry(50, 50, 100, 96), [
                new T.MeshLambertMaterial({
                    color: new T.Color(0.8, 0.8, 0.8)
                }),
                new T.MeshLambertMaterial(),
                new T.MeshLambertMaterial()
            ]);
            tower.position.y = 50;
            scene.add(tower);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 128;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            function sample(proxy, roof) {
                skyline.visible = proxy;
                tower.visible = !proxy;
                camera.position.set(0, roof ? 550 : 50, roof ? 1 : 500);
                camera.lookAt(0, 50, 0);
                renderer.render(scene, camera);
                ctx.drawImage(renderer.domElement, 0, 0);
                const pixels = ctx.getImageData(14, 64, 100, 1).data;
                const mean = new T.Color(0, 0, 0),
                    pixel = new T.Color();
                for (let i = 0; i < pixels.length; i += 4)
                    mean.add(
                        pixel.setRGB(
                            pixels[i] / 255,
                            pixels[i + 1] / 255,
                            pixels[i + 2] / 255,
                            T.SRGBColorSpace
                        )
                    );
                return mean
                    .multiplyScalar(0.01)
                    .convertLinearToSRGB()
                    .toArray();
            }
            const rows = [];
            for (const z of [1, -1, 0]) {
                sun.position.set(z ? 0 : 1, 1, z);
                if (!z) sky.intensity = 0.45;
                await new Promise(requestAnimationFrame);
                shadows.updateSkyline(sun.position, sun, sky);
                for (const roof of [false, true])
                    rows.push({
                        z,
                        roof,
                        proxy: sample(true, roof),
                        reference: sample(false, roof)
                    });
            }
            stream.dispose();
            renderer.dispose();
            return rows;
        });
        requireWebGPU(samples);
        for (const row of samples) {
            expect(Math.max(...row.reference)).toBeGreaterThan(0.1);
            for (const [i, v] of row.proxy.entries())
                expect(
                    Math.abs(v - row.reference[i]),
                    JSON.stringify(row)
                ).toBeLessThan(0.035);
        }
    }
);
