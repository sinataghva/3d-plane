import { writeFile } from 'node:fs/promises';
import { DynamicDrawUsage } from 'three';
import { test, expect } from '@playwright/test';
import { enableTouch } from './quality.js';

// Inputs persist. Lift off, turn left, recover, bank right and climb out.
// Schedule by simulation time so a delayed frame doesn't shorten the flight.
const jet = [
    [4.55, { pitch: 0.33 }],
    [6.5, { pitch: 0.06, gearDown: false }],
    [7, { roll: -0.77, pitch: 0.38 }],
    [7.45, { roll: 0, pitch: 0.58 }],
    [10.3, { pitch: 0 }],
    [13.2, { roll: 0.74, pitch: 0.31 }],
    [13.62, { roll: 0, pitch: 0.48 }],
    [17.1, { pitch: 0 }]
];
const departures = {
    tehran: jet,
    luxeuil: jet,
    paris: [
        [3.3, { pitch: 0.35 }],
        [5.3, { gearDown: false, pitch: 0.1 }],
        [5.9, { roll: -0.8, pitch: 0.5 }],
        [6.4, { roll: 0, pitch: 0.55 }],
        [10.5, { pitch: 0 }],
        [12.5, { roll: 0.7, pitch: 0.22 }],
        [12.95, { roll: 0, pitch: 0.38 }],
        [16.4, { pitch: 0 }]
    ],
    'saint-cyr': [
        [0.7, { pitch: 0.28 }],
        [1.55, { pitch: 0 }],
        [3.6, { roll: -0.78 }],
        [4.32, { roll: -0.001 }],
        [10, { roll: 0 }],
        [12.3, { roll: 0.74 }],
        [13, { roll: 0.001 }],
        [17.7, { roll: 0 }]
    ]
};

async function fly({ mission, inputs }) {
    const api = window.planeAutomation;
    const { camera, shore, apron } = window.departureTest;
    const initialProjection = shore?.projection.value.clone();
    const atlas = window.patrouilleTest?.atlas?.root;
    const samples = [],
        events = {};
    let turn = 0,
        rightBank = 0;
    api.setControls({ throttle: 1, boost: mission !== 'saint-cyr' });
    const heading = api.resume().plane.yawAngle;
    let previous = performance.now();
    while (true) {
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        const { simulationSeconds: t, plane } = api.getState();
        samples.push({ t, ms: now - previous });
        previous = now;
        if (plane.isAirborne) events.lift ??= t;
        if (t <= 11) turn = plane.yawAngle - heading;
        if (t >= 13) rightBank = Math.max(rightBank, plane.rollAngle);
        if (
            !events.airliner &&
            apron?.children.some(
                (o) =>
                    o.visible &&
                    o.count > 0 &&
                    o.material?.userData.aircraftFade?.far === false
            )
        )
            events.airliner = t;
        if (
            mission === 'luxeuil' &&
            !events.water &&
            shore &&
            !shore.projection.value.equals(initialProjection)
        ) {
            events.water = t;
            // Keep the exact pose. Stepping back to the same physics tick
            // won't reproduce the damping of the chase camera.
            window.departureTest.lake = {
                position: camera.position.clone(),
                quaternion: camera.quaternion.clone()
            };
        }
        if (shore?.gain.value > 0) events.reflection ??= t;
        if (atlas && !events.atlas && t > 6) {
            atlas.traverseVisible((part) => {
                if (part.material?.userData.aircraftFade?.far === false)
                    events.atlas = t;
            });
        }
        if (plane.isCrashed || t >= 20) break;
        if (inputs.length && t + 1e-6 >= inputs[0][0]) {
            const [, controls] = inputs.shift();
            // With the 65% chase framing, 28 ticks clips the return pass
            // at roughly 31 px. Hold the turn for 32 ticks so the parked
            // airliner crosses the original 32 px first-draw threshold.
            if (mission === 'tehran' && controls.roll < 0)
                inputs[0][0] = t + 32 / 60;
            api.setControls(controls);
        }
    }
    const { plane } = api.pause();
    return {
        samples,
        events,
        turn,
        rightBank,
        airborne: plane.isAirborne,
        coverage: window.departureTest.world.data.city.safety.stats()
    };
}

