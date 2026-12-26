import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { requireWebGPU } from './quality.js';

// Replay the sky alone so moving scenery, wing tips and HUD text cannot
// contribute to a cloud measurement. All passes use the same camera rays.
async function measureOvercast() {
    if (!(await navigator.gpu?.requestAdapter())) return null;
    const { flightBackend } =
        await import('/3d-plane/src/rendering/backend.js');
    const { addWeatherClouds } =
        await import('/3d-plane/src/effects/clouds.js');
    const { WEATHER } = await import('/3d-plane/src/flight/weather.js');
    const T = await import(
        performance
            .getEntriesByType('resource')
            .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
    );
    const { renderer, gpu } = await flightBackend();
    if (!gpu) throw Error('Expected the WebGPU backend');
    const width = 874,
        height = 402;
    renderer.setSize(width, height);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const camera = new T.PerspectiveCamera(60, width / height, 0.5, 18000);
    camera.rotation.set(-0.227, -1.9165, 0, 'YXZ');
    const scene = new T.Scene();
    scene.userData.gpu = gpu;
    scene.background = new T.Color(0xb6b9c3);
    const sun = new T.DirectionalLight();
    sun.position.set(-58, 90, 54);
    scene.add(sun);
    const weather = { ...WEATHER.overcast, night: 0, dusk: 0 };
    const w = 334,
        h = 96;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    async function replay(compact, scale) {
        renderer.setPixelRatio(scale);
        const clouds = await addWeatherClouds(scene, renderer, camera, compact);
        function capture(delta) {
            clouds.update(delta, camera, weather);
            renderer.render(scene, camera);
            ctx.drawImage(renderer.domElement, -270, 0, width, height);
            return ctx.getImageData(0, 0, w, h).data;
        }
        // Separate genuine wind drift from camera motion on approach.
        camera.position.set(-7938, 10, -2171);
        const initial = capture(0);
        const pixelChange = (frame) => {
            let sum = 0;
            for (let i = 1; i < frame.length; i += 4)
                sum += (frame[i] - initial[i]) ** 2;
            return Math.sqrt(sum / (w * h));
        };
        const paused = pixelChange(capture(0));
        for (let i = 0; i < 9; i++) capture(0.1);
        const parked = pixelChange(capture(0.1));

        // Compare consecutive frames from one camera path, with wind frozen.
        function measurePath(count, position) {
            let previous;
            const scores = [];
            for (let i = 0; i <= count; i++) {
                position(i);
                const pixels = capture(0);
                // Average each sky row to isolate horizontal ripples. Compare
                // each row's change with nearby rows to reject broad lighting
                // changes and natural drift through the cloud layer.
                const rows = new Float64Array(h);
                for (let i = 1; i < pixels.length; i += 4)
                    rows[Math.floor(i / (4 * w))] += pixels[i] / w;
                if (previous) {
                    const change = (y) => rows[y] - previous[y];
                    let energy = 0;
                    for (let y = 12; y < h - 12; y++) {
                        const ripple =
                            change(y) - (change(y - 9) + change(y + 9)) / 2;
                        energy += ripple * ripple;
                    }
                    scores.push(Math.sqrt(energy / (h - 24)));
                }
                previous = rows;
            }
            scores.sort((a, b) => a - b);
            return scores[Math.floor(0.9 * scores.length)];
        }

        // Mehrabad F-4 climb through the deck in 3 m increments.
        const frames = [];
        const climb = (dy) => {
            camera.position.set(
                -5973 + 2.15 * dy,
                weather.base + dy,
                -1465 + 0.77 * dy
            );
        };
        camera.rotation.set(-0.227, -1.9165, 0, 'YXZ');
        const approachP90 = measurePath(129, (i) => climb(-480 + i * 3));
        const p90 = measurePath(53, (i) => climb(-90 + i * 3));
        for (const dy of [-30, -12, 6]) {
            climb(dy);
            capture(0);
            frames.push(canvas.toDataURL());
        }

        // Paris Rafale at 1,260 km/h, sampled at the phone's ~20 FPS.
        // Hold altitude for four seconds, then test a separate climbing
        // turn near the cloud base. The chase camera stays upright.
        const paris = {};
        if (compact) {
            const heading = 2.52;
            camera.rotation.set(-0.302, heading - Math.PI / 2, 0, 'YXZ');
            paris.level = measurePath(80, (i) => {
                const d = (350 * i) / 20;
                camera.position.set(
                    3803 + d * Math.cos(heading),
                    300,
                    -7776 - d * Math.sin(heading)
                );
            });
            paris.turn = measurePath(40, (i) => {
                const t = i / 20,
                    turn = t * 0.2;
                camera.rotation.set(
                    -0.302,
                    heading + turn - Math.PI / 2,
                    0,
                    'YXZ'
                );
                const mid = heading + turn / 2;
                camera.position.set(
                    2391 + 350 * t * Math.cos(mid),
                    498 + 40 * t,
                    -8783 - 350 * t * Math.sin(mid)
                );
            });
        }
        clouds.dispose();
        camera.rotation.set(-0.227, -1.9165, 0, 'YXZ');
        return { paused, parked, approachP90, p90, paris, frames };
    }
    const mobile = await replay(true, 2);
    const standard = await replay(true, 1);
    const desktop = await replay(false, 1);
    renderer.dispose();
    return { mobile, standard, desktop };
}

test(
    'WebGPU overcast stays stable at rest, in a climb and on a fast Paris pass',
    { tag: '@quality' },
    async ({ page }, info) => {
        await page.goto('/3d-plane/?renderer=webgpu');
        const result = await page.evaluate(measureOvercast);
        requireWebGPU(result);
        for (const [profile, { frames, ...stats }] of Object.entries(result)) {
            for (const [i, frame] of frames.entries()) {
                const path = info.outputPath(profile + '-sky-' + i + '.png');
                await writeFile(
                    path,
                    Buffer.from(frame.split(',')[1], 'base64')
                );
                await info.attach(profile + ' sky ' + i, {
                    path,
                    contentType: 'image/png'
                });
            }
            await info.attach(profile + ' cloud motion', {
                body: JSON.stringify(stats),
                contentType: 'application/json'
            });
            expect(stats.paused).toBeLessThan(0.1);
            expect(stats.parked).toBeGreaterThan(0.1);
            expect(stats.parked).toBeLessThan(3);
            expect(stats.p90).toBeGreaterThan(0);
            // Reference at 90 samples measured 0.39 on approach and 0.33
            // through the base. Ten mobile samples measured 0.69 and 1.54.
            expect(stats.approachP90, profile).toBeLessThan(0.6);
            expect(stats.p90, profile).toBeLessThan(0.8);
            // 90-sample reference measured 0.59 level and 0.71 turning.
            if (profile !== 'desktop') {
                expect(stats.paris.level, profile).toBeGreaterThan(0);
                expect(stats.paris.level, profile).toBeLessThan(0.7);
                expect(stats.paris.turn, profile).toBeLessThan(0.82);
            }
        }
    }
);
