import { expect, test } from '@playwright/test';

// Measure actual pixel coverage on a single facade so a batch that jumps from
// hidden to solid cannot pass by merely exposing the right uniforms.
for (const backend of ['webgl', 'webgpu']) {
    test(`${backend} fades streamed buildings over time and on approach`, async ({
        page
    }) => {
        await page.goto('/3d-plane/?renderer=' + backend);
        const result = await page.evaluate(async (backend) => {
            if (
                backend === 'webgpu' &&
                !(await navigator.gpu?.requestAdapter())
            )
                return null;
            const { flightBackend } =
                await import('/3d-plane/src/rendering/backend.js');
            const { addRegionDistanceFade } =
                await import('/3d-plane/src/scenery/regionDetail.js');
            const { renderer, gpu } = await flightBackend();
            const THREE = await import(
                performance
                    .getEntriesByType('resource')
                    .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
            );
            renderer.setSize(128, 128);
            const scene = new THREE.Scene();
            scene.add(new THREE.AmbientLight(0xffffff, 3));
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2000);
            const material = new THREE.MeshLambertMaterial();
            addRegionDistanceFade(material, true);
            const data = material.userData;
            data.regionDetailRange.value = 1000;
            const geometry = new THREE.PlaneGeometry(2, 2);
            geometry.setAttribute(
                'buildingBorn',
                new THREE.Float32BufferAttribute([1, 1, 1, 1], 1)
            );
            scene.add(new THREE.Mesh(geometry, material));
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 128;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            function coverage(time, distance) {
                data.buildingClock.value = time;
                camera.position.z = distance;
                renderer.render(scene, camera);
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(renderer.domElement, 0, 0);
                const rgba = ctx.getImageData(0, 0, 128, 128).data;
                let lit = 0;
                for (let i = 0; i < rgba.length; i += 4)
                    if (rgba[i] > 127) lit++;
                return lit / (128 * 128);
            }
            const arrival = [1, 1.4, 1.8, 2.2, 2.6].map((t) =>
                coverage(t, 400)
            );
            const approach = [1000, 895, 790, 685, 580].map((d) =>
                coverage(3, d)
            );
            material.dispose();
            geometry.dispose();
            renderer.dispose();
            return { gpu, arrival, approach };
        }, backend);
        test.skip(!result, 'WebGPU adapter unavailable');
        expect(result.gpu).toBe(backend === 'webgpu');
        for (const curve of [result.arrival, result.approach]) {
            for (const [i, expected] of [0, 0.15625, 0.5, 0.84375, 1].entries())
                expect(curve[i], JSON.stringify(result)).toBeCloseTo(
                    expected,
                    1
                );
        }
    });
}
