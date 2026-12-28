import { test, expect } from '@playwright/test';
import { requireWebGPU } from './quality.js';

// Automation and pinned quality bypass live calibration. Use a fresh picker
// and wait for the real High to Ultra change on a fast desktop.
test('WebGPU can increase shadow resolution without a long frame', async ({
    page
}, info) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 840 });
    await page.goto('/3d-plane/?seed=2026&renderer=webgpu');
    await page.locator('[data-mission=al-dhafra]').click();
    await page.locator('#fly-button').click();
    await page.locator('#gulf-range').waitFor({ timeout: 40000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    const canvas = page.locator('canvas[data-backend]');
    requireWebGPU((await canvas.getAttribute('data-backend')) === 'webgpu');
    await expect(page.locator('#graphics-quality')).toHaveValue('auto');
    const result = await page.evaluate(async () => {
        const surface = document.querySelector('canvas[data-backend]');
        const picker = document.querySelector('#graphics-quality');
        const frames = [];
        const start = performance.now();
        let change = -1;
        let manual = false;
        let previous = start;
        while (change < 0 || frames.length < change + 30) {
            await new Promise(requestAnimationFrame);
            const now = performance.now();
            frames.push({ t: now - start, ms: now - previous });
            previous = now;
            if (change >= 0) continue;
            if (surface.dataset.quality === 'ultra') {
                change = frames.length - 1;
            } else if (frames.length >= 270 || now - start > 6000) {
                // A 60 Hz display cannot pass Auto's 13 ms median gate.
                // Exercise the same resize there via the manual setting.
                manual = true;
                change = frames.length;
                picker.value = 'ultra';
                picker.dispatchEvent(new Event('change'));
            }
        }
        const sorted = frames.map((f) => f.ms).sort((a, b) => a - b);
        return {
            manual,
            median: sorted[Math.floor(sorted.length / 2)],
            transition: frames.slice(Math.max(0, change - 1), change + 30),
            worst: frames.sort((a, b) => b.ms - a.ms).slice(0, 10)
        };
    });
    await info.attach('shadow-resize', {
        body: JSON.stringify(result, null, 2),
        contentType: 'application/json'
    });
    await expect(canvas).toHaveAttribute('data-quality', 'ultra');
    await expect(canvas).toHaveAttribute('data-backend', 'webgpu');
    const { transition, median } = result;
    const trace = JSON.stringify(result);
    expect(Math.max(...transition.map((f) => f.ms)), trace).toBeLessThan(
        Math.max(100, 5 * median)
    );
    expect(
        transition.filter((f) => f.ms >= Math.max(50, 3 * median)).length,
        trace
    ).toBeLessThan(3);
});
