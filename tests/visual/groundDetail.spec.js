import { test, expect } from '@playwright/test';
for (const mission of ['saint-cyr', 'luxeuil'])
    test(`${mission} ground detail changes by quality and stays bounded in flight`, async ({
        page
    }, info) => {
        test.setTimeout(90000);
        await page.goto(`/3d-plane/?mission=${mission}&automation=1`);
        await page.waitForFunction(() => Boolean(window.planeAutomation));
        await page.waitForFunction(
            () =>
                JSON.parse(
                    document.documentElement.dataset.sceneryStats || '{}'
                ).groundDetailVisible > 0
        );
        await page.waitForTimeout(2500);
        const initial = await page.evaluate(() =>
            JSON.parse(document.documentElement.dataset.sceneryStats)
        );
        expect(initial.groundDetailTiles).toBeLessThanOrEqual(80);
        await page.screenshot({ path: info.outputPath('high-ground.png') });
        await page.evaluate((jet) => {
            const a = window.planeAutomation;
            a.setControls({ throttle: 1, boost: jet });
            a.step({ seconds: jet ? 10 : 1 });
            a.setControls({ pitch: jet ? 0.12 : 0.3 });
            a.step({ seconds: jet ? 3 : 1 });
            a.setControls({ pitch: 0, gearDown: false });
            a.step({ seconds: 10 });
        }, mission === 'luxeuil');
        expect(
            (await page.evaluate(() => window.planeAutomation.getState())).plane
                .isAirborne
        ).toBe(true);
        await page.waitForTimeout(2500);
        await page.screenshot({ path: info.outputPath('high-flight.png') });
        await page.locator('#settings-button').click();
        await page
            .getByRole('button', { name: 'Systems', exact: true })
            .click();
        await page.locator('#graphics-quality').selectOption('standard');
        await page.waitForFunction(
            () =>
                JSON.parse(
                    document.documentElement.dataset.sceneryStats || '{}'
                ).groundDetailVisible <= 26
        );
        await page.locator('#graphics-quality').selectOption('ultra');
        await expect(page.locator('canvas[data-quality]')).toHaveAttribute(
            'data-quality',
            'ultra'
        );
        await page.waitForFunction(() => {
            const count = JSON.parse(
                document.documentElement.dataset.sceneryStats || '{}'
            ).groundDetailVisible;
            return count > 0 && count <= 58;
        });
        await page.locator('#graphics-quality').selectOption('high');
        await page.waitForTimeout(5000);
        const end = await page.evaluate(() =>
            JSON.parse(document.documentElement.dataset.sceneryStats)
        );
        expect(end.groundDetailTiles).toBeLessThanOrEqual(80);
        expect(end.groundDetailGeometries).toBeLessThanOrEqual(80 * 12);
    });
for (const mission of ['saint-cyr', 'luxeuil'])
    test(`mobile ${mission} detail stays readable on the runway and in flight`, async ({
        browser
    }, info) => {
        test.setTimeout(60000);
        const context = await browser.newContext({
            hasTouch: true,
            isMobile: true,
            viewport: { width: 844, height: 390 }
        });
        const page = await context.newPage();
        await page.goto(`/3d-plane/?mission=${mission}&automation=1`);
        await page.waitForFunction(() => Boolean(window.planeAutomation));
        await page.waitForFunction(
            () =>
                JSON.parse(
                    document.documentElement.dataset.sceneryStats || '{}'
                ).groundDetailVisible > 0
        );
        await page.waitForTimeout(2000);
        await page.screenshot({ path: info.outputPath('mobile-ground.png') });
        await page.evaluate((jet) => {
            const a = window.planeAutomation;
            a.setControls({ throttle: 1, boost: jet });
            a.step({ seconds: jet ? 10 : 1 });
            a.setControls({ pitch: jet ? 0.12 : 0.3 });
            a.step({ seconds: jet ? 3 : 1 });
            a.setControls({ pitch: 0, gearDown: false });
            a.step({ seconds: 8 });
        }, mission === 'luxeuil');
        await page.waitForTimeout(2000);
        await page.screenshot({ path: info.outputPath('mobile-flight.png') });
        expect(
            (await page.evaluate(() => window.planeAutomation.getState())).plane
                .isCrashed
        ).toBe(false);
        await context.close();
    });

