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
        for (const { size, grid, contrast } of Object.values(results)) {
            expect(size, report).toEqual([1748, 804]);
            expect(grid.hud, report).toBeLessThan(0.55);
            for (const region of scene)
                expect(grid[region], report).toBeLessThan(0.6);
            expect(contrast, report).toBeGreaterThan(55);
        }

        await page.locator('#settings-button').tap();
        await page.locator('[aria-controls="deck-systems"]').tap();
        const scale = page.locator('#render-resolution');
        const readout = page.locator('#render-size');
        await expect(scale).toHaveValue('2');
        await expect(page.locator('#graphics-backend')).toHaveText('WebGPU');
        await expect(readout).toHaveText('1748×804');
        await page.screenshot({ path: info.outputPath('systems.png') });
        await page.getByRole('button', { name: 'Previous Resolution' }).tap();
        await expect(scale).toHaveValue('1.5');
        await picker.selectOption('standard');
        await expect(readout).toHaveText('1311×603');
        await scale.selectOption('1');
        await picker.selectOption('auto');
        await expect(readout).toHaveText('874×402');
        expect(await canvas.evaluate((c) => [c.width, c.height])).toEqual([
            874, 402
        ]);
    }
);

test('mobile fallback keeps scale across preset changes, reload and a recovery flight', async ({
    page
}, info) => {
    test.setTimeout(80000);
    await enableTouch(page);
    const url =
        '/3d-plane/?mission=saint-cyr&renderer=webgl&time=day&weather=clear';
    const canvas = page.locator('canvas[data-backend]');
    const resolution = page.locator('#render-resolution');
    const graphics = page.locator('#graphics-quality');
    async function open(query, scale) {
        await page.goto(url + query);
        await expect(canvas).toHaveAttribute('data-backend', 'webgl2', {
            timeout: 30000
        });
        await page.locator('#settings-button').tap();
        await page.locator('[aria-controls="deck-systems"]').tap();
        await expect(page.locator('#graphics-backend')).toHaveText('WebGL 2');
        await expect(resolution).toHaveValue(String(scale));
        await expect(canvas).toHaveJSProperty('width', 874 * scale);
        await expect(canvas).toHaveJSProperty('height', 402 * scale);
    }
    await open('', 2);
    await graphics.selectOption('standard');
    await expect(canvas).toHaveJSProperty('width', 1748);
    await resolution.selectOption('1.5');
    await graphics.selectOption('high');
    await expect(canvas).toHaveJSProperty('width', 1311);
    await open('&recovery=device&quality=standard', 1);
    await open('', 1.5);
    await expect(graphics).toHaveValue('high');
    await page.setViewportSize({ width: 402, height: 874 });
    await expect(page.locator('#render-size')).toHaveText('603×1311');
    await page.screenshot({ path: info.outputPath('portrait-systems.png') });
    await page.locator('#close-settings').tap();
});
