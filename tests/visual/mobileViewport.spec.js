import { test, expect } from '@playwright/test';
import { enableTouch, requireWebGPU } from './quality.js';

test('mobile viewport, hit targets, compact HUD and home screen assets', async ({
    browser
}, info) => {
    test.setTimeout(60000);
    const context = await browser.newContext({
        viewport: { width: 852, height: 393 },
        isMobile: true,
        hasTouch: true
    });
    const page = await context.newPage();
    await page.goto('/3d-plane/?mission=luxeuil&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation));
    for (const size of [
        { width: 393, height: 852 },
        { width: 852, height: 393 }
    ])
        await page.setViewportSize(size);
    await page.waitForTimeout(500);
    const result = await page.evaluate(() => {
        const selectors = [
            '.touch-fire',
            '#touch-throttle',
            '#gear-button',
            '#settings-button',
            '#mini-map'
        ];
        return selectors.map((selector) => {
            const el = document.querySelector(selector),
                r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(
                r.x + r.width / 2,
                r.y + r.height / 2
            );
            return {
                selector,
                aligned: hit === el || el.contains(hit),
                inside:
                    r.x >= 0 &&
                    r.y >= 0 &&
                    r.right <= innerWidth &&
                    r.bottom <= innerHeight
            };
        });
    });
    expect(result.every((r) => r.aligned && r.inside)).toBe(true);
    const hud = await page.locator('#flight-data').boundingBox();
    expect(hud.height).toBeLessThan(130);
    expect(hud.y).toBeLessThan(15);
    await page.locator('#mobile-data-toggle').tap();
    await expect(page.locator('#mobile-data-toggle')).toHaveAttribute(
        'aria-expanded',
        'true'
    );
    await page.locator('#mobile-data-toggle').tap();
    await page.locator('.touch-fire').tap();
    await page.locator('.touch-fire').tap();
    expect(await page.evaluate(() => visualViewport.scale)).toBe(1);
    expect(await page.evaluate(() => getSelection().toString())).toBe('');
    await expect(page.locator('.mini-map-header')).toHaveCount(0);
    const manifestURL = await page
        .locator('link[rel="manifest"]')
        .getAttribute('href');
    expect(manifestURL).toBe('/3d-plane/manifest.webmanifest');
    const manifest = await (await page.request.get(manifestURL)).json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    const iconURL = await page
        .locator('link[rel="apple-touch-icon"]')
        .getAttribute('href');
    expect(iconURL).toBe('/3d-plane/icons/apple-touch-icon.png');
    expect((await page.request.get(iconURL)).headers()['content-type']).toBe(
        'image/png'
    );
    await page.screenshot({ path: info.outputPath('mobile.png') });
    await context.close();
});

test('joystick cancels native tap defaults and releases after repeated touch input', async ({
    browser
}, info) => {
    const context = await browser.newContext({
        viewport: { width: 852, height: 393 },
        isMobile: true,
        hasTouch: true
    });
    const page = await context.newPage();
    await page.goto('/3d-plane/?mission=luxeuil&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation));
    const stick = page.locator('[data-stick]');
    const cancelled = await stick.evaluate((el) =>
        ['touchstart', 'touchmove', 'touchend', 'dblclick'].map(
            (type) =>
                !el.dispatchEvent(
                    type.startsWith('touch')
                        ? new TouchEvent(type, {
                              bubbles: true,
                              cancelable: true
                          })
                        : new MouseEvent(type, {
                              bubbles: true,
                              cancelable: true
                          })
                )
        )
    );
    expect(cancelled).toEqual([true, true, true, true]);
    const box = await stick.boundingBox();
    const touch = await context.newCDPSession(page);
    for (let i = 0; i < 4; i++) {
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [
                { x: box.x + box.width * 0.7, y: box.y + box.height * 0.35 }
            ]
        });
        await expect(stick).toHaveAttribute('data-active', 'true');
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: []
        });
        await expect(stick).toHaveAttribute('data-active', 'false');
    }
    expect(await page.evaluate(() => visualViewport.scale)).toBe(1);
    await expect(page.locator('body')).not.toHaveClass(/has-runtime-error/);
    await page.screenshot({ path: info.outputPath('joystick-taps.png') });
    await context.close();
});

