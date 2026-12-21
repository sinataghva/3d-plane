import { test, expect } from '@playwright/test';

for (const touch of [false, true])
    test(
        'Follow the latest Mk-82 through impact · ' +
            (touch ? 'touch' : 'keyboard'),
        async ({ browser }, info) => {
            test.setTimeout(90000);
            const page = await browser.newPage(
                touch
                    ? {
                          viewport: { width: 844, height: 390 },
                          isMobile: true,
                          hasTouch: true
                      }
                    : { viewport: { width: 1280, height: 720 } }
            );
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.goto('/3d-plane/?mission=tehran');
            await expect(page.locator('#scenery-loading')).toHaveCount(0, {
                timeout: 60000
            });
            await page
                .locator(
                    touch ? '[data-loadout=mixed]' : '[data-loadout=bombs]'
                )
                .click();
            await page.locator('.range-confirm').click();
            const ui = page.locator('#range-ui'),
                button = page.locator('.range-follow');
            await expect(button).toBeHidden();
            if (!touch) await page.keyboard.press('v');
            await page.evaluate(() => {
                const { planeState: s } = window.goldenCrownTest;
                s.position.y += 185;
                Object.assign(s, {
                    speed: 2.4,
                    verticalSpeed: 0,
                    isAirborne: true,
                    gearDown: false,
                    gearExtension: 0,
                    thrust: 0.65
                });
            });
            const drop = () =>
                touch
                    ? page.locator('.touch-fire').tap()
                    : page.keyboard.press('Space');
            const shot = (name) =>
                page.screenshot({ path: info.outputPath(name + '.png') });
            await drop();
            await expect(button).toBeVisible();
            if (touch) {
                const session = await page.context().newCDPSession(page);
                const box = await button.boundingBox();
                await session.send('Input.dispatchTouchEvent', {
                    type: 'touchStart',
                    touchPoints: [
                        { x: box.x + box.width / 2, y: box.y + box.height / 2 }
                    ]
                });
                await expect(ui).toHaveClass(/following/);
                await shot('touch-follow');
                await session.send('Input.dispatchTouchEvent', {
                    type: 'touchEnd',
                    touchPoints: []
                });
                await expect(ui).not.toHaveClass(/following/);
                await expect(button).toBeVisible();
            } else {
                await page.keyboard.down('u');
                await expect(ui).toHaveClass(/following/);
                await expect(page.locator('#cockpit-overlay')).toBeHidden();
                await page.waitForTimeout(1000);
                await shot('falling');
                await page.mouse.move(640, 360);
                await page.mouse.move(800, 398, { steps: 5 });
                await shot('orbit');
                await page.keyboard.up('u');
                await expect(ui).not.toHaveClass(/following/);
                await expect(
                    page.locator('#cockpit-overlay[data-interior="phantom"]')
                ).toBeVisible();
                await drop();
                await page.keyboard.down('u');
                await expect(ui).toHaveClass(/following/);
                await page.waitForFunction(
                    () => window.goldenCrownTest.planeState.bombs.active === 1
                );
                await expect(button).toHaveText('Follow · Look around');
                await shot('second-drop');
                await expect(button).toHaveText('Impact', { timeout: 15000 });
                await page.waitForTimeout(350);
                await expect(ui).toHaveClass(/following/);
                await shot('impact');
                await expect(ui).not.toHaveClass(/following/);
                await expect(button).toBeHidden();
                await expect(
                    page.locator('#cockpit-overlay[data-interior="phantom"]')
                ).toBeVisible();
                await page.keyboard.up('u');
                await shot('return');
            }
            expect(errors).toEqual([]);
            await page.close();
        }
    );
