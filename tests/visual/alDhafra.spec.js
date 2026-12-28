import { test, expect } from '@playwright/test';
import { enableTouch } from './quality.js';

test('Al Dhafra launches directly from the flight selector with live controls', async ({
    page
}, testInfo) => {
    test.setTimeout(80000);
    const privatePaths = [];
    page.on('request', (req) => {
        if (/\/(?:note|__draft)\//.test(req.url()))
            privatePaths.push(req.url());
    });
    await page.goto('/3d-plane/');
    await page.locator('[data-mission=al-dhafra]').click();
    await page.screenshot({ path: testInfo.outputPath('selector.jpg') });
    await page.getByRole('button', { name: 'Play Al Dhafra' }).click();
    await expect(page.locator('#gulf-range')).toBeVisible({ timeout: 50000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    await expect(page.locator('#gulf-wave b')).toHaveText('1');
    await expect(page.locator('#gulf-next b')).toHaveText(
        /^(?:0?1:\d\d|0?2:00)$/
    );
    for (const km of [80, 20, 160]) {
        await page.keyboard.press('q');
        await expect(page.locator('#gulf-range')).toHaveAttribute(
            'data-km',
            String(km)
        );
    }
    await page.keyboard.press('Space');
    await expect(page.locator('#gulf-hud')).toHaveAttribute(
        'data-lock',
        'seeking'
    );
    const cue = await page.locator('#gulf-track').boundingBox();
    const label = await page.locator('#gulf-track span').boundingBox();
    expect(label.y + label.height).toBeLessThan(cue.y);
    await page.keyboard.press('Escape');
    await expect(page.locator('#gulf-hud')).toHaveAttribute(
        'data-lock',
        'idle'
    );
    await expect(page.locator('#gulf-rack b')).toHaveText('8');
    await page.setViewportSize({ width: 800, height: 600 });
    const strip = await page.locator('#gulf-strip').boundingBox();
    const guide = await page.locator('#instructions-panel').boundingBox();
    const settings = await page.locator('#settings-button').boundingBox();
    expect(guide.x + guide.width).toBeLessThan(strip.x);
    expect(strip.x + strip.width).toBeLessThan(settings.x);
    await page.locator('#gulf-action').click();
    await page.locator('#gulf-cancel').click();
    await page.locator('#settings-button').click();
    await expect(page.locator('.sortie-brief')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('controls.jpg') });
    expect(privatePaths).toEqual([]);
});
test.describe('Al Dhafra on touch', () => {
    test.use({
        hasTouch: true,
        isMobile: true,
        viewport: { width: 844, height: 390 }
    });
    test('the Rafale glass replaces floating instruments and the left screen controls radar', async ({
        page
    }, testInfo) => {
        test.setTimeout(80000);
        await enableTouch(page);
        await page.goto('/3d-plane/?mission=al-dhafra');
        const range = page.locator('#gulf-range');
        await expect(range).toBeVisible({ timeout: 50000 });
        const camera = page.locator('#camera-shortcut');
        await camera.tap();
        await expect(page.locator('#cockpit-overlay')).toHaveAttribute(
            'data-interior',
            'rafale',
            { timeout: 15000 }
        );
        await expect(range).toBeHidden();
        await expect(page.locator('#flight-data')).toBeHidden();
        await page.touchscreen.tap(333, 285);
        await expect(range).toHaveAttribute('data-km', '80');
        await page.keyboard.press('q');
        await expect(range).toHaveAttribute('data-km', '20');
        await page.locator('#gulf-action').tap();
        await expect(page.locator('#gulf-cancel')).toBeVisible();
        await expect(page.locator('#gulf-search')).toBeHidden();
        await expect(page.locator('#gulf-track')).toBeHidden();
        await page.screenshot({ path: testInfo.outputPath('glass.jpg') });
        await camera.tap();
        await expect(range).toBeVisible();
        await expect(page.locator('#flight-data')).toBeVisible();
        await expect(page.locator('#gulf-search')).toBeVisible();
        await page.locator('#gulf-cancel').tap();
    });
    test('compact instruments stay clear of radar after rotation', async ({
        page
    }, testInfo) => {
        test.setTimeout(80000);
        await enableTouch(page);
        await page.goto('/3d-plane/?mission=al-dhafra');
        const range = page.locator('#gulf-range');
        await expect(range).toBeVisible({ timeout: 50000 });
        await range.tap();
        await page.setViewportSize({ width: 320, height: 568 });
        await expect(page.locator('#orientation-warning')).toBeVisible();
        await expect(range).toBeHidden();
        await page.setViewportSize({ width: 568, height: 320 });
        await expect(range).toBeVisible();
        await expect(range).toHaveAttribute('data-km', '80');
        // Measure the full-speed layout without advancing the aircraft.
        const gap = await page.evaluate(() => {
            const speed = document.querySelector('#speed-value');
            const saved = speed.textContent;
            speed.textContent = '1830';
            const bottom = document
                .querySelector('#flight-data')
                .getBoundingClientRect().bottom;
            speed.textContent = saved;
            return (
                document.querySelector('#gulf-scope').getBoundingClientRect()
                    .top - bottom
            );
        });
        expect(gap).toBeGreaterThan(0);
        await page.locator('#settings-button').tap();
        const resume = page.locator('#close-settings');
        await expect(resume).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: testInfo.outputPath('compact.jpg') });
        await resume.tap();
        await range.tap();
        await expect(range).toHaveAttribute('data-km', '20');
    });
    test('wingmen defend while P6 stays parked through the warning, loss and fresh tarmac restart', async ({
        page
    }, testInfo) => {
        test.setTimeout(150000);
        await enableTouch(page);
        await page.goto(
            '/3d-plane/?mission=al-dhafra&automation=1&seed=1013904242'
        );
        await page.waitForFunction(
            () =>
                window.planeAutomation &&
                window.gulfGame &&
                !document.querySelector('#scenery-loading'),
            null,
            { timeout: 60000 }
        );
        async function advance(to) {
            return page.evaluate(async (t) => {
                const api = window.planeAutomation;
                let remaining = t - api.getState().simulationSeconds;
                while (remaining > 1 / 120) {
                    const seconds = Math.min(remaining, 10);
                    await api.stepAsync({ seconds });
                    remaining -= seconds;
                }
                const { state: s, mode } = window.gulfGame.stats();
                return {
                    mode,
                    wave: s.wave,
                    n: s.drones.length,
                    hits: s.impacts,
                    status: s.status,
                    pins: s.pins.length,
                    ammo: s.ammo,
                    team: s.teamScore,
                    score: s.score
                };
            }, to);
        }
        await page.locator('#gulf-range').tap();
        await expect(page.locator('#gulf-range')).toHaveAttribute(
            'data-km',
            '80'
        );
        await page.locator('#gulf-action').tap();
        await advance(0.25);
        await page.locator('#gulf-cancel').tap();
        expect(await advance(0.5)).toMatchObject({
            mode: 'endless',
            n: 4,
            wave: 1,
            ammo: 8
        });
        await page.locator('#mini-map').tap();
        await expect(page.locator('#link-count')).toHaveText('4 live');
        await page.locator('#link-next').tap();
        await expect(page.locator('#link-track')).toHaveText('S01');
        await expect(page.locator('#link-heading')).toHaveText('154°');
        await expect(page.locator('#link-speed')).toHaveText('720 km/h');
        await page.locator('#link-coverage').tap();
        await expect(page.locator('#link-coverage')).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        await page.locator('#close-world-map').tap();
        expect(
            await page.evaluate(() => window.gulfGame.stats().state.lock)
        ).toBe('idle');
        expect(await advance(480.1)).toMatchObject({
            n: 16,
            wave: 5,
            team: 4,
            score: 0
        });
        expect(await advance(3267.2)).toMatchObject({
            status: 'running',
            hits: 10,
            pins: 10
        });
        await expect(page.locator('#gulf-caption')).toContainText(
            'Encore un impact'
        );
        await page.screenshot({ path: testInfo.outputPath('warning.jpg') });
        expect(await advance(4010)).toMatchObject({
            status: 'lost',
            hits: 11,
            pins: 11
        });
        const retry = page.locator('#gulf-retry');
        await expect(retry).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath('defeat.jpg') });
        await retry.tap();
        expect(
            await page.evaluate(() => window.gulfGame.stats().picture.selected)
        ).toBeNull();
        await expect(page.locator('#gulf-wave b')).toHaveText('1');
        await expect(page.locator('#gulf-hits b')).toHaveText(/^0\//);
        await expect(page.locator('#gulf-team b')).toHaveText('0');
        await expect(page.locator('#gulf-down b')).toHaveText('0');
        await expect(page.locator('#gulf-range')).toHaveAttribute(
            'data-km',
            '160'
        );
        await expect(page.locator('#gulf-rack b')).toHaveText('8');
        expect(
            await page.evaluate(() => window.gulfGame.stats().state.pins.length)
        ).toBe(0);
    });
});