test('detail cache stays capped across travel, fades at altitude, and disposes', async ({
    page
}) => {
    test.setTimeout(60000);
    await page.goto('/3d-plane/?mission=luxeuil&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation));
    const result = await page.evaluate(async () => {
        const { createGroundDetail } =
            await import('/3d-plane/src/scenery/groundDetail.js');
        // Vite may append an HMR timestamp; read the running game's singleton.
        const geographyUrl = performance
            .getEntriesByType('resource')
            .map((r) => r.name)
            .find((n) => /\/src\/scenery\/geography\.js(?:\?|$)/.test(n));
        const { getGeography } = await import(geographyUrl);
        const world = getGeography();
        const detail = createGroundDetail(world);
        let maximum = 0;
        for (let n = 0; n < 12; n++) {
            const x = world.spawn.x + n * 700,
                z = world.spawn.z + n * 350;
            for (let i = 0; i < 30; i++) {
                detail.update({ x, y: world.height(x, z) + 5, z }, 'high', 0.1);
                maximum = Math.max(maximum, detail.stats().groundDetailTiles);
            }
        }
        for (let i = 0; i < 80; i++)
            detail.update(
                { x: world.spawn.x, y: 6000, z: world.spawn.z },
                'high',
                0.1
            );
        const atAltitude = detail.stats();
        detail.dispose();
        return { maximum, atAltitude, disposed: detail.stats() };
    });
    expect(result.maximum).toBeLessThanOrEqual(80);
    expect(result.atAltitude.groundDetailVisible).toBe(0);
    expect(result.disposed.groundDetailTiles).toBe(0);
});

test('baked runway ends match the mesh and adjacent tiles share a continuous fade', async ({
    page
}) => {
    await page.goto('/3d-plane/?mission=luxeuil&automation=1');
    const result = await page.evaluate(async () => {
        const { createGeographicCanvas } =
            await import('/3d-plane/src/map/cartography.js');
        const { paintFeature, detailRegion } =
            await import('/3d-plane/src/map/detailMap.js');
        const { createGroundDetail } =
            await import('/3d-plane/src/scenery/groundDetail.js');
        const runway = {
            id: 'test',
            kind: 'runway',
            line: true,
            surface: 'asphalt',
            width: 40,
            points: [
                [100, 250],
                [1900, 250]
            ],
            holes: []
        };
        const world = {
            minX: 0,
            minZ: 0,
            width: 2000,
            depth: 500,
            height: () => 0,
            terrainSegments: 16,
            data: { airfield: 'LFSX', features: [runway] }
        };
        const canvas = () => document.createElement('canvas');
        const base = createGeographicCanvas(
            world,
            world.width,
            false,
            canvas()
        );
        const fine = canvas();
        fine.width = world.width + 4;
        fine.height = world.depth + 4;
        paintFeature(
            fine.getContext('2d'),
            runway,
            1,
            0,
            0,
            detailRegion(world)
        );
        // Sample off the centreline, just inside and outside each threshold.
        function ends(surface, offset) {
            const ctx = surface.getContext('2d');
            const pixel = (x) =>
                ctx.getImageData(x + offset, 257 + offset, 1, 1).data.join();
            return [90, 110, 1890, 1910].map((x) => pixel(x) === pixel(20));
        }
        const detail = createGroundDetail(world);
        // From x=200 the third tile is already in the balanced LOD fade.
        for (let i = 0; i < 35; i++)
            detail.update({ x: 200, y: 15, z: 250 }, 'balanced', 0.1);
        const layers = [];
        detail.group.traverseVisible((o) => {
            if (o.material) layers.push(o.material);
        });
        const pavement = layers.filter((m) => m.userData.kind === 'asphalt');
        const blend = pavement[0]?.userData.roadBlend;
        const shared =
            !!blend &&
            layers.every(
                (m) => m.userData.roadBlend === blend && !m.depthWrite
            );
        const opacity = pavement.map((m) => m.opacity);
        detail.dispose();
        return { base: ends(base, 0), fine: ends(fine, 2), shared, opacity };
    });
    expect(result.base).toEqual([true, false, false, true]);
    expect(result.fine).toEqual(result.base);
    expect(result.opacity.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...result.opacity)).toBeGreaterThan(0.99);
    expect(result.shared).toBe(true);
});
