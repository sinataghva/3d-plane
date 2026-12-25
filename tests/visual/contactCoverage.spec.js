import { test, expect } from '@playwright/test';
import { referenceFrame } from '../../src/scenery/referenceFrame.js';
import { readRegions } from '../../scripts/scenery/regions.mjs';

// A deterministic correctness replay. Time frame stalls separately with
// departureFrameTime.spec.js, which keeps the simulation on the real clock.
async function flyTo({ seconds, pauseAtRetry = false }) {
    const api = window.planeAutomation;
    const safety = window.departureTest.world.data.city.safety;
    let state = api.getState();
    const deadline = performance.now() + 30000;
    while (state.simulationSeconds < seconds - 1e-6) {
        const previous = state;
        state = api.step({
            seconds: Math.max(
                1 / 60,
                Math.min(5, seconds - state.simulationSeconds)
            )
        });
        const { x, z } = state.plane.position;
        if (!safety.has(x, z)) throw Error('Entered an unverified cell');
        if (state.plane.isCrashed) throw Error('Unexpected impact');
        if (performance.now() > deadline)
            throw Error('Flight did not reach the checkpoint');
        // The western edge of this missing page starts at x = -14 km.
        // Arrive just before it, then wait for the test to release the retry.
        if (
            pauseAtRetry &&
            x > -15000 &&
            state.simulationSeconds === previous.simulationSeconds
        )
            break;
        await new Promise(requestAnimationFrame);
    }
    return { state, stats: safety.stats() };
}

test('Shared Saint-Cyr departure holds before a corrupt Paris contact page and flies on after retry', async ({
    page
}, info) => {
    test.setTimeout(120000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // This signed page straddles the Saint-Cyr border, on the route
    // towards the Eiffel Tower. A corrupt 200 response must not be published.
    let requests = 0,
        release;
    const retry = new Promise((resolve) => {
        release = resolve;
    });
    await page.route(/\/paris\/contact--7,2\.gz$/, async (route) => {
        if (++requests === 1)
            return route.fulfill({ status: 200, body: 'truncated' });
        await retry;
        await route.continue();
    });
    try {
        await page.goto(
            '/3d-plane/?mission=saint-cyr&coverage=shared&renderer=webgpu&quality=standard&automation=1&time=day&weather=clear'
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
        const initial = await page.evaluate(() => {
            const { world } = window.departureTest;
            const api = window.planeAutomation;
            const { plane } = api.getState();
            const { x, z } = plane.position;
            return {
                position: plane.position,
                aircraft: plane.aircraft,
                origin: world.data.origin,
                ground: world.height(x, z),
                runway: world.onRunway(x, z),
                covered: world.data.city.safety.has(x, z),
                stats: world.data.city.safety.stats()
            };
        });
        const regions = readRegions();
        const local = regions.find((r) => r.id === 'saint-cyr').grid;
        const parent = regions.find((r) => r.id === 'paris').grid;
        expect(initial.origin).toEqual(parent.origin);
        const frame = referenceFrame(parent.origin);
        const origin = frame.geographic(initial.position);
        const [south, west, north, east] = local.bounds;
        expect(origin.latitude).toBeGreaterThan(south);
        expect(origin.latitude).toBeLessThan(north);
        expect(origin.longitude).toBeGreaterThan(west);
        expect(origin.longitude).toBeLessThan(east);
        expect(initial.aircraft).toBe('cessna');
        await expect(page.locator('#golden-crown-fly')).toHaveCount(0);
        expect(initial.runway && initial.covered).toBe(true);
        expect(initial.position.y - initial.ground).toBeCloseTo(0.5, 2);
        expect(initial.stats.contactFailures).toBe(0);
        await page.evaluate(() => {
            const api = window.planeAutomation;
            api.setControls({ throttle: 1 });
            api.step({ seconds: 0.7 });
            api.setControls({ pitch: 0.28 });
            api.step({ seconds: 0.85 });
            api.setControls({ pitch: 0, rudder: -0.96 });
            api.step({ seconds: 4 });
            api.setControls({ rudder: 0 });
        });
        const held = await page.evaluate(flyTo, {
            seconds: 150,
            pauseAtRetry: true
        });
        await expect.poll(() => requests).toBe(2);
        await expect(page.locator('.coverage-status')).toBeVisible();
        const check = await page.evaluate(() => {
            const api = window.planeAutomation;
            const safety = window.departureTest.world.data.city.safety;
            return {
                state: api.step({ seconds: 1 }),
                stats: safety.stats(),
                ready: safety.has(-13999, 4700)
            };
        });
        expect(check.ready).toBe(false);
        expect(check.stats.contactFailures).toBe(1);
        expect(check.stats.contactHolds).toBeGreaterThan(0);
        expect(check.state.simulationSeconds).toBe(
            held.state.simulationSeconds
        );
        expect(check.state.plane.position).toEqual(held.state.plane.position);
        expect(held.state.plane.position.x).toBeLessThan(-14000);
        release();
        await expect(page.locator('.coverage-status')).toHaveCount(0);
        const arrival = await page.evaluate(flyTo, { seconds: 400 });
        const { position } = arrival.state.plane;
        const target = frame.local(48.8584, 2.2945);
        expect(
            Math.hypot(position.x - target.x, position.z - target.z)
        ).toBeLessThan(500);
        expect(
            Math.hypot(
                position.x - initial.position.x,
                position.z - initial.position.z
            )
        ).toBeGreaterThan(17000);
        expect(frame.geographic(position).longitude).toBeGreaterThan(east);
        expect(arrival.state.plane.isAirborne).toBe(true);
        expect(arrival.stats.contactFailures).toBe(1);
        expect(requests).toBe(2);
        await expect(canvas).toHaveAttribute('data-backend', 'webgpu');
        await info.attach('Shared coverage replay', {
            body: JSON.stringify({ initial, held, arrival }),
            contentType: 'application/json'
        });
        await page.screenshot({
            path: info.outputPath('shared-paris-arrival.jpg')
        });
        expect(errors).toEqual([]);
    } finally {
        release();
    }
});
