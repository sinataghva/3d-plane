import { test, expect } from '@playwright/test';

// Exercise actual rendered frames. Fast-forwarding with step() can skip the
// very first frame of a streamed aircraft or a reflected patch of scenery.
for (const mobile of [false, true]) {
    test(`WebGPU Rafale left departure avoids frame stalls (${mobile ? 'mobile' : 'desktop'})`, async ({
        browser
    }, info) => {
        test.setTimeout(90000);
        const page = await browser.newPage({
            viewport: mobile
                ? { width: 844, height: 390 }
                : { width: 1440, height: 840 },
            isMobile: mobile,
            hasTouch: mobile
        });
        try {
            const quality = mobile ? 'standard' : 'high';
            await page.goto(
                `/3d-plane/?mission=paris&renderer=webgpu&quality=${quality}&time=day&weather=scattered&automation=1`
            );
            await page.waitForFunction(
                () =>
                    window.planeAutomation &&
                    !document.querySelector('#scenery-loading'),
                null,
                { timeout: 60000 }
            );
            const backend = await page
                .locator('canvas[data-backend]')
                .getAttribute('data-backend');
            test.skip(backend !== 'webgpu', 'Requires WebGPU');
            // Give the Atlas a head start on its circuit so it crosses the
            // chase camera in the left turn, even on a fast initial load.
            await page.waitForTimeout(1000);
            const result = await page.evaluate(async () => {
                const api = window.planeAutomation;
                const inputs = [
                    [3.3, { pitch: 0.35 }],
                    [5.3, { gearDown: false, pitch: 0.1 }],
                    [5.9, { roll: -0.8, pitch: 0.5 }],
                    [6.4, { roll: 0, pitch: 0.55 }],
                    [10.5, { pitch: 0 }]
                ];
                api.setControls({ throttle: 1, boost: true });
                const start = api.resume().plane.yawAngle;
                const frames = [];
                const atlas = window.patrouilleTest.atlas.root;
                let detailedAtlas = false;
                let previous = performance.now();
                while (true) {
                    await new Promise(requestAnimationFrame);
                    const now = performance.now();
                    const { simulationSeconds: t, plane } = api.getState();
                    if (t >= 3) frames.push({ t, ms: now - previous });
                    previous = now;
                    if (!detailedAtlas && t > 6) {
                        atlas.traverseVisible((part) => {
                            if (
                                part.material?.userData.aircraftFade?.far ===
                                false
                            )
                                detailedAtlas = true;
                        });
                    }
                    if (plane.isCrashed || t >= 11) break;
                    if (inputs.length && t >= inputs[0][0])
                        api.setControls(inputs.shift()[1]);
                }
                const { plane } = api.pause();
                frames.sort((a, b) => b.ms - a.ms);
                return {
                    detailedAtlas,
                    airborne: plane.isAirborne,
                    turn: plane.yawAngle - start,
                    count: frames.length,
                    median: frames[Math.floor(frames.length / 2)]?.ms,
                    worst: frames.slice(0, 10)
                };
            });
            await info.attach('Frame times', {
                body: JSON.stringify(result, null, 2),
                contentType: 'application/json'
            });
            expect(result.detailedAtlas).toBe(true);
            expect(result.airborne).toBe(true);
            expect(result.turn).toBeGreaterThan(1.3);
            // Compare against the local cadence, with floors for high-refresh
            // displays. A single freeze matters even if p99 looks excellent.
            const { median, worst } = result;
            expect(worst[0].ms, JSON.stringify(worst)).toBeLessThan(
                Math.max(100, 5 * median)
            );
            expect(
                worst.filter((f) => f.ms >= Math.max(50, 3 * median)).length
            ).toBeLessThan(3);
        } finally {
            await page.close();
        }
    });
}
