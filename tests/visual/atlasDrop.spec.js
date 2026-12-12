import { test, expect } from '@playwright/test';

test('Atlas rejects a low press, opens a chute after freefall, and preserves it across handoff', async ({
    page
}, info) => {
    test.setTimeout(90000);
    await page.goto('/3d-plane/?mission=paris');
    await expect(page.locator('#golden-crown-fly')).toBeVisible({
        timeout: 60000
    });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    await page.keyboard.press('f');
    await page.keyboard.press('f');
    const height = (y) =>
        page.evaluate((y) => {
            window.patrouilleTest.atlas.pilot.flight.position.y = y;
        }, y);
    const count = () =>
        page.evaluate(
            () =>
                window.patrouilleTest.atlas.jumpers.group.children.filter(
                    (j) => j.visible
                ).length
        );
    const toast = page.locator('#golden-crown-toast');
    const loadout = page.locator('#atlas-jumper-readout');
    await expect(loadout).toBeVisible();
    await expect(loadout).toHaveText('Jumpers 30/30');
    await height(85);
    await page.keyboard.down('Space');
    await expect(toast).toHaveText('Raise altitude to drop jumpers.');
    await page.screenshot({ path: info.outputPath('too-low.png') });
    await height(450);
    await expect(toast).toBeHidden();
    await page.keyboard.down('Space');
    expect(await count()).toBe(0);
    await page.keyboard.up('Space');
    await page.keyboard.press('Space');
    await expect(toast).toHaveText('Jumper away');
    await expect.poll(count).toBe(1);
    await expect(loadout).toHaveText('Jumpers 29/30');
    const opened = () =>
        page.evaluate(() => {
            const canopy =
                window.patrouilleTest.atlas.jumpers.group.children[0]
                    .children[1];
            return canopy.visible && canopy.scale.x === 1;
        });
    await expect.poll(opened).toBe(true);
    await page.keyboard.press('c');
    await expect(page.locator('#photo-exit')).toBeVisible();
    const position = () =>
        page.evaluate(() =>
            window.patrouilleTest.atlas.jumpers.group.children[0].position.toArray()
        );
    const frozen = await position();
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    expect(await position()).toEqual(frozen);
    await page.keyboard.press('c');
    await page.keyboard.press('f');
    await expect(page.locator('#golden-crown-fly')).toBeVisible();
    await expect(loadout).toBeHidden();
    expect(await count()).toBe(1);
    await expect.poll(position).not.toEqual(frozen);
    await page.locator('#settings-button').click();
    await page.locator('#restart-button').click();
    await expect.poll(count).toBe(0);
});
