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
            const paths = [];
            page.on('request', (request) =>
                paths.push(new URL(request.url()).pathname)
            );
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
            expect(
                paths.filter((path) => /\/(?:life|map)\.json$/.test(path))
            ).toEqual([]);
            const renderer = await page
                .locator('canvas[data-backend]')
                .getAttribute('data-backend');
            expect(paths.some((path) => path.endsWith('/collision.gz'))).toBe(
                false
            );
            expect(
                paths.some((path) => /\/contact--?\d+,-?\d+\.gz$/.test(path))
            ).toBe(true);
            for (const asset of [
                'region.gz',
                renderer === 'webgpu' ? 'ground-meta.gz' : '3072.webp',
                '2048.webp'
            ]) {
                expect(
                    paths.filter((path) =>
                        path.endsWith('/' + mission + '/' + asset)
                    )
                ).toHaveLength(1);
            }
            expect(
                paths.some((path) => /\/[bs]-?\d+,-?\d+\.gz$/.test(path))
            ).toBe(true);
            expect(
                paths.some((path) => /\/m(?:8|16|32)-\d+\.gz$/.test(path))
            ).toBe(false);
            if (mission === 'paris')
                expect(
                    paths.some((path) => path.endsWith('/aircraft/rafale.glb'))
                ).toBe(false);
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

for (const city of ['paris', 'tehran'])
    test(
        city +
            ' keeps flying during a failed district load and map zoom only requests map detail',
        async ({ page }, info) => {
            test.setTimeout(80000);
            const errors = [],
                paths = [];
            let failed = '',
                attempts = 0;
            page.on('pageerror', (err) => errors.push(err.message));
            await page.route(
                new RegExp(
                    '/cities/[^/]+/' + city + '/[bs]-?[0-9]+,-?[0-9]+[.]gz$'
                ),
                async (route) => {
                    const url = route.request().url();
                    if (!failed) failed = url;
                    if (failed === url && ++attempts === 1)
                        return route.fulfill({ status: 503, body: 'Retry' });
                    await new Promise((resolve) => setTimeout(resolve, 80));
                    await route.continue();
                }
            );
            page.on('request', (req) =>
                paths.push(new URL(req.url()).pathname)
            );
            await page.goto('/3d-plane/?mission=' + city + '&quality=standard');
            await expect(page.locator('#scenery-loading')).toHaveCount(0, {
                timeout: 35000
            });
            if (city === 'tehran') {
                await page.locator('[data-loadout=mixed]').tap();
                await page.locator('.range-confirm').tap();
            }
            await expect
                .poll(() => attempts, { timeout: 15000 })
                .toBeGreaterThan(1);
            await page.waitForFunction(
                () =>
                    JSON.parse(
                        document.documentElement.dataset.sceneryStats || '{}'
                    ).cityPending === 0
            );
            const count = paths.length;
            await page.getByRole('button', { name: 'Open full map' }).tap();
            const canvas = page.locator('#world-map-canvas');
            for (const scale of [6, 10, 16]) {
                await canvas.evaluate((el, zoom) => {
                    const rect = el.getBoundingClientRect();
                    el.dispatchEvent(
                        new Event('gesturestart', { cancelable: true })
                    );
                    const e = new Event('gesturechange', { cancelable: true });
                    Object.assign(e, {
                        scale: zoom / Number(el.dataset.zoom),
                        clientX: rect.x + rect.width / 2,
                        clientY: rect.y + rect.height / 2
                    });
                    el.dispatchEvent(e);
                }, scale);
                await expect
                    .poll(
                        async () => {
                            const m = JSON.parse(
                                (await canvas.getAttribute(
                                    'data-detail-metrics'
                                )) || '{}'
                            );
                            return (
                                m.ready &&
                                m.pending === 0 &&
                                m.tiles > 0 &&
                                Number(
                                    await canvas.getAttribute('data-zoom')
                                ) === scale
                            );
                        },
                        { timeout: 12000 }
                    )
                    .toBe(true);
                await page.screenshot({
                    path: info.outputPath(city + '-' + scale + '.jpg'),
                    scale: 'css'
                });
            }
            const viewed = paths.slice(count);
            for (const k of [8, 16, 32])
                expect(
                    viewed.some((url) =>
                        url.includes('/' + city + '/m' + k + '-')
                    )
                ).toBe(true);
            expect(
                viewed.filter((url) =>
                    new RegExp(
                        '/' + city + '/[bst]-?[0-9]+,-?[0-9]+[.]gz$'
                    ).test(url)
                )
            ).toEqual([]);
            expect(errors).toEqual([]);
        }
    );

for (const mission of ['saint-cyr', 'luxeuil']) {
    test(`${mission} starts with collision and streams nearby building packages`, async ({
        page
    }) => {
        test.setTimeout(60000);
        const files = [];
        page.on('request', (request) => {
            const path = new URL(request.url()).pathname;
            if (path.includes('/' + mission + '/'))
                files.push(path.split('/').pop());
        });
        await page.goto(
            '/3d-plane/?mission=' +
                mission +
                '&quality=standard&renderer=webgpu'
        );
        await expect(page.locator('#scenery-loading')).toHaveCount(0, {
            timeout: 35000
        });
        const canvas = page.locator('canvas[data-backend]');
        await expect(canvas).toBeVisible();
        expect(files.filter((file) => file === 'region.gz')).toHaveLength(1);
        expect(files).not.toContain('collision.gz');
        expect(
            files.some((name) => /^contact--?\d+,-?\d+\.gz$/.test(name))
        ).toBe(true);
        expect(files).not.toContain('map.json');
        await expect
            .poll(() => files.some((file) => /^b-?\d+,-?\d+\.gz$/.test(file)))
            .toBe(true);
        if ((await canvas.getAttribute('data-backend')) === 'webgpu') {
            await expect
                .poll(() =>
                    files.some((file) => /^h-?\d+,-?\d+\.gz$/.test(file))
                )
                .toBe(true);
            await page.waitForFunction(
                () =>
                    JSON.parse(
                        document.documentElement.dataset.sceneryStats || '{}'
                    ).districtBytes > 0
            );
        }
    });
}
