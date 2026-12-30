import { expect, test } from '@playwright/test';
import { readCatalog } from '../../scripts/missions.mjs';

const { regions, missions } = readCatalog();

// A local map can have several flight IDs and no optional layers at all.
// Discover the real catalog so a new airfield gets these checks automatically.
for (const region of regions.filter((r) => r.provider === 'local')) {
    const data = '/3d-plane/data/' + region.id + '/';
    const delivery = region.delivery?.terrain
        ? '/3d-plane/' +
          region.delivery.root +
          '/' +
          region.delivery.version +
          '/' +
          region.id +
          '/'
        : undefined;
    for (const flight of missions.filter((m) => m.region === region.id)) {
        const title = flight.title ?? region.title;
        for (const renderer of ['webgl', 'webgpu']) {
            test(`${flight.id} opens its own ${region.icao} package and map on ${renderer}`, async ({
                page
            }, info) => {
                test.setTimeout(60000);
                const errors = [],
                    packages = [],
                    files = [];
                page.on('pageerror', (e) => errors.push(e.message));
                page.on('request', (request) => {
                    const path = new URL(request.url()).pathname;
                    if (
                        path.endsWith('/region.gz') ||
                        path.endsWith('/collision.gz') ||
                        /\/contact--?\d+,-?\d+.gz$/.test(path)
                    )
                        packages.push(path.split('/').slice(-2).join('/'));
                    if (
                        path.startsWith(data) ||
                        (delivery && path.startsWith(delivery))
                    )
                        files.push(path.split('/').pop());
                });
                await page.goto(
                    `/3d-plane/?mission=${flight.id}&renderer=${renderer}&quality=standard`
                );
                const canvas = page.locator('canvas[data-backend]');
                await expect(canvas).toBeVisible({ timeout: 40000 });
                await expect(page.locator('#scenery-loading')).toBeHidden({
                    timeout: 30000
                });
                const backend = await canvas.getAttribute('data-backend');
                if (renderer === 'webgpu' && backend !== 'webgpu') {
                    const available = await page.evaluate(async () =>
                        Boolean(await navigator.gpu?.requestAdapter())
                    );
                    test.skip(!available, 'No WebGPU adapter on this host');
                }
                expect(backend).toBe(
                    renderer === 'webgl' ? 'webgl2' : 'webgpu'
                );
                await expect(page).toHaveTitle(title + ' · Open Skies');
                expect(packages).toContain(region.id + '/region.gz');
                expect(packages).not.toContain(region.id + '/collision.gz');
                // A verified empty departure sector has no contact body.
                expect(
                    packages.every((name) => name.startsWith(region.id + '/'))
                ).toBe(true);
                if (delivery) {
                    expect(files).toContain('overview.gz');
                    expect(files).toContain('terrain.json');
                    expect(files).not.toContain('map.gz');
                } else expect(files).toContain(region.sources.elevation);
                expect(files).not.toContain(region.sources.map);
                if (region.sources.life)
                    expect(files).not.toContain(region.sources.life);
                await page.screenshot({
                    path: info.outputPath(backend + '-start.jpg')
                });
                await page.locator('#mini-map').click();
                await expect(page.locator('#world-map')).toBeVisible();
                await expect(page.locator('#world-map header p')).toContainText(
                    title
                );
                await expect(
                    page.locator('#world-map a[download]')
                ).toHaveAttribute(
                    'href',
                    delivery ? delivery + 'map.gz' : data + region.sources.map
                );
                await page.screenshot({
                    path: info.outputPath(backend + '-map.jpg')
                });
                await page.locator('#close-world-map').click();
                await expect(page.locator('#runtime-fallback')).toBeHidden();
                expect(errors).toEqual([]);
            });
        }
    }
}
