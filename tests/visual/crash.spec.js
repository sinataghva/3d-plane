import { expect, test } from '@playwright/test';

for (const [mission, airframe] of [
    ['saint-cyr', 'cessna'],
    ['tehran', 'phantom'],
    ['luxeuil', 'mirage'],
    ['paris', 'rafale'],
    ['tehran', 'golden-crown'],
    ['paris', 'alpha-jet'],
    ['paris', 'atlas']
]) {
    test(
        'wreckage and unobstructed crash view for ' + airframe,
        async ({ page }, info) => {
            test.setTimeout(90000);
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            page.on('console', (m) => {
                if (m.type() === 'error') errors.push(m.text());
            });
            await page.setViewportSize({ width: 844, height: 390 });
            await page.goto(
                '/3d-plane/?mission=' +
                    mission +
                    '&visual=crash&airframe=' +
                    airframe +
                    '&impactTime=' +
                    (airframe === 'atlas' ? 1.9 : 4)
            );
            await expect(page.locator('html')).toHaveAttribute(
                'data-visual-ready',
                'true',
                { timeout: 60000 }
            );
            const stats = await page.evaluate(() =>
                JSON.parse(document.documentElement.dataset.sceneryStats)
            );
            expect(stats.wreckParts).toBeGreaterThanOrEqual(5);
            await expect(page.locator('#flight-data')).toBeHidden();
            await expect(page.locator('#touch-controls')).toBeHidden();
            const card = await page.locator('.crash-card').boundingBox();
            expect(card.y).toBeGreaterThan(390 * 0.64);
            expect(card.x).toBeGreaterThan(0);
            expect(card.x + card.width).toBeLessThan(844);
            await expect(
                page.locator('.crash-card button:visible')
            ).toHaveCount(1);
            await page.screenshot({ path: info.outputPath(airframe + '.png') });
            expect(errors).toEqual([]);
        }
    );
}

for (const mission of ['tehran', 'paris']) {
    test(
        'formation crash, switch and recovery in ' + mission,
        async ({ browser }, info) => {
            test.setTimeout(120000);
            const page = await browser.newPage({
                viewport: { width: 844, height: 390 },
                hasTouch: true,
                isMobile: true
            });
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.goto('/3d-plane/?mission=' + mission);
            await expect(page.locator('#scenery-loading')).toHaveCount(0, {
                timeout: 60000
            });
            await page.locator('#golden-crown-fly').tap();
            await page.keyboard.press('v');
            await page.evaluate(() => {
                const { display } =
                    window.goldenCrownTest || window.patrouilleTest;
                display.pilot.states[0].position.y = -display.root.position.y;
            });
            const panel = page.locator('#crash-overlay');
            await expect(panel).toBeVisible({ timeout: 15000 });
            await expect(page.locator('#cockpit-overlay')).toBeHidden();
            await page.screenshot({ path: info.outputPath('team.png') });
            await page.locator('#crash-switch').tap();
            await expect(panel).toBeHidden({ timeout: 10000 });
            if (mission === 'paris') {
                await page.evaluate(() => {
                    window.patrouilleTest.atlas.pilot.flight.position.y = 0;
                });
                await expect(panel).toBeVisible({ timeout: 15000 });
                await expect(page.locator('#crash-reason')).toHaveText(
                    'Returning to flight…'
                );
                await expect(panel).toBeHidden({ timeout: 15000 });
                await expect(
                    page.locator('#atlas-jumper-readout')
                ).toBeVisible();
            }
            await expect(page.locator('#touch-controls')).toBeVisible();
            expect(errors).toEqual([]);
            await page.close();
        }
    );
}

test('repeated crash, drag and retry on the ground', async ({ page }, info) => {
    test.setTimeout(90000);
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    for (let i = 0; i < 2; i++) {
        await page.evaluate(() => {
            window.goldenCrownTest.planeState.isCrashed = true;
        });
        await expect(page.locator('#crash-retry')).toBeVisible();
        await page.mouse.move(640, 320);
        await page.mouse.down();
        await page.mouse.move(820, 366, { steps: 5 });
        await page.mouse.up();
        await page.screenshot({ path: info.outputPath('orbit-' + i + '.png') });
        await page.locator('#crash-retry').click();
        await expect(page.locator('#crash-overlay')).toBeHidden();
        await expect(page.locator('#bomb-readout')).toContainText('24/24');
    }
});
