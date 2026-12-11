import { test, expect } from '@playwright/test';

test('Paris museum, static lineup and Atlas persist through handoff and photo mode', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?mission=paris');
    await expect(
        page.getByRole('button', { name: 'Fly Patrouille de France' })
    ).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    const snapshot = () =>
        page.evaluate(() => {
            const scene = window.patrouilleTest.display.root.parent;
            const atlas = scene.getObjectByName('Airbus A400M Atlas');
            const exhibits = scene.getObjectByName(
                'Le Bourget · museum and exhibition apron'
            );
            return {
                position: atlas.position.toArray(),
                angles: atlas.children
                    .filter((p) => p.name.includes('propeller'))
                    .map((p) => p.rotation.z),
                copies: scene.getObjectsByProperty('name', atlas.name).length,
                stands: exhibits.children.map((o) => o.name).filter(Boolean)
            };
        });
    const radar = page.locator('#mini-map-canvas');
    const atlasRadarX = () =>
        radar.evaluate((canvas) => {
            const { data } = canvas
                .getContext('2d')
                .getImageData(0, 0, canvas.width, canvas.height);
            let total = 0,
                count = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (
                    data[i] === 103 &&
                    data[i + 1] === 239 &&
                    data[i + 2] === 172
                ) {
                    total += (i / 4) % canvas.width;
                    count++;
                }
            }
            return count ? total / count : -1;
        });
    await expect.poll(atlasRadarX).toBeGreaterThan(0);
    const startX = await atlasRadarX();
    await expect
        .poll(async () => Math.abs((await atlasRadarX()) - startX))
        .toBeGreaterThan(1);
    await radar.screenshot({ path: info.outputPath('rafale-radar.png') });
    const first = await snapshot();
    expect(first.copies).toBe(1);
    expect(first.angles).toHaveLength(4);
    for (const id of [
        '747-128',
        'A380',
        'Mercure',
        'CL-215',
        'Ariane 1',
        'Ariane 5',
        'F-35A',
        'F-15E',
        'C-17',
        'Falcon 6X'
    ])
        expect(first.stands.filter((name) => name.includes(id))).toHaveLength(
            1
        );
    await page
        .getByRole('button', { name: 'Fly Patrouille de France' })
        .click();
    await expect
        .poll(async () => (await snapshot()).position)
        .not.toEqual(first.position);
    await expect.poll(atlasRadarX).toBeGreaterThan(0);
    await radar.screenshot({ path: info.outputPath('patrouille-radar.png') });
    await page.locator('#photo-button').click();
    await expect(page.locator('#photo-exit')).toBeVisible();
    const paused = await snapshot();
    await page.waitForTimeout(300);
    expect(await snapshot()).toEqual(paused);
    await page.locator('#photo-exit').click();
    await expect
        .poll(async () => (await snapshot()).angles)
        .not.toEqual(paused.angles);
    const atlasButton = page.getByRole('button', { name: 'Fly A400M Atlas' });
    await expect(atlasButton).toBeVisible();
    await atlasButton.click();
    const back = page.getByRole('button', { name: 'Return to Rafale' });
    await expect(back).toBeVisible();
    await expect
        .poll(() =>
            page.evaluate(() => {
                const kmh =
                    window.patrouilleTest.atlas.pilot.flight.speed * 216;
                return Math.abs(
                    Number(document.querySelector('#speed-value').textContent) -
                        kmh
                );
            })
        )
        .toBeLessThan(2);
    const active = () =>
        page.evaluate(() => window.patrouilleTest.playable.flight.aircraft);
    expect(await active()).toBe('atlas');
    await page.keyboard.down('ArrowRight');
    await expect
        .poll(() =>
            page.evaluate(() => window.patrouilleTest.playable.flight.rollAngle)
        )
        .toBeGreaterThan(0.45);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.press('g');
    expect(
        await page.evaluate(
            () => window.patrouilleTest.atlas.pilot.flight.gearDown
        )
    ).toBe(false);
    await page.keyboard.press('c');
    await expect(page.locator('#photo-exit')).toBeVisible();
    const frozen = await snapshot();
    await page.keyboard.press('f');
    await page.waitForTimeout(200);
    expect(await snapshot()).toEqual(frozen);
    await page.keyboard.press('c');
    await back.click();
    expect(
        await page.evaluate(() => window.patrouilleTest.atlas.pilot.mode)
    ).toBe('return');
    await page.keyboard.down('f');
    await page.keyboard.down('f');
    await page.keyboard.up('f');
    expect(await active()).toBe('alpha-jet');
    await page.keyboard.press('f');
    expect(await active()).toBe('atlas');
    await page.keyboard.press('f');
    await expect(page.locator('#golden-crown-fly')).toBeVisible();
    expect((await snapshot()).copies).toBe(1);
    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', {
            configurable: true,
            value: true
        });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    const hidden = await snapshot();
    await page.waitForTimeout(200);
    expect(await snapshot()).toEqual(hidden);
    await page.evaluate(() => {
        Reflect.deleteProperty(document, 'hidden');
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect
        .poll(async () => (await snapshot()).position)
        .not.toEqual(hidden.position);
    await page.goto('/3d-plane/?mission=luxeuil');
    await expect(page).toHaveTitle(/Luxeuil/);
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    await page.goto('/3d-plane/?mission=paris');
    await expect(
        page.getByRole('button', { name: 'Fly Patrouille de France' })
    ).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    expect((await snapshot()).copies).toBe(1);
});
