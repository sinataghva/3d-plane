import { test, expect } from '@playwright/test';

for (const touch of [false, true]) {
    test.describe(touch ? 'touch' : 'keyboard', () => {
        test.use(
            touch
                ? {
                      isMobile: true,
                      hasTouch: true,
                      viewport: { width: 844, height: 390 }
                  }
                : {}
        );
        test('a delayed Rafale interior never flashes the old gauge panel', async ({
            page
        }, info) => {
            test.setTimeout(80000);
            let release;
            const hold = new Promise((resolve) => {
                release = resolve;
            });
            let requests = 0;
            await page.route('**/cockpits/rafale.glb', async (route) => {
                requests++;
                await hold;
                await route.continue();
            });
            await page.goto(
                '/3d-plane/?mission=al-dhafra&automation=1&seed=2026&time=day&weather=clear'
            );
            await page.waitForFunction(
                () =>
                    window.planeAutomation &&
                    !document.querySelector('#scenery-loading'),
                null,
                { timeout: 55000 }
            );
            await page.addStyleTag({
                content: '.automation-status{display:none!important}'
            });
            const camera = page.locator('#camera-mode-value');
            const overlay = page.locator('#cockpit-overlay');
            const view = () =>
                touch
                    ? page.locator('#camera-shortcut').tap()
                    : page.keyboard.press('v');
            const frames = () =>
                page.evaluate(async () => {
                    for (let i = 0; i < 5; i++)
                        await new Promise(requestAnimationFrame);
                });
            await page.evaluate(() => {
                window.panelFlashes = 0;
                function watch() {
                    if (
                        document.querySelector(
                            '#cockpit-overlay:not([hidden]):not([data-interior])'
                        )
                    )
                        window.panelFlashes++;
                    requestAnimationFrame(watch);
                }
                watch();
            });
            expect(requests).toBe(0);
            try {
                await view();
                await expect.poll(() => requests).toBe(1);
                await frames();
                await page.screenshot({ path: info.outputPath('pending.jpg') });
                await expect(overlay).toBeHidden({ timeout: 500 });
                await expect(camera).toHaveText('Chase');
                if (touch) {
                    await view();
                    await expect(camera).toHaveText('Orbit');
                }
            } finally {
                release();
            }
            if (touch) {
                await page.waitForLoadState('networkidle');
                await frames();
                await expect(camera).toHaveText('Orbit');
                await view();
                await view();
            }
            await expect(overlay).toHaveAttribute('data-interior', 'rafale', {
                timeout: 15000
            });
            await expect(camera).toHaveText('Cockpit');
            await frames();
            await page.screenshot({ path: info.outputPath('cockpit.jpg') });
            expect(await page.evaluate(() => window.panelFlashes)).toBe(0);
            expect(requests).toBe(1);
        });
    });
}
