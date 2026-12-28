import { expect, test } from '@playwright/test';
import { readRegions } from '../../scripts/scenery/regions.mjs';

/** Hold the scenery download so the loading UI can be inspected reliably. */
async function holdScenery(page, region = 'tehran') {
    let release;
    const gate = new Promise((resolve) => {
        release = resolve;
    });
    await page.route(`**/cities/*/${region}/region.gz`, async (route) => {
        await gate;
        await route.continue();
    });
    return release;
}

for (const mission of readRegions().flatMap((r) =>
    r.flights.filter((f) => f.preview).map((f) => ({ ...f, title: r.title, pack: r.id }))
)) {
    const region = mission.id;
    const destination = mission.title.split(' · ')[0];

    test(`${destination} rotates photographs, pauses, reports real stages and exits on the first frame`, async ({
        page
    }, info) => {
        test.setTimeout(60000);
        const photographs = [];
        page.on('request', (request) => {
            if (/previews\/.+-loading\//.test(request.url()))
                photographs.push(request.url());
        });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.addInitScript(() => {
            // This test renders a flight. A constant random value would
            // also give Three.js textures and shader nodes identical UUIDs.
            window.loadingStages = [];
            new MutationObserver(() => {
                const text = document.querySelector(
                    '#scenery-loading [role="status"]'
                )?.textContent;
                if (text && window.loadingStages.at(-1) !== text)
                    window.loadingStages.push(text);
            }).observe(document, { childList: true, subtree: true });
        });
        const release = await holdScenery(page, mission.pack);
        try {
            await page.goto(`/3d-plane/?mission=${region}`);
            const loading = page.locator('#scenery-loading');
            await expect(loading.getByRole('status')).toHaveText(
                `Loading ${destination} scenery…`
            );
            await expect
                .poll(() =>
                    page
                        .locator('.flight-loading-slide img')
                        .evaluateAll(
                            (images) =>
                                images.filter(
                                    (img) =>
                                        img.complete && img.naturalWidth > 0
                                ).length
                        )
                )
                .toBe(3);
            await expect(
                loading.getByRole('button', { name: 'Pause slideshow' })
            ).toBeVisible();
            await loading
                .getByRole('button', { name: 'Pause slideshow' })
                .click();
            await page.evaluate(() => {
                window.loaderAnimations = [
                    ...document.querySelectorAll('.flight-loading-slide')
                ].flatMap((slide) => slide.getAnimations());
                for (const animation of window.loaderAnimations)
                    animation.currentTime = 500;
            });
            await expect(
                page.locator('.flight-loading-slide').nth(0)
            ).toHaveCSS('opacity', '1');
            expect(
                await page.evaluate(() =>
                    window.loaderAnimations.every(
                        (a) => a.playState === 'paused'
                    )
                )
            ).toBe(true);
            await page.screenshot({
                path: info.outputPath(`${region}-loading-first-desktop.png`)
            });
            // A real three-second interval must advance the photographs.
            await loading
                .getByRole('button', { name: 'Play slideshow' })
                .click();
            await expect(
                page.locator('.flight-loading-slide').nth(1)
            ).toHaveCSS('opacity', '1', { timeout: 4500 });
            await loading
                .getByRole('button', { name: 'Pause slideshow' })
                .click();
            await page.screenshot({
                path: info.outputPath(`${region}-loading-second-desktop.png`)
            });
            expect(photographs.length).toBe(3);
            expect(
                photographs.every((url) =>
                    url.includes(`/previews/${region}-loading/`)
                )
            ).toBe(true);
            release();
            await expect(loading).toHaveCount(0, { timeout: 45000 });
            expect(await page.evaluate(() => window.loadingStages)).toEqual([
                `Loading ${destination} scenery…`,
                'Preparing terrain and aircraft…',
                'Preparing your flight…'
            ]);
            expect(
                await page.evaluate(() =>
                    window.loaderAnimations.every((a) => a.playState === 'idle')
                )
            ).toBe(true);
            await expect(page.locator('#canvas-container canvas')).toHaveCount(
                1
            );
            expect(errors).toEqual([]);
        } finally {
            release();
        }
    });

    test(`${destination} mobile loading respects reduced motion and fits landscape and portrait`, async ({
        browser
    }, info) => {
        const context = await browser.newContext({
            viewport: { width: 844, height: 390 },
            isMobile: true,
            hasTouch: true,
            reducedMotion: 'reduce'
        });
        const page = await context.newPage();
        const portraitPhoto = {
            'al-dhafra': 'apron',
            paris: 'rafale-display',
            luxeuil: 'mirage-countryside',
            tehran: 'phantom-mountains'
        }[region];
        await page.addInitScript(
            (start) => {
                Math.random = () => start;
            },
            region === 'tehran' ? 0.85 : 0
        );
        const release = await holdScenery(page, mission.pack);
        try {
            await page.goto(`/3d-plane/?mission=${region}`);
            await expect(
                page.locator('.flight-loading-slide.is-first')
            ).toBeVisible();
            await expect(page.locator('.flight-loading-pause')).toBeHidden();
            expect(
                await page
                    .locator('#scenery-loading')
                    .evaluate(
                        (el) => el.getAnimations({ subtree: true }).length
                    )
            ).toBe(0);
            for (const [name, viewport] of [
                ['landscape', { width: 844, height: 390 }],
                ['portrait', { width: 390, height: 844 }]
            ]) {
                await page.setViewportSize(viewport);
                if (portraitPhoto) {
                    const image = page.locator(
                        '.flight-loading-slide.is-first img'
                    );
                    const file =
                        portraitPhoto +
                        (name === 'portrait' ? '-portrait.webp' : '.webp');
                    await expect
                        .poll(() =>
                            image.evaluate(
                                (img) =>
                                    img.complete &&
                                    img.naturalWidth > 0 &&
                                    img.currentSrc.split('/').pop()
                            )
                        )
                        .toBe(file);
                }
                for (const selector of [
                    '.flight-loading-heading',
                    '.flight-loading-slide.is-first figcaption',
                    '.flight-loading-footer'
                ]) {
                    const box = await page.locator(selector).boundingBox();
                    expect(box.x).toBeGreaterThanOrEqual(0);
                    expect(box.y).toBeGreaterThanOrEqual(0);
                    expect(box.x + box.width).toBeLessThanOrEqual(
                        viewport.width
                    );
                    expect(box.y + box.height).toBeLessThanOrEqual(
                        viewport.height
                    );
                }
                await page.screenshot({
                    path: info.outputPath(
                        `${region}-loading-mobile-${name}.png`
                    )
                });
            }
        } finally {
            release();
            await context.close();
        }
    });

    test(`${destination} touch loading can pause and resume the slideshow`, async ({
        browser
    }, info) => {
        const context = await browser.newContext({
            viewport: { width: 844, height: 390 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        const release = await holdScenery(page, mission.pack);
        try {
            await page.goto(`/3d-plane/?mission=${region}`);
            await page.getByRole('button', { name: 'Pause slideshow' }).tap();
            await expect(
                page.getByRole('button', { name: 'Play slideshow' })
            ).toBeVisible();
            await page.getByRole('button', { name: 'Play slideshow' }).tap();
            await expect(
                page.getByRole('button', { name: 'Pause slideshow' })
            ).toBeVisible();
            await page.screenshot({
                path: info.outputPath(`${region}-loading-touch.png`)
            });
        } finally {
            release();
            await context.close();
        }
    });
}

test('failed photography cannot block a flight', async ({ page }) => {
    test.setTimeout(60000);
    await page.route('**/previews/tehran-loading/*.webp', (route) =>
        route.abort()
    );
    const release = await holdScenery(page);
    try {
        await page.goto('/3d-plane/?mission=tehran');
        await expect(
            page.getByRole('heading', {
                name: 'Tehran · Mehrabad',
                exact: true
            })
        ).toBeVisible();
        await expect(
            page.locator('#scenery-loading').getByRole('status')
        ).toHaveText('Loading Tehran scenery…');
        release();
        await expect(page.locator('#scenery-loading')).toHaveCount(0, {
            timeout: 45000
        });
        await expect(page.locator('#runtime-fallback')).toBeHidden();
    } finally {
        release();
    }
});

test('scenery failures reveal the runtime fallback instead of leaving the gallery open', async ({
    page
}) => {
    await page.route('**/cities/*/tehran/region.gz', (route) =>
        route.fulfill({ status: 503, body: 'Unavailable' })
    );
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#runtime-fallback')).toBeVisible();
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
});

test('Azadi uses a high-resolution photograph on Retina and compact sources on phones', async ({
    browser
}, info) => {
    for (const [width, height, dpr, suffix, pixels] of [
        [1728, 906, 2, '-wide', [3456, 1944]],
        [874, 402, 3, '', [1920, 1080]],
        [402, 874, 3, '-portrait', [1728, 2160]]
    ]) {
        const page = await browser.newPage({
            viewport: { width, height },
            deviceScaleFactor: dpr,
            isMobile: dpr === 3,
            hasTouch: dpr === 3,
            reducedMotion: 'reduce'
        });
        const photos = [];
        page.on('request', (request) => {
            if (request.url().includes('/tehran-loading/'))
                photos.push(request.url().split('/').pop());
        });
        const release = await holdScenery(page);
        try {
            // Keep the first slide while the scenery request is held.
            await page.addInitScript(() => {
                Math.random = () => 0.1;
            });
            await page.goto('/3d-plane/?mission=tehran');
            const photo = page.locator('.flight-loading-slide.is-first img');
            await expect(photo).toBeVisible();
            expect(
                await photo.evaluate((img) => [
                    img.naturalWidth,
                    img.naturalHeight
                ])
            ).toEqual(pixels);
            expect(photos).toEqual([`phantom-azadi${suffix}.webp`]);
            await page.screenshot({
                path: info.outputPath(`azadi-${width}.png`)
            });
        } finally {
            release();
            await page.close();
        }
    }
});
