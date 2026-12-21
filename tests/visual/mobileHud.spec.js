import { test, expect } from '@playwright/test';

// iPhone 17 landscape. Emulate the insets at the browser level so env()
// and the game's own safe-area variables see the same geometry.
test.use({
    viewport: { width: 874, height: 402 },
    isMobile: true,
    hasTouch: true
});
test.beforeEach(async ({ page }) => {
    test.setTimeout(120000);
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', {
        insets: { left: 62, right: 62, top: 20, bottom: 20 }
    });
});

async function start(page, mission) {
    await page.goto('/3d-plane/?mission=' + mission);
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await expect(page.locator('#settings-button')).toBeVisible();
}

async function clear(page, selectors) {
    // Sample one frame so a short radio call cannot expire between checks.
    const boxes = await page.evaluate(
        (selectors) =>
            selectors.map((selector) => {
                const element = document.querySelector(selector);
                if (!element?.checkVisibility({ checkVisibilityCSS: true }))
                    throw new Error('Missing visible HUD element ' + selector);
                return {
                    selector,
                    ...element.getBoundingClientRect().toJSON()
                };
            }),
        selectors
    );
    for (const [index, box] of boxes.entries()) {
        const { selector } = box;
        expect(box.x, selector).toBeGreaterThanOrEqual(62);
        expect(box.y, selector).toBeGreaterThanOrEqual(20);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(812);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(382);
        for (const other of boxes.slice(0, index)) {
            expect(
                box.x >= other.x + other.width ||
                    box.x + box.width <= other.x ||
                    box.y >= other.y + other.height ||
                    box.y + box.height <= other.y,
                selector + ' overlaps ' + other.selector
            ).toBe(true);
        }
    }
}
test('iPhone 17 expanded Phantom, radio and TV touch controls', async ({
    page
}, info) => {
    await start(page, 'tehran');
    await page.locator('[data-loadout=mixed]').tap();
    await page.locator('#mobile-data-toggle').tap();
    await page.locator('.range-confirm').tap();
    await expect(page.locator('.range-radio')).toBeVisible();
    const base = [
        '#flight-data',
        '.touch-throttle',
        '#golden-crown-fly',
        '#camera-shortcut',
        '#gear-button',
        '.scenery-credit'
    ];
    await clear(page, [...base, '.range-radio', '.range-pins span:last-child']);
    await page.screenshot({ path: info.outputPath('details.png') });
    await page.evaluate(() => {
        const s = window.goldenCrownTest.planeState;
        s.position.y += 1200;
        Object.assign(s, {
            speed: 2.55,
            thrust: 0.9,
            gearDown: false,
            gearExtension: 0,
            isAirborne: true
        });
    });
    await page.locator('.range-weapon').tap();
    await expect(page.locator('.touch-fire')).toHaveText(/TV view/i);
    await page.locator('#mobile-data-toggle').tap();
    await page.locator('.touch-fire').tap();
    await expect(page.locator('.tv-legend')).toBeVisible();
    await page.locator('.touch-fire').tap();
    await expect(page.locator('.tv-cancel')).toBeVisible();
    await clear(page, [...base, '.tv-assist', '.tv-cancel']);
    await page.locator('.tv-cancel').tap();
    await expect(page.locator('.tv-cancel')).toBeHidden();
    await page.locator('.touch-fire').tap();
    await expect(page.locator('.tv-cancel')).toBeVisible();
    await page.locator('.touch-fire').tap();
    // The label is set even while hidden. Wait for the launch frame.
    await expect(page.locator('.range-follow')).toBeVisible();
    await expect(page.locator('.range-follow')).toHaveText('Hold to follow');
    await clear(page, [
        ...base,
        '.tv-actions',
        '.range-follow',
        '.range-radio',
        '.tv-reticle'
    ]);
    await page.screenshot({ path: info.outputPath('follow.png') });
});

