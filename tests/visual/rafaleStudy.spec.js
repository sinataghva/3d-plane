import { test, expect } from '@playwright/test';

const preview = '/3d-plane/experiments/rafale/';

test('Rafale study keeps the selected camera when changing renderer or aircraft', async ({
    page
}, info) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // A bad WebGPU pipeline can submit blank frames without a JS exception.
    page.on('console', (message) => {
        if (
            /Error while parsing WGSL|Invalid RenderPipeline|Invalid ShaderModule|Destroyed texture|THREE.WebGLProgram: Shader Error/i.test(
                message.text()
            )
        )
            errors.push(message.text());
    });
    await page.goto(preview + '#A');
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-mode', 'A', { timeout: 30000 });
    await page.selectOption('#view', 'side');
    for (const mode of ['B', 'C']) {
        await page.locator('button[data-mode="' + mode + '"]').click();
        await expect(body).toHaveAttribute('data-mode', mode, {
            timeout: 15000
        });
        await expect(page.locator('#view')).toHaveValue('side');
        await page.screenshot({ path: info.outputPath(mode + '.png') });
    }
    await page.click('#reset');
    if (
        await page.evaluate(async () =>
            Boolean(await navigator.gpu?.requestAdapter())
        )
    ) {
        await page.keyboard.press('d');
        await expect(body).toHaveAttribute('data-mode', 'D', {
            timeout: 30000
        });
        await expect(page.locator('#backend')).toHaveText('WebGPU');
        await expect(page.locator('#load')).toContainText('ms', {
            timeout: 20000
        });
        await page.screenshot({ path: info.outputPath('gpu.png') });
        // Revisit WebGPU after WebGL has drawn shadows. The orbit selector
        // can update even when the displayed frame is frozen.
        await page.keyboard.press('c');
        await expect(body).toHaveAttribute('data-mode', 'C');
        await page.keyboard.press('d');
        await expect(body).toHaveAttribute('data-mode', 'D');
        const clip = { x: 360, y: 240, width: 560, height: 240 };
        const before = await page.screenshot({ clip });
        await page.mouse.move(600, 340);
        await page.mouse.down();
        await page.mouse.move(760, 410, { steps: 5 });
        await page.mouse.up();
        await expect
            .poll(async () => before.equals(await page.screenshot({ clip })))
            .toBe(false);
        await page.locator('#effects input').uncheck();
    } else {
        await page.keyboard.press('d');
        await expect(page.locator('#status')).toContainText('WebGPU');
        await expect(body).toHaveAttribute('data-mode', 'C');
    }
    await page.keyboard.press('a');
    await expect(body).toHaveAttribute('data-mode', 'A');
    await page.click('#play');
    await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(600, 340);
    await page.mouse.down();
    await page.mouse.move(640, 350, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('#play')).toHaveAttribute(
        'aria-pressed',
        'false'
    );
    await expect(page.locator('#view')).toHaveValue('free');
    expect(errors).toEqual([]);
});

test('Rafale study touch controls and WebGPU unavailability', async ({
    browser
}, info) => {
    const page = await browser.newPage({
        viewport: { width: 844, height: 390 },
        hasTouch: true
    });
    try {
        await page.addInitScript(() =>
            Object.defineProperty(navigator, 'gpu', { value: undefined })
        );
        await page.goto(preview + '#D');
        await expect(page.locator('body')).toHaveAttribute('data-mode', 'C', {
            timeout: 25000
        });
        await expect(page.locator('#backend')).toHaveText('WebGL 2');
        await page.locator('[data-mode="B"]').tap();
        await expect(page.locator('body')).toHaveAttribute('data-mode', 'B');
        await page.locator('#hide').tap();
        await expect(page.locator('nav')).toBeHidden();
        await page.touchscreen.tap(420, 180);
        await expect(page.locator('nav')).toBeVisible();
        for (const [width, height] of [
            [844, 390],
            [390, 844]
        ]) {
            await page.setViewportSize({ width, height });
            await page.locator('#reset').tap();
            await expect(page.locator('nav')).toBeInViewport({ ratio: 1 });
            await page.screenshot({
                path: info.outputPath('touch-' + width + '.png')
            });
        }
    } finally {
        await page.close();
    }
});
