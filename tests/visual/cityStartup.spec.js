import { expect, test } from '@playwright/test';

// Exercise the iOS app branches. The host browser cannot reproduce iOS
// process limits, so also check the allocation sizes before the first frame.
test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 874, height: 402 },
    deviceScaleFactor: 3,
    userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'
});
const key = 'open-skies.city-start';
for (const mission of ['tehran', 'paris']) {
    test(
        'iPhone loads ' + mission + ' through the first frame and cockpit',
        async ({ page }, info) => {
            test.setTimeout(80000);
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.addInitScript(() => {
                Object.defineProperty(navigator, 'standalone', { value: true });
                window.largeTargets = [];
                if (!window.GPUDevice) return;
                const create = GPUDevice.prototype.createTexture;
                GPUDevice.prototype.createTexture = function (descriptor) {
                    const texture = create.call(this, descriptor);
                    if (texture.width * texture.height > 8 * 1024 * 1024)
                        window.largeTargets.push([
                            texture.width,
                            texture.height
                        ]);
                    return texture;
                };
            });
            await page.goto(
                '/3d-plane/?mission=' + mission + '&quality=standard'
            );
            await expect(page.locator('canvas[data-backend]')).toBeVisible({
                timeout: 50000
            });
            await expect(page.locator('#scenery-loading')).toBeHidden({
                timeout: 30000
            });
            if (mission === 'tehran') {
                await page.locator('[data-loadout=mixed]').tap();
                await page.locator('.range-confirm').tap();
            }
            await page.locator('#camera-shortcut').tap();
            await expect(page.locator('[data-interior]')).toBeAttached({
                timeout: 10000
            });
            await expect(page.locator('#runtime-fallback')).toBeHidden();
            expect(
                await page.evaluate((k) => sessionStorage.getItem(k), key)
            ).toBeNull();
            expect(await page.evaluate(() => window.largeTargets)).toEqual([]);
            expect(errors).toEqual([]);
            await page.screenshot({
                path: info.outputPath(mission + '-cockpit.jpg'),
                scale: 'css'
            });
        }
    );
}
test('a second interrupted city load stops in the flight picker', async ({
    page
}) => {
    await page.addInitScript((k) => {
        if (location.search.includes('mission=paris'))
            sessionStorage.setItem(
                k,
                JSON.stringify({
                    time: Date.now(),
                    mission: 'paris',
                    retry: true
                })
            );
    }, key);
    await page.goto('/3d-plane/?mission=paris');
    await expect(page.locator('#mission-select')).toBeVisible();
    await expect(page.locator('canvas[data-backend]')).toHaveCount(0);
});
