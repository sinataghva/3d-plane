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