test('P6 controls taxi acceleration and braking while P5 is ahead', async ({
    page
}) => {
    test.setTimeout(80000);
    await page.goto('/3d-plane/?mission=al-dhafra&automation=1&seed=2026');
    await page.waitForFunction(
        () =>
            window.planeAutomation &&
            window.gulfGame &&
            !document.querySelector('#scenery-loading'),
        null,
        { timeout: 60000 }
    );
    const result = await page.evaluate(() => {
        const api = window.planeAutomation;
        api.setControls({ throttle: 1, boost: false, airbrake: false });
        const fast = api.step({ seconds: 2.2 }).plane;
        const p5 = window.gulfGame
            .stats()
            .picture.sensors.find((s) => s.id === 'P5');
        const gap = Math.hypot(p5.x - fast.position.x, p5.z - fast.position.z);
        const phase = p5.phase;
        api.setControls({ throttle: 0, airbrake: true });
        const stopped = api.step({ seconds: 6 }).plane;
        return {
            speed: fast.speed * 60,
            thrust: fast.thrust,
            gap,
            phase,
            stopped: stopped.speed * 60
        };
    });
    expect(result.phase).toBe('taxi');
    expect(result.gap).toBeGreaterThan(20);
    expect(result.thrust).toBe(1);
    expect(result.speed).toBeGreaterThan(11);
    expect(result.stopped).toBeCloseTo(0);
});
