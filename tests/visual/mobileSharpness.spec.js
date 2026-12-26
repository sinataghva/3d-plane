import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test } from '@playwright/test';
import { enableTouch, requireWebGPU } from './quality.js';

test.use({
    viewport: { width: 874, height: 402 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
    userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'
});

// At this fixed loadout camera, the two I strokes flank x=407 CSS px.
// Average six CSS rows across the stems and measure the light gap against
// the weaker stroke. Allow subpixel shifts in the rasterized outlines.
function separation(ctx) {
    const { data } = ctx.getImageData(403 * 3, 133 * 3, 24, 18);
    const columns = Array(24).fill(0);
    for (let i = 0; i < data.length; i += 4)
        columns[(i / 4) % 24] +=
            (data[i] + data[i + 1] + data[i + 2]) / (3 * 18);
    let contrast = 0;
    for (let i = 8; i <= 14; i++) {
        const left = Math.min(...columns.slice(i - 5, i - 1));
        const right = Math.min(...columns.slice(i + 2, i + 6));
        contrast = Math.max(contrast, columns[i] - Math.max(left, right));
    }
    return Math.round(contrast);
}

// On a 3x display, stretching a 1x canvas makes edges change slope
// predominantly every third device pixel. Measure that repeating grid,
// independent of its offset, on both axes. The HTML panel is a control.
const regions = {
    aircraft: [298, 95, 355, 85],
    runway: [60, 140, 220, 88],
    buildings: [237, 55, 104, 34],
    hud: [231, 240, 133, 77]
};
function gridShare(ctx, [x, y, width, height]) {
    const w = width * 3,
        h = height * 3;
    const { data } = ctx.getImageData(x * 3, y * 3, w, h);
    const energy = [0, 0, 0];
    for (let row = 0; row < h - 2; row++)
        for (let col = 0; col < w - 2; col++) {
            const i = 4 * (row * w + col) + 1;
            const curvature = (step) =>
                Math.abs(data[i] - 2 * data[i + step] + data[i + 2 * step]);
            energy[col % 3] += curvature(4);
            energy[row % 3] += curvature(4 * w);
        }
    return Math.max(...energy) / energy.reduce((a, b) => a + b);
}

test(
    'mobile WebGPU compares whole-scene pixelation with the HTML overlay',
    { tag: '@quality' },
    async ({ page }, info) => {
        test.setTimeout(60000);
        await enableTouch(page);
        // Automation skips the actual loadout camera.
        await page.goto(
            '/3d-plane/?mission=tehran&time=day&weather=clear&renderer=webgpu'
        );
        requireWebGPU(
            await page.evaluate(
                async () => !!(await navigator.gpu?.requestAdapter())
            )
        );
        expect(
            await page.evaluate(
                () =>
                    matchMedia('(pointer:coarse)').matches &&
                    devicePixelRatio === 3
            )
        ).toBe(true);
        await expect(page.locator('#scenery-loading')).toHaveCount(0, {
            timeout: 45000
        });
        await expect(page.locator('.range-confirm')).toBeVisible();
        const canvas = page.locator('canvas[data-backend]');
        await expect(canvas).toHaveAttribute('data-backend', 'webgpu');
        const picker = page.locator('#graphics-quality');
        await expect(picker).toHaveValue('auto');
        const results = {};
        for (const choice of ['auto', 'standard', 'high', 'ultra']) {
            if (choice !== 'auto') {
                await picker.evaluate((el, v) => {
                    el.value = v;
                    el.dispatchEvent(new Event('change'));
                }, choice);
                await expect(canvas).toHaveAttribute('data-quality', choice);
            }
            await page.evaluate(
                () =>
                    new Promise((done) =>
                        requestAnimationFrame(() => requestAnimationFrame(done))
                    )
            );
            if (choice === 'auto')
                await expect(canvas).toHaveAttribute(
                    'data-quality',
                    'standard'
                );
            const path = info.outputPath(choice + '-scene.png');
            const image = await loadImage(
                await page.screenshot({ path, scale: 'device' })
            );
            await info.attach('Scene and HUD ' + choice, {
                path,
                contentType: 'image/png'
            });
            expect([image.width, image.height]).toEqual([2622, 1206]);
            const ctx = createCanvas(image.width, image.height).getContext(
                '2d'
            );
            ctx.drawImage(image, 0, 0);
            const grid = Object.fromEntries(
                Object.entries(regions).map(([name, area]) => [
                    name,
                    gridShare(ctx, area)
                ])
            );
            const size = await canvas.evaluate((c) => [c.width, c.height]);
            results[choice] = { size, grid, contrast: separation(ctx) };
        }
        const report = JSON.stringify(results);
        await info.attach('World and HUD measurements', {
            body: report,
            contentType: 'application/json'
        });
        // On this viewport the 1x world scores 0.72–0.83, the browser
        // overlay about 0.40 and the 1.5x and 2x world 0.33–0.42.
        const scene = ['aircraft', 'runway', 'buildings'];
        for (const [choice, scale] of Object.entries({
            auto: 2,
            standard: 1,
            high: 1.5,
            ultra: 2
        })) {
            const { size, grid } = results[choice];
            expect(size, report).toEqual([874 * scale, 402 * scale]);
            expect(grid.hud, report).toBeLessThan(0.55);
            for (const region of scene)
                expect(grid[region], report).toBeLessThan(
                    choice === 'standard' ? 0.92 : 0.6
                );
        }
        // On Metal the gaps measured 26, 38 and 94. Allow for differences in
        // antialiasing while catching smeared letters or a missing stencil.
        for (const [choice, minimum] of Object.entries({
            auto: 55,
            standard: 15,
            high: 22,
            ultra: 55
        }))
            expect(results[choice].contrast, report).toBeGreaterThan(minimum);
    }
);
