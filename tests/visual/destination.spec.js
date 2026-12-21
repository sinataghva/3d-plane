import { test, expect } from '@playwright/test';
for (const mobile of [false, true])
    test.describe(mobile ? 'touch destination' : 'desktop destination', () => {
        test.use(
            mobile
                ? {
                      hasTouch: true,
                      isMobile: true,
                      viewport: { width: 844, height: 390 }
                  }
                : {}
        );
        test('select, fly toward, replace, clear and reset a destination', async ({
            page
        }, info) => {
            test.setTimeout(60000);
            await page.goto('/3d-plane/?mission=luxeuil&automation=1');
            await page.waitForFunction(() => Boolean(window.planeAutomation));
            await page.getByRole('button', { name: 'Open full map' }).click();
            const canvas = page.locator('#world-map-canvas');
            const box = await canvas.boundingBox();
            await canvas.click({
                position: { x: box.width / 2, y: box.height / 2 }
            });
            await expect(page.locator('#clear-destination')).toBeEnabled();
            const first = JSON.parse(
                await canvas.getAttribute('data-destination')
            );
            expect(Number.isFinite(first.y)).toBe(true);
            await page.screenshot({
                path: info.outputPath('destination-map.png')
            });
            await page.locator('#close-world-map').click();
            await expect(page.locator('#destination-guidance')).toBeVisible();
            await page.screenshot({
                path: info.outputPath('destination-beacon.png')
            });
            await page.evaluate(() => {
                const a = window.planeAutomation;
                a.setControls({ throttle: 1, boost: true });
                a.step({ seconds: 10 });
                a.setControls({ pitch: 0.12 });
                a.step({ seconds: 3 });
                a.setControls({ pitch: 0, gearDown: false });
                a.step({ seconds: 8 });
            });
            expect(
                (await page.evaluate(() => window.planeAutomation.getState()))
                    .plane.isAirborne
            ).toBe(true);
            await page.screenshot({
                path: info.outputPath('destination-flight.png')
            });
            await page.getByRole('button', { name: 'Open full map' }).click();
            await canvas.click({
                position: { x: box.width / 2 + 35, y: box.height / 2 + 25 }
            });
            const next = JSON.parse(
                await canvas.getAttribute('data-destination')
            );
            expect(next.x).not.toBe(first.x);
            await page.locator('#clear-destination').click();
            await expect(canvas).toHaveAttribute('data-destination', '');
            await expect(page.locator('#destination-guidance')).toBeHidden();
            await canvas.click({
                position: { x: box.width / 2, y: box.height / 2 }
            });
            await page.locator('#close-world-map').click();
            await page.evaluate(() => window.planeAutomation.reset());
            await expect(page.locator('#destination-guidance')).toBeHidden();
        });
    });

test('Tehran destination follows the Golden Crown leader and then the F-4', async ({
    page
}, info) => {
    test.setTimeout(180000);
    await page.goto('/3d-plane/?mission=tehran');
    const fly = page.locator('#golden-crown-fly');
    await expect(fly).toBeVisible({ timeout: 120000 });
    await page.evaluate(() => window.goldenCrownTest.display.seek(18));
    await fly.click();
    await page.getByRole('button', { name: 'Open full map' }).click();
    const canvas = page.locator('#world-map-canvas');
    const position = await canvas.evaluate(async (map) => {
        const { destinationProjection } =
            await import('/3d-plane/src/map/destination.js');
        // Use the running game's module, including any Vite timestamp.
        const geographyUrl = performance
            .getEntriesByType('resource')
            .map((r) => r.name)
            .find((url) => /\/src\/scenery\/geography\.js(?:\?|$)/.test(url));
        const { getGeography } = await import(geographyUrl);
        const { position, yawAngle } = window.goldenCrownTest.playable.flight;
        return destinationProjection(
            map.clientWidth,
            map.clientHeight,
            getGeography()
        ).point(
            position.x + 4000 * Math.cos(yawAngle),
            position.z - 4000 * Math.sin(yawAngle)
        );
    });
    await canvas.click({ position });
    const pin = JSON.parse(await canvas.getAttribute('data-destination'));
    await page.locator('#close-world-map').click();

    const label = page.locator('#destination-guidance b');
    const beaconVisible = () =>
        page.evaluate(
            () =>
                window.goldenCrownTest.display.root.parent.getObjectByName(
                    'destination-beacon'
                ).visible
        );
    await expect.poll(beaconVisible).toBe(true);
    const distanceKm = async () =>
        Number((await label.innerText()).match(/([\d.]+) km$/)?.[1]);
    const start = await distanceKm();
    await expect.poll(distanceKm, { timeout: 20000 }).toBeLessThan(start);
    await page.screenshot({
        path: info.outputPath('golden-crown-destination.png')
    });

    await page.getByRole('button', { name: 'Photo mode', exact: true }).click();
    await expect.poll(beaconVisible).toBe(false);
    await expect(label).toBeHidden();
    await page
        .getByRole('button', { name: 'Return to flying', exact: true })
        .click();
    await expect.poll(beaconVisible).toBe(true);
    const leader = await page.evaluate(() => ({
        position: window.goldenCrownTest.display.target().toArray(),
        text: document.querySelector('#destination-guidance b').textContent
    }));
    function expected([x, y, z]) {
        const meters = Math.hypot(pin.x - x, pin.y - y, pin.z - z);
        return (
            'Destination · ' +
            (meters >= 1000
                ? (meters / 1000).toFixed(1) + ' km'
                : Math.round(meters) + ' m')
        );
    }
    expect(leader.text).toBe(expected(leader.position));
    await page.locator('#golden-crown-return').click();
    const f4 = await page.evaluate(
        () => window.goldenCrownTest.planeState.position
    );
    await expect(label).toHaveText(expected([f4.x, f4.y, f4.z]));
});
