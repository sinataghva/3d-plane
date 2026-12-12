import { test, expect } from '@playwright/test';

for (const mobile of [false, true])
    test(
        'Paris live handoff and Éclatement ' +
            (mobile ? 'on touch' : 'on keyboard'),
        async ({ browser }, info) => {
            const context = await browser.newContext({
                viewport: mobile
                    ? { width: 852, height: 393 }
                    : { width: 1280, height: 720 },
                hasTouch: mobile,
                isMobile: mobile,
                baseURL: info.project.use.baseURL
            });
            try {
                const page = await context.newPage(),
                    errors = [];
                page.on('pageerror', (e) => errors.push(e.message));
                await page.goto('/3d-plane/?mission=paris');
                const enter = page.getByRole('button', {
                        name: 'Fly Patrouille de France'
                    }),
                    atlas = page.getByRole('button', {
                        name: 'Fly A400M Atlas'
                    }),
                    back = page.getByRole('button', {
                        name: 'Return to Rafale'
                    });
                await expect(enter).toBeVisible({ timeout: 60000 });
                await expect(page.locator('#scenery-loading')).toHaveCount(0);
                await page.screenshot({ path: info.outputPath('runway.png') });
                const start = await page.evaluate(() => ({
                    ...window.patrouilleTest.planeState.position
                }));
                await enter.click();
                await expect(atlas).toBeVisible();
                const ready = () =>
                    page.evaluate(
                        () => window.patrouilleTest.display.pilot.status
                    );
                await expect
                    .poll(ready, { timeout: 25000 })
                    .toBe('Éclatement · Space');
                if (mobile)
                    await page
                        .getByRole('button', { name: 'Formation maneuver' })
                        .tap();
                else await page.keyboard.press('Space');
                await expect.poll(ready).toBe('Éclatement');
                await expect
                    .poll(
                        () =>
                            page.evaluate(
                                () =>
                                    window.patrouilleTest.display.pilot
                                        .diagnostics.formationBlend
                            ),
                        { timeout: 18000 }
                    )
                    .toBeGreaterThan(0.9);
                await page.screenshot({
                    path: info.outputPath('eclatement.png')
                });
                if (mobile) await atlas.tap();
                else await page.keyboard.press('f');
                await expect(back).toBeVisible();
                await expect(page.locator('#jet-controls')).toBeHidden();
                const drop = page.getByRole('button', { name: 'Drop jumper' });
                if (mobile) {
                    await expect(drop).toBeVisible();
                    await expect(
                        page.getByText('Jumpers 30/30', { exact: true })
                    ).toBeVisible();
                    const setHeight = (y) =>
                        page.evaluate((y) => {
                            window.patrouilleTest.atlas.pilot.flight.position.y =
                                y;
                        }, y);
                    const hint = page.locator('#golden-crown-toast');
                    await setHeight(85);
                    await drop.tap();
                    await expect(hint).toHaveText(
                        'Raise altitude to drop jumpers.'
                    );
                    await page.screenshot({
                        path: info.outputPath('touch-too-low.png')
                    });
                    await setHeight(420);
                    await drop.tap();
                    await expect(hint).toHaveText('Jumper away');
                } else await expect(drop).toBeHidden();
                if (mobile) {
                    const power = page.getByRole('slider', {
                        name: 'Atlas power percent'
                    });
                    await power.fill('78');
                    await expect(power).toHaveValue('78');
                }
                await page.screenshot({
                    path: info.outputPath('atlas-chase.png')
                });
                await back.click();
                expect(
                    await page.evaluate(() => ({
                        ...window.patrouilleTest.planeState.position
                    }))
                ).toEqual(start);
                await expect(enter).toBeVisible();
                await page
                    .getByRole('button', { name: 'Open full map' })
                    .click();
                await expect(
                    page.getByText(/Blue: Patrouille Alpha Jets/)
                ).toBeVisible();
                await page.screenshot({ path: info.outputPath('map.png') });
                expect(errors).toEqual([]);
            } finally {
                await context.close();
            }
        }
    );