test('mobile page-wide double taps are cancelled outside the joystick', async ({
    browser
}) => {
    const context = await browser.newContext({
        viewport: { width: 852, height: 393 },
        isMobile: true,
        hasTouch: true
    });
    const page = await context.newPage();
    await page.goto('/3d-plane/?mission=luxeuil&automation=1');
    await page.waitForFunction(() => Boolean(window.planeAutomation));
    const result = await page.evaluate(() => {
        const targets = [
            document.body,
            document.querySelector('.touch-flight-stick'),
            document.querySelector('#flight-data'),
            document.querySelector('#canvas-container')
        ];
        return targets.map((el) => {
            const t = new Touch({
                identifier: 1,
                target: el,
                clientX: 400,
                clientY: 150
            });
            const tap = () => {
                el.dispatchEvent(
                    new TouchEvent('touchstart', {
                        bubbles: true,
                        touches: [t],
                        changedTouches: [t]
                    })
                );
                return !el.dispatchEvent(
                    new TouchEvent('touchend', {
                        bubbles: true,
                        cancelable: true,
                        touches: [],
                        changedTouches: [t]
                    })
                );
            };
            tap();
            return tap();
        });
    });
    expect(result).toEqual([true, true, true, true]);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        'content',
        /maximum-scale=1/
    );
    await context.close();
});

test(
    'mobile chase camera recovers when the canvas layout settles after rotation',
    { tag: '@quality' },
    async ({ browser }, info) => {
        test.setTimeout(60000);
        const landscape = { width: 852, height: 393 };
        const portrait = { width: 393, height: 852 };
        const page = await browser.newPage({
            viewport: landscape,
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 3
        });
        try {
            await enableTouch(page);
            await page.goto(
                '/3d-plane/?mission=tehran&automation=1&renderer=webgpu&quality=auto&time=day&weather=clear'
            );
            expect(
                await page.evaluate(
                    () => matchMedia('(pointer: coarse)').matches
                )
            ).toBe(true);
            await page.waitForFunction(
                () =>
                    window.planeAutomation &&
                    window.departureTest &&
                    !document.querySelector('#scenery-loading')
            );
            const canvas = page.locator('canvas[data-backend]');
            const gpu = await page.evaluate(
                async () => !!(await navigator.gpu?.requestAdapter())
            );
            requireWebGPU(gpu);
            await expect(canvas).toHaveAttribute('data-backend', 'webgpu');
            await page.evaluate(async () => {
                const api = window.planeAutomation;
                api.setControls({ throttle: 1, boost: true });
                await api.stepAsync({ seconds: 10 });
                api.setControls({ pitch: 0.3 });
                await api.stepAsync({ seconds: 3 });
                api.setControls({ pitch: 0, boost: false, throttle: 0.6 });
                await api.stepAsync({ seconds: 8 });
            });
            expect(
                await page.evaluate(
                    () => window.planeAutomation.getState().altitudeMeters
                )
            ).toBeGreaterThan(100);
            const framing = () =>
                canvas.evaluate((el) => {
                    const { camera } = window.departureTest;
                    const r = el.getBoundingClientRect();
                    const p = camera.userData.flightPosition
                        .clone()
                        .project(camera);
                    return {
                        width: r.width,
                        height: r.height,
                        buffer: [el.width, el.height],
                        aspect: camera.aspect,
                        x: Math.round(r.left + ((1 + p.x) * r.width) / 2),
                        y: Math.round(r.top + ((1 - p.y) * r.height) / 2)
                    };
                });
            const initial = await framing();
            expect(initial.buffer).toEqual([
                landscape.width * 2,
                landscape.height * 2
            ]);
            expect(initial.y).toBeGreaterThan(landscape.height * 0.4);
            expect(initial.y).toBeLessThan(landscape.height * 0.6);
            const container = page.locator('#canvas-container');
            for (const height of [portrait.height, 320]) {
                await page.setViewportSize(portrait);
                await expect.poll(framing).toMatchObject({
                    ...portrait,
                    aspect: portrait.width / portrait.height
                });
                // Model a late dynamic viewport update. The window has rotated
                // while the flight container still reports an intermediate height.
                await container.evaluate(
                    (el, h) => (el.style.height = h + 'px'),
                    height
                );
                await page.setViewportSize(landscape);
                await expect
                    .poll(() => canvas.evaluate((el) => el.clientWidth))
                    .toBe(landscape.width);
                await container.evaluate((el) =>
                    el.style.removeProperty('height')
                );
                await expect.poll(framing).toEqual(initial);
            }
            await page.screenshot({
                path: info.outputPath('chase-after-rotation.png'),
                scale: 'css'
            });
        } finally {
            await page.close();
        }
    }
);
