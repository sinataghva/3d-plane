import { test, expect } from '@playwright/test';

for (const accelerated of [false, true]) {
    test(`graphics startup and resize with WebGPU ${accelerated ? 'requested' : 'absent'}`, async ({
        page
    }, info) => {
        if (!accelerated)
            await page.addInitScript(() =>
                Object.defineProperty(navigator, 'gpu', { value: undefined })
            );
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
            if (
                /invalid shader|validation error|invalid command buffer|error while parsing WGSL/i.test(
                    m.text()
                )
            )
                errors.push(m.text());
        });
        await page.goto(
            '/3d-plane/?mission=luxeuil&automation=1' +
                (accelerated ? '&quality=ultra&renderer=webgpu' : '')
        );
        await page.waitForFunction(() => window.planeAutomation);
        const canvas = page.locator('canvas[data-backend]');
        const backend = await canvas.getAttribute('data-backend');
        const adapter = await page.evaluate(
            async () => !!(await navigator.gpu?.requestAdapter())
        );
        expect(backend).toBe(accelerated && adapter ? 'webgpu' : 'webgl2');
        await expect(canvas).toHaveAttribute(
            'data-quality',
            accelerated ? 'ultra' : 'standard'
        );
        await expect(page.locator('#graphics-quality')).toHaveValue(
            accelerated ? 'ultra' : 'auto'
        );
        await page.setViewportSize({ width: 900, height: 600 });
        await expect
            .poll(() => canvas.evaluate((el) => el.clientWidth))
            .toBe(900);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: info.outputPath(backend + '.png') });
        expect(errors).toEqual([]);
    });
}

test('WebGPU draws the Mirage vapor effect at sunset', async ({
    page
}, info) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (
            m.type() === 'error' ||
            /validation error|invalid command buffer/i.test(m.text())
        )
            errors.push(m.text());
    });
    await page.goto(
        '/3d-plane/?mission=luxeuil&visual=mach&time=sunset&renderer=webgpu'
    );
    await page.waitForSelector('canvas[data-backend]');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 45000
    });
    await page.waitForTimeout(500);
    await expect(page.locator('#runtime-fallback')).toBeHidden();
    await page.screenshot({ path: info.outputPath('mach.png') });
    expect(errors).toEqual([]);
});

test('changing shadow resolution keeps the initialized renderer and a running simulation', async ({
    page
}) => {
    await page.goto('/3d-plane/?mission=luxeuil&renderer=webgpu');
    await page.waitForFunction(
        () => window.document.documentElement.dataset.sceneryStats
    );
    const canvas = page.locator('canvas[data-backend]');
    const backend = await canvas.getAttribute('data-backend');
    for (const quality of ['standard', 'ultra', 'high', 'standard']) {
        const previous = await page.evaluate((q) => {
            const select = document.querySelector('#graphics-quality');
            select.value = q;
            select.dispatchEvent(new Event('change'));
            return JSON.parse(document.documentElement.dataset.sceneryStats)
                .waterAnimationTime;
        }, quality);
        await page.waitForFunction(
            (t) =>
                JSON.parse(
                    document.documentElement.dataset.sceneryStats || '{}'
                ).waterAnimationTime >
                t + 0.2,
            previous
        );
        await expect(canvas).toHaveAttribute('data-quality', quality);
        await expect(canvas).toHaveAttribute('data-backend', backend);
        expect(page.url()).not.toContain('recovery=device');
    }
});
