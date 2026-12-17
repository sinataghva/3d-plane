import { test, expect } from '@playwright/test';

test('Paris starts on the Le Bourget runway and opens its locally rendered regional map', async ({
    page
}, info) => {
    const errors = [];
    const otherScenery = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
        if (
            /\/data\/(tehran|luxeuil|saint-cyr)\/(?:map\.json|elevation\.json|fabric\.png)(?:\?|$)/.test(
                r.url()
            )
        )
            otherScenery.push(r.url());
    });
    await page.goto('/3d-plane/?mission=paris&automation=1');
    await expect(
        page.getByRole('button', { name: 'Take control' })
    ).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    const start = await page.evaluate(() => window.planeAutomation.getState());
    expect(start.altitudeMeters).toBe(0);
    expect(start.plane.isAirborne).toBe(false);
    await page.screenshot({ path: info.outputPath('paris-runway.png') });
    await page.getByRole('button', { name: 'Open full map' }).click();
    await expect(page.locator('#world-map')).toBeVisible();
    await expect(page.locator('#world-map-canvas')).toHaveAttribute(
        'aria-label',
        /Paris.*Le Bourget.*Charles de Gaulle.*Orly/
    );
    await page.screenshot({ path: info.outputPath('paris-region.png') });
    expect(errors).toEqual([]);
    expect(otherScenery).toEqual([]);
});

test('Paris loads the Seine layer for the Saint-Cloud bridge and moorings', async ({
    page
}, info) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const river = page.waitForResponse('**/data/paris/seine.json');
    await page.goto(
        '/3d-plane/?mission=paris&visual=paris-saint-cloud&time=day'
    );
    expect((await river).ok()).toBe(true);
    await expect(page.locator('html')).toHaveAttribute(
        'data-visual-ready',
        'true',
        {
            timeout: 80000
        }
    );
    await page.screenshot({ path: info.outputPath('paris-saint-cloud.png') });
    expect(errors).toEqual([]);
});

test('Rafale rotates at Le Bourget and trims after a banked pull', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?mission=paris&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation), null, {
        timeout: 60000
    });
    const result = await page.evaluate(() => {
        const api = window.planeAutomation;
        api.setControls({ throttle: 1, boost: true });
        api.step({ seconds: 3.5 });
        api.setControls({ pitch: 0.35 });
        api.step({ seconds: 1.6 });
        const takeoff = api.getState();
        api.setControls({ pitch: 0, gearDown: false });
        api.step({ seconds: 4 });
        api.setControls({ roll: 0.75, pitch: 0.55 });
        api.step({ seconds: 0.5 });
        api.setControls({ roll: 0 });
        api.step({ seconds: 0.7 });
        return { takeoff, pull: api.getState() };
    });
    expect(result.takeoff.plane.isAirborne).toBe(true);
    expect(result.pull.plane.gForce).toBeGreaterThan(4);
    expect(result.pull.plane.rollAngle).toBeGreaterThan(0.9);
    await page.screenshot({ path: info.outputPath('rafale-turn.png') });
    const recovery = await page.evaluate(() => {
        const api = window.planeAutomation;
        api.setControls({ pitch: 0 });
        api.step({ seconds: 0.1 });
        const correction = api.getState().plane.rafale.canard;
        api.step({ seconds: 2 });
        return { correction, plane: api.getState().plane };
    });
    expect(recovery.correction).toBeLessThan(0);
    expect(recovery.plane.rafale.canard).toBeGreaterThan(0);
    expect(Math.abs(recovery.plane.rafale.alphaRate)).toBeLessThan(0.02);
    expect(Math.abs(recovery.plane.rollAngle)).toBeLessThan(0.03);
    expect(recovery.plane.isCrashed).toBe(false);
    await page.screenshot({ path: info.outputPath('rafale-recovered.png') });
});

test('Rafale warns during a slow banked pull and clears on recovery', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?mission=paris&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation), null, {
        timeout: 60000
    });
    await page.evaluate(() => {
        const api = window.planeAutomation;
        api.setControls({ throttle: 1, boost: true });
        api.step({ seconds: 3.5 });
        api.setControls({ pitch: 0.35 });
        api.step({ seconds: 1.6 });
        api.setControls({
            throttle: 0.2,
            boost: false,
            gearDown: false,
            pitch: 1,
            roll: 0.75
        });
        api.step({ seconds: 0.6 });
    });
    const warning = page.locator('#warning-banner');
    await expect(warning).toBeVisible();
    await expect(warning).toContainText('Low speed');
    await expect(warning).toContainText('Ease the stick and add thrust');
    await page.screenshot({ path: info.outputPath('rafale-low-speed.png') });
    await page.evaluate(() => {
        const api = window.planeAutomation;
        api.setControls({ throttle: 1, boost: true, pitch: 0, roll: 0 });
        api.step({ seconds: 2 });
    });
    await expect(warning).toBeHidden();
});