test('iPhone 17 cockpit instruments, takeoff guide and warning priority', async ({
    page
}, info) => {
    await start(page, 'paris');
    await page.locator('#settings-button').tap();
    await expect(page.locator('.deck-field-name')).toBeVisible();
    await expect(page.locator('.deck-airfield')).toBeHidden();
    await page.locator('#guide-mode').selectOption('takeoff');
    await page.locator('#close-settings').tap();
    const toolbar = [
        '#flight-data',
        '#golden-crown-fly',
        '#camera-shortcut',
        '#photo-button',
        '#settings-button',
        '#mini-map'
    ];
    await expect(page.locator('#guide-card')).toBeVisible();
    await clear(page, [...toolbar, '#guide-card']);
    await expect(page.locator('#guide-card')).toContainText('Tap Gear');
    await page.locator('#dismiss-guide').tap();
    await page.locator('#camera-shortcut').tap();
    await page.evaluate(() => {
        const s = window.patrouilleTest.planeState;
        // Hold the stall until the simultaneous message has been checked.
        // Otherwise the aircraft can recover while saving the screenshot.
        const altitude = s.position.y + 1200;
        function hold() {
            s.speed = 0.55;
            s.position.y = altitude;
            window.stallFrame = requestAnimationFrame(hold);
        }
        hold();
        Object.assign(s, {
            speed: 0.55,
            thrust: 0.12,
            gearDown: false,
            isAirborne: true
        });
    });
    await expect(page.locator('#warning-banner')).toHaveAttribute(
        'data-level',
        /caution|danger/
    );
    await expect(page.locator('#cockpit-overlay')).toHaveAttribute(
        'data-interior',
        'rafale'
    );
    await expect(page.locator('.cockpit-instruments')).toBeHidden();
    await clear(page, [
        ...toolbar,
        '#warning-banner',
        '#gear-button',
        '.touch-pedals',
        '.scenery-credit'
    ]);
    await page.screenshot({ path: info.outputPath('alert.png') });
    await page.evaluate(async () => {
        const { showLandingFeedback } =
            await import('/3d-plane/src/ui/experience.js');
        showLandingFeedback(
            document.getElementById('flight-feedback'),
            'Runway landing · Smooth touchdown · 1.5 m/s descent.'
        );
    });
    const feedback = page.locator('#flight-feedback');
    await expect(feedback).toBeHidden();
    await expect(feedback).toHaveCSS('animation-play-state', 'paused');
    await page.evaluate(() => {
        const s = window.patrouilleTest.planeState;
        cancelAnimationFrame(window.stallFrame);
        Object.assign(s, { speed: 3, thrust: 0.9, isStalling: false });
    });
    await expect(feedback).toBeVisible();
    await clear(page, [...toolbar, '#flight-feedback']);
    await expect(feedback).toBeHidden({ timeout: 6000 });
});

test('iPhone 17 flight map separates aircraft and place names on rotation', async ({
    page
}, info) => {
    await start(page, 'paris');
    const map = page.locator('#world-map-canvas');
    // Canvas captions have no DOM bounds. Record the last frame in CSS pixels.
    await map.evaluate((canvas) => {
        const ctx = canvas.getContext('2d');
        const transform = ctx.setTransform.bind(ctx);
        const draw = ctx.fillText.bind(ctx);
        ctx.setTransform = (...args) => {
            canvas.captions = [];
            transform(...args);
        };
        ctx.fillText = (name, x, y, ...args) => {
            const metrics = ctx.measureText(name);
            canvas.captions.push({
                name,
                left: x - metrics.actualBoundingBoxLeft,
                right: x + metrics.actualBoundingBoxRight,
                top: y - metrics.actualBoundingBoxAscent,
                bottom: y + metrics.actualBoundingBoxDescent
            });
            draw(name, x, y, ...args);
        };
    });
    await page.locator('#mini-map').tap();
    await expect(map).toBeVisible();
    const session = await page.context().newCDPSession(page);
    for (const [width, height, side, top, bottom] of [
        [874, 402, 62, 20, 20],
        [402, 874, 0, 62, 34],
        [402, 714, 0, 0, 0]
    ]) {
        await session.send('Emulation.setSafeAreaInsetsOverride', {
            insets: { left: side, right: side, top, bottom }
        });
        await page.setViewportSize({ width, height });
        await expect
            .poll(() =>
                map.evaluate(
                    (canvas) =>
                        canvas.width ===
                            Math.round(
                                canvas.clientWidth *
                                    Math.min(devicePixelRatio, 2)
                            ) &&
                        canvas.height ===
                            Math.round(
                                canvas.clientHeight *
                                    Math.min(devicePixelRatio, 2)
                            ) &&
                        canvas.captions?.some((c) => c.name === 'Paris')
                )
            )
            .toBe(true);
        const captions = await map.evaluate((canvas) => canvas.captions);
        const names = captions.map((c) => c.name);
        expect(names).toContain('Patrouille · 8');
        expect(names).toContain('A400M Atlas');
        for (const [index, a] of captions.entries()) {
            for (const b of captions.slice(0, index)) {
                expect(
                    a.right <= b.left ||
                        a.left >= b.right ||
                        a.bottom <= b.top ||
                        a.top >= b.bottom,
                    a.name + ' overlaps ' + b.name
                ).toBe(true);
            }
        }
        await page.screenshot({
            path: info.outputPath('map-' + height + '.png')
        });
    }
});
