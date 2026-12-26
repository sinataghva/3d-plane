import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { enableTouch, requireWebGPU } from './quality.js';

// Inspect the real streamed F-5 without moving clouds, smoke or HUD elements
// contributing to the measured tail pixels.
async function numberCoverage() {
    if (!(await navigator.gpu?.requestAdapter())) return null;
    const { flightBackend } =
        await import('/3d-plane/src/rendering/backend.js');
    const { createGoldenCrownDisplay } =
        await import('/3d-plane/src/display/goldenCrownDisplay.js');
    const { aircraftLibrary } = await import('/3d-plane/src/aircraft/fleet.js');
    const { loadScenery } =
        await import('/3d-plane/src/scenery/sceneAssets.js');
    const T = await import(
        performance
            .getEntriesByType('resource')
            .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
    );
    const { renderer, gpu } = await flightBackend();
    if (!gpu) throw Error('Requires WebGPU');
    renderer.setSize(256, 128);
    const camera = new T.PerspectiveCamera(18, 2, 0.1, 2000);
    const scene = new T.Scene();
    scene.userData.gpu = gpu;
    scene.background = new T.Color(0xacc4d5);
    scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 2.4));
    const display = createGoldenCrownDisplay(
        {
            runway: {
                points: [
                    [0, 0],
                    [1000, 0]
                ]
            },
            height: () => 0
        },
        false,
        true
    );
    const jet = display.jets[0].jet;
    jet.position.set(0, 0, 0);
    jet.quaternion.identity();
    scene.add(jet);
    await loadScenery(
        scene,
        camera,
        renderer.domElement,
        false,
        [['f5', [jet]]],
        undefined,
        undefined,
        { library: aircraftLibrary(true), parking: [] }
    );
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const sample = () => {
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, 0, 0);
        return ctx.getImageData(96, 48, 64, 32).data;
    };
    // Use the same 14 m reference diameter as the F-5 detail selector.
    const focal = 64 * camera.projectionMatrix.elements[5];
    const trials = [];
    // Oblique views of both the Persian and Latin markings.
    for (const side of [1, -1]) {
        for (const size of [42, 62, 88, 180, 680, 1100]) {
            const serial = size > 200;
            const key = serial ? 'displaySerial' : 'displayNumber';
            const marking = jet.children.find((c) => c.userData[key] === side);
            const other = jet.children.find((c) => c.userData[key] === -side);
            const point = serial
                ? new T.Vector3(-4.55, 1.752, side * 0.72)
                : marking.position;
            const distance = (14 * focal) / size;
            camera.position
                .set(-0.83, 0.08, 0.55 * side)
                .normalize()
                .multiplyScalar(distance)
                .add(point);
            camera.lookAt(point);
            camera.updateMatrixWorld();
            await scene.userData.settleAircraft();
            scene.userData.prepareDetails();
            let near = false,
                far = false;
            jet.traverseVisible((o) => {
                const fade = o.material?.userData.aircraftFade;
                if (fade?.far) far = true;
                else if (fade) near = true;
            });
            const coverage = [];
            let image;
            let bleed = 0;
            // Shift through a full pixel horizontally and vertically. Compare
            // against the same pose with just the outward-facing digit hidden.
            for (let i = 0; i < 16; i++) {
                camera.setViewOffset(
                    256,
                    128,
                    (i % 4) / 4,
                    Math.floor(i / 4) / 4,
                    256,
                    128
                );
                marking.visible = false;
                const blank = sample();
                marking.visible = true;
                const label = sample();
                // Equivalent fully dark pixels from the green channel.
                let ink = 0;
                for (let j = 1; j < label.length; j += 4)
                    ink += Math.max(0, blank[j] - label[j]) / 255;
                coverage.push(ink);
                if (!i) {
                    image = canvas.toDataURL();
                    other.visible = false;
                    const outwardOnly = sample();
                    other.visible = true;
                    for (let j = 1; j < label.length; j += 4)
                        bleed += Math.abs(outwardOnly[j] - label[j]) / 255;
                }
            }
            camera.clearViewOffset();
            trials.push({ size, side, near, far, coverage, bleed, image });
        }
    }
    scene.userData.releaseDetails();
    renderer.dispose();
    return trials;
}

test(
    'mobile WebGPU preserves Golden Crown numbers across aircraft detail levels',
    { tag: '@quality' },
    async ({ page }, info) => {
        await enableTouch(page);
        await page.goto('/3d-plane/?renderer=webgpu');
        const trials = await page.evaluate(numberCoverage);
        requireWebGPU(trials);
        for (const {
            size,
            side,
            image,
            near,
            far,
            coverage,
            bleed
        } of trials) {
            const path = info.outputPath('f5-' + side + '-' + size + '.png');
            await writeFile(path, Buffer.from(image.split(',')[1], 'base64'));
            await info.attach('F-5 ' + side + ' ' + size, {
                path,
                contentType: 'image/png'
            });
            const label = `side ${side}, size ${size}`;
            expect(near, label).toBe(size > 44);
            expect(far, label).toBe(size < 80);
            expect(bleed, label).toBe(0);
            const min = Math.min(...coverage);
            expect(min, label).toBeGreaterThan(size > 200 ? 3 : 0.08);
            expect(min, label).toBeGreaterThan(Math.max(...coverage) * 0.5);
        }
    }
);