function summarize(samples) {
    // Match the existing Paris measurements after runway settling, but
    // check the entire flight for freezes, including the first three seconds.
    const frames = samples.filter(({ t }) => t >= 3);
    const count = frames.length;
    const ranked = [...samples].sort((a, b) => b.ms - a.ms);
    const sorted = ranked.filter(({ t }) => t >= 3);
    const median = sorted[Math.floor(count / 2)]?.ms;
    const fps = (1000 * count) / frames.reduce((sum, f) => sum + f.ms, 0);
    // Reflection preparation can cost a series of 17–30 ms frames with
    // little impact on p99. Count those in a sliding 300 ms wall-time window.
    const slow = Math.max(1000 / 60, 2 * median);
    let elapsed = 0,
        burst = 0;
    const recent = [];
    for (const { ms } of samples) {
        elapsed += ms;
        if (ms < slow) continue;
        recent.push(elapsed);
        while (elapsed - recent[0] > 300) recent.shift();
        burst = Math.max(burst, recent.length);
    }
    return {
        count,
        median,
        fps,
        p99: sorted[Math.floor(count / 100)]?.ms,
        worst: ranked.slice(0, 10),
        burst
    };
}

for (const [mission, inputs] of Object.entries(departures)) {
    for (const mobile of [false, true]) {
        const profile = mobile ? 'mobile' : 'desktop';
        const quality = mobile ? 'standard' : 'high';
        test(`WebGPU ${mission} departure avoids frame stalls (${profile})`, async ({
            browser
        }, info) => {
            test.setTimeout(100000);
            const page = await browser.newPage({
                viewport: mobile
                    ? { width: 844, height: 390 }
                    : { width: 1440, height: 840 },
                isMobile: mobile,
                hasTouch: mobile,
                deviceScaleFactor: mobile ? 3 : 1
            });
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            page.on('console', (m) => {
                if (
                    m.type() === 'error' ||
                    /validation error|invalid command buffer/i.test(m.text())
                )
                    errors.push(m.text());
            });
            try {
                if (mobile) await enableTouch(page);
                await page.goto(
                    `/3d-plane/?mission=${mission}&renderer=webgpu&quality=${mobile ? 'auto' : quality}&time=day&weather=scattered&automation=1`
                );
                await page.waitForFunction(
                    () =>
                        window.planeAutomation &&
                        !document.querySelector('#scenery-loading'),
                    null,
                    { timeout: 60000 }
                );
                const canvas = page.locator('canvas[data-backend]');
                test.skip(
                    (await canvas.getAttribute('data-backend')) !== 'webgpu',
                    'Requires WebGPU'
                );
                if (mobile)
                    await expect(canvas).toHaveJSProperty('width', 844 * 2);
                // Give the Atlas a head start on its circuit.
                await page.waitForTimeout(1000);
                const flight = await page.evaluate(fly, { mission, inputs });
                const { samples, events, turn, rightBank, airborne } = flight;
                const stats = summarize(samples);
                const { median, worst, burst } = stats;
                // Keep the replay even with Playwright's terminal reporter.
                const path = info.outputPath('frames.json');
                await writeFile(
                    path,
                    JSON.stringify({
                        mission,
                        profile,
                        quality,
                        ...flight,
                        ...stats
                    })
                );
                await info.attach('Frame times', {
                    path,
                    contentType: 'application/json'
                });
                await expect(canvas).toHaveAttribute('data-backend', 'webgpu');
                await expect(canvas).toHaveAttribute('data-quality', quality);
                expect(errors).toEqual([]);
                if (mission === 'tehran') {
                    // Inspect the assembled scene after timing. Tunnel cuts
                    // used to override terrain usage after culling was set up.
                    const uploads = await page.evaluate((dynamic) => {
                        const { scene, world } = window.departureTest;
                        let grid = false,
                            trees = 0,
                            waste = 0;
                        scene.traverse((o) => {
                            const index = o.geometry?.index;
                            if (
                                index?.count >=
                                world.terrainSegments ** 2 * 6
                            ) {
                                grid = true;
                                if (index.usage === dynamic) waste++;
                            }
                            if (
                                !o.isInstancedMesh ||
                                !o.material.userData.foliage ||
                                !o.visible ||
                                !o.count
                            )
                                return;
                            trees++;
                            for (const a of [
                                o.instanceMatrix,
                                o.instanceColor
                            ]) {
                                const [range] = a.updateRanges;
                                if (
                                    a.updateRanges.length !== 1 ||
                                    range.start !== 0 ||
                                    range.count !== o.count * a.itemSize
                                )
                                    waste++;
                            }
                        });
                        return { grid, trees, waste };
                    }, DynamicDrawUsage);
                    expect(uploads.grid).toBe(true);
                    expect(uploads.trees).toBeGreaterThan(0);
                    expect(uploads.waste).toBe(0);
                }
                // A responsive renderer can hide a paused simulation.
                // Normal departures must never wait for required scenery.
                expect(flight.coverage).toMatchObject({
                    contactFailures: 0,
                    contactHolds: 0
                });
                expect(samples.at(-1).t).toBeGreaterThanOrEqual(20);
                expect(airborne).toBe(true);
                expect(turn).toBeGreaterThan(mission === 'paris' ? 1.3 : 0.45);
                expect(rightBank).toBeGreaterThan(0.25);

                const trace = JSON.stringify({ events, median, worst, burst });
                expect(worst[0].ms, trace).toBeLessThan(
                    Math.max(4 * (1000 / 60), 5 * median)
                );
                expect(
                    worst.filter((f) => f.ms >= Math.max(50, 3 * median))
                        .length,
                    trace
                ).toBeLessThan(3);

                // The smaller mobile viewport keeps the Tehran airliners
                // below the detailed mesh threshold on this flight.
                if (mission === 'paris' || (mission === 'tehran' && !mobile)) {
                    const first =
                        mission === 'paris' ? events.atlas : events.airliner;
                    expect(first, trace).toBeDefined();
                    if (mission === 'paris')
                        expect(first).toBeLessThanOrEqual(11);
                    // Include shader setup just before visibility and GPU
                    // backpressure on subsequent draws. A single 47 ms hitch
                    // can pass the whole-flight checks above.
                    const nearby = samples.filter(
                        ({ t }) => Math.abs(t - first) <= 0.5
                    );
                    expect(
                        Math.max(...nearby.map((f) => f.ms)),
                        trace
                    ).toBeLessThan(Math.max(40, 4 * median));
                }
                if (mission === 'luxeuil') {
                    expect(events.water, trace).toBeDefined();
                    expect(events.water).toBeGreaterThan(3);
                    // A brief glimpse can end before the mirror is complete.
                    // After timing, hold the same lake in view and check that
                    // the budget actually lets the finished reflection appear.
                    if (!events.reflection) {
                        await page.evaluate(() => {
                            const { lake, camera, scene } =
                                window.departureTest;
                            const reflect = scene.userData.updateReflection;
                            scene.userData.updateReflection = () => {
                                camera.position.copy(lake.position);
                                camera.quaternion.copy(lake.quaternion);
                                camera.updateMatrixWorld();
                                reflect();
                            };
                        });
                        await page.waitForFunction(
                            () => window.departureTest.shore.gain.value > 0,
                            null,
                            { timeout: 5000 }
                        );
                        expect(errors).toEqual([]);
                    }
                    const mirror = samples.filter(
                        ({ t }) =>
                            t >= events.water - 0.1 && t < events.water + 1.4
                    );
                    expect(
                        Math.max(...mirror.map((f) => f.ms)),
                        trace
                    ).toBeLessThan(Math.max(1000 / 30, 4 * median));
                    expect(burst, trace).toBeLessThan(5);
                }
            } finally {
                await page.close();
            }
        });
    }
}
