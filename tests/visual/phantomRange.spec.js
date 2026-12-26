import { test, expect } from '@playwright/test';
for (const mobile of [false, true])
    test(
        'Phantom range ' + (mobile ? 'touch' : 'desktop'),
        async ({ browser }, info) => {
            test.setTimeout(120000);
            const page = await browser.newPage(
                mobile
                    ? {
                          isMobile: true,
                          hasTouch: true,
                          viewport: { width: 844, height: 390 }
                      }
                    : { viewport: { width: 1280, height: 720 } }
            );
            const errors = [];
            page.on('pageerror', (e) => {
                errors.push(e.message);
                console.error(e.message);
            });
            const shot = (name) =>
                page.screenshot({ path: info.outputPath(name + '.png') });
            const tap = (sel) =>
                mobile ? page.locator(sel).tap() : page.locator(sel).click();
            await page.goto('/3d-plane/?mission=tehran');
            await expect(page.locator('#scenery-loading')).toHaveCount(0, {
                timeout: 60000
            });
            await tap('[data-loadout=mavericks]');
            await expect(page.locator('#bomb-readout')).toBeHidden();
            await expect
                .poll(() =>
                    page.evaluate(
                        () => window.goldenCrownTest.range.missiles.count
                    )
                )
                .toBe(6);
            await tap('[data-loadout=mixed]');
            await expect(page.locator('#bomb-readout')).toContainText('12/12');
            const rows = page.locator('#flight-data .range-weapon .stores-row');
            await expect(rows).toHaveCount(2);
            await expect(rows.nth(0)).toHaveClass(/selected/);
            await expect(rows.locator('b')).toHaveText(['12', '4']);
            await shot('mixed');
            await tap('.range-confirm');
            const beacon = page.locator('.range-pins span:visible');
            await expect(beacon).toHaveText(/Range · \d+\.\d km/);
            await expect(beacon).toBeInViewport({ ratio: 1 });
            await shot('range-distance');
            await page.evaluate(() => {
                const { range, planeState: s } = window.goldenCrownTest;
                const p = range.mission.targets[0].position;
                Object.assign(s, {
                    position: { x: p.x - 1000, y: p.y + 376, z: p.z },
                    yawAngle: 0,
                    pitchAngle: 0,
                    rollAngle: 0,
                    speed: 1.55,
                    thrust: 0.5,
                    isAirborne: true,
                    gearDown: false,
                    attitude: { x: 0, y: 0, z: 0, w: 1 }
                });
            });
            const cycle = () =>
                mobile ? tap('#camera-shortcut') : page.keyboard.press('v');
            const swap = () =>
                mobile ? tap('.range-weapon') : page.keyboard.press('x');
            const action = () =>
                mobile ? tap('.touch-fire') : page.keyboard.press('Space');
            await swap();
            await cycle();
            const panel = page.locator(
                '#cockpit-overlay[data-interior="phantom"]'
            );
            await expect(panel).toBeVisible();
            await expect(page.locator('.cockpit-instruments')).toBeHidden();
            await expect(page.locator('.range-weapon')).toBeVisible();
            const lowestPin = await page
                .locator('.range-pins span:visible')
                .evaluateAll((pins) =>
                    Math.max(
                        ...pins.map(
                            (pin) =>
                                pin.getBoundingClientRect().bottom / innerHeight
                        )
                    )
                );
            expect(lowestPin).toBeGreaterThan(0);
            expect(lowestPin).toBeLessThan(0.56);
            await shot('cockpit-tv');
            await cycle();
            await expect(panel).toBeHidden();
            await expect(page.locator('.tv-legend')).toBeVisible();
            if (mobile)
                await expect(page.locator('body')).not.toHaveClass(
                    /range-mouse-look/
                );
            else
                await expect(page.locator('canvas.tv-picture')).toHaveCSS(
                    'cursor',
                    'none'
                );
            // Reframe the exercise after the asynchronous scenery and camera changes.
            await page.evaluate(() => {
                const { range, planeState: s } = window.goldenCrownTest;
                const p = range.mission.targets[0].position;
                s.position = { x: p.x - 1440, y: p.y + 542, z: p.z };
                range.tv.reset();
            });
            await page.waitForFunction(
                () => window.goldenCrownTest.range.tv.focus !== null
            );
            await shot('search');
            if (mobile) await action();
            else {
                await page.keyboard.down('Space');
                await expect(page.locator('.tv-legend')).toContainText(
                    'LOCKED'
                );
                await page.waitForTimeout(250);
                await page.keyboard.up('Space');
                await expect(page.locator('.range-follow')).toBeHidden();
                await page.mouse.click(640, 360, { button: 'right' });
                await expect(page.locator('.tv-legend')).toContainText(
                    'GROUND HOLD'
                );
                await action();
            }
            await expect(page.locator('.tv-legend')).toContainText('LOCKED');
            await expect(page.locator('.tv-legend')).toContainText('Shed 1');
            const visiblePins = page.locator('.range-pins span:visible');
            const selectedPin = page.locator(
                '.range-pins .locked-target:visible'
            );
            await expect(visiblePins).toHaveCount(6);
            await expect(selectedPin).toHaveText('◆ 1');
            const clearOfLegend = await visiblePins.evaluateAll((pins) => {
                const label = document
                    .querySelector('.tv-legend')
                    .getBoundingClientRect();
                return pins.every((pin) => {
                    const box = pin.getBoundingClientRect();
                    return (
                        box.bottom <= label.top ||
                        box.top >= label.bottom ||
                        box.right <= label.left ||
                        box.left >= label.right
                    );
                });
            });
            expect(clearOfLegend).toBe(true);
            await shot('lock');
            await action();
            await expect(page.locator('.range-follow')).toBeVisible();
            await expect(page.locator('.tv-legend')).toContainText(
                'GROUND HOLD'
            );
            await expect(selectedPin).toHaveCount(0);
            await expect(rows.nth(1)).toHaveClass(/selected/);
            await expect(rows.locator('b')).toHaveText(['12', '3']);
            if (mobile) {
                const session = await page.context().newCDPSession(page);
                const box = await page.locator('.range-follow').boundingBox();
                const controls = await page
                    .locator('.tv-actions')
                    .boundingBox();
                expect(box.x).toBeGreaterThan(controls.x + controls.width);
                await session.send('Input.dispatchTouchEvent', {
                    type: 'touchStart',
                    touchPoints: [
                        { x: box.x + box.width / 2, y: box.y + box.height / 2 }
                    ]
                });
                await expect(page.locator('#range-ui')).toHaveClass(
                    /following/
                );
                await shot('follow');
                await session.send('Input.dispatchTouchEvent', {
                    type: 'touchEnd',
                    touchPoints: []
                });
            } else {
                await page.keyboard.down('u');
                await expect(page.locator('#range-ui')).toHaveClass(
                    /following/
                );
                await shot('follow');
                await page.mouse.move(650, 360);
                await page.mouse.move(780, 325, { steps: 5 });
                await shot('orbit');
                await expect(page.locator('.range-follow')).toHaveText(
                    'Impact',
                    { timeout: 10000 }
                );
                await page.waitForTimeout(300);
                await expect(page.locator('#range-ui')).toHaveClass(
                    /following/
                );
                await shot('blast');
                await expect(page.locator('#range-ui')).not.toHaveClass(
                    /following/
                );
                await page.keyboard.up('u');
            }
            await expect(page.locator('#range-ui')).not.toHaveClass(
                /following/
            );
            await expect(page.locator('.range-status')).toContainText('1/6', {
                timeout: 15000
            });
            await expect(page.locator('.tv-legend')).toBeVisible();
            await swap();
            await shot('range');
            await page.keyboard.down('m');
            await shot('map');
            await page.keyboard.up('m');
            expect(errors).toEqual([]);
            await page.close();
        }
    );

test('Practice hands off once, resets in flight and restores the selected preset after a crash', async ({
    page
}, info) => {
    test.setTimeout(90000);
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('2');
    await page.keyboard.press('Enter');
    await expect(page.locator('.range-picker')).toBeHidden();
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const m = range.mission;
        for (const t of m.current()) m.impact(t.position);
        const p = m.objective;
        Object.assign(s, {
            position: { x: p.x - 4200, y: p.y + 376, z: p.z },
            yawAngle: 0,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 1.55,
            thrust: 0.5,
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
    });
    const status = page.locator('.range-status span');
    await expect(status).toContainText('Pasteur');
    await expect(page.locator('.range-radio')).toContainText(
        'Practice complete'
    );
    const beacon = page.locator('.range-pins span:visible');
    await expect(beacon).toHaveText(/^◇ Pasteur · 4\.\d km$/);
    await expect(beacon).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('handoff.png') });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const p = range.mission.objective;
        s.position = { x: p.x, y: p.y + 200, z: p.z - 640 };
    });
    await expect(beacon).toHaveText(/^[→↘↓↙←↖↑↗] Pasteur · \d+ m$/);
    await expect(beacon).toBeInViewport({ ratio: 1 });
    const stick = await page.locator('[data-stick]').boundingBox();
    const arrow = await beacon.boundingBox();
    expect(arrow.x + arrow.width).toBeLessThan(stick.x);
    await page.screenshot({ path: info.outputPath('pasteur-edge.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.keyboard.press('Space');
    await expect(page.locator('#bomb-readout')).toContainText('11/12');
    await page.evaluate(() => {
        const m = window.goldenCrownTest.range.mission;
        m.impact(m.objective);
        m.impact(m.objective);
    });
    await expect(page.locator('.range-radio')).toContainText('major damage');
    await expect(status).toContainText('Pasteur');
    await page.evaluate(() => {
        const m = window.goldenCrownTest.range.mission;
        m.impact(m.objective);
    });
    await expect(status).toContainText('Mission successful');
    await page.screenshot({ path: info.outputPath('success.png') });
    await expect(status).toContainText('0/6', { timeout: 15000 });
    await expect(page.locator('#bomb-readout')).toContainText('11/12');
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        range.mission.hit(range.mission.targets[1]);
        s.isCrashed = true;
    });
    await expect(page.locator('#range-ui')).toBeHidden();
    await page.locator('.crash-card button:visible').click();
    await expect(page.locator('[data-loadout=mixed]')).toHaveAttribute(
        'aria-pressed',
        'true'
    );
    await expect(page.locator('#bomb-readout')).toContainText('12/12');
    await page.locator('.range-confirm').click();
    await expect(status).toContainText('0/6');
});

test('Cedar playback, forward TV pan and successive launches through the last store', async ({
    page
}, info) => {
    test.setTimeout(80000);
    await page.addInitScript(() => {
        window.launchCount = 0;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
            if (this.buffer?.duration === 2.15) window.launchCount++;
            return start.apply(this, args);
        };
        document.addEventListener('pointerlockerror', () => {
            document.documentElement.dataset.captureDenied = 'true';
        });
        // Some browsers omit contextmenu during pointer lock. Exercise the
        // physical right button without allowing a menu event to cancel for it.
        window.addEventListener(
            'contextmenu',
            (e) => {
                e.preventDefault();
                e.stopImmediatePropagation();
            },
            { capture: true }
        );
    });
    const received = new Set();
    page.on('response', (r) => {
        if (r.ok() && r.url().includes('/audio/range/'))
            received.add(r.url().split('/').pop());
    });
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('2');
    await page.keyboard.press('Enter');
    await expect
        .poll(() => page.evaluate(() => window.goldenCrownTest.range.speaking))
        .toBe(true);
    await expect.poll(() => received.has('briefing.mp3')).toBe(true);
    await page.mouse.move(640, 350);
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const p = range.mission.center;
        Object.assign(s, {
            position: { x: p.x - 2400, y: p.y + 610, z: p.z },
            yawAngle: 0,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 1.55,
            thrust: 0.5,
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
    });
    await page.keyboard.press('x');
    await page.keyboard.press('Space');
    const legend = page.locator('.tv-legend');
    await expect(legend).toContainText('GROUND HOLD');
    await expect(page.locator('canvas.tv-picture')).toHaveCSS('cursor', 'none');
    const captured = () =>
        page.evaluate(
            () => document.pointerLockElement instanceof HTMLCanvasElement
        );
    // Headless Chromium on macOS may reject native cursor capture.
    await page.waitForFunction(
        () =>
            document.pointerLockElement ||
            document.documentElement.dataset.captureDenied
    );
    const nativeLock = await captured();
    const point = () =>
        page.evaluate(() => window.goldenCrownTest.range.tv.focus?.x ?? 0);
    const initial = await point();
    await page.mouse.move(640, 240);
    await expect.poll(point).toBeGreaterThan(initial + 500);
    await page.screenshot({ path: info.outputPath('forward.png') });
    if (nativeLock) await page.evaluate(() => document.exitPointerLock());
    else {
        // Enter the edge strip with a small movement. The stationary
        // cursor must keep moving the world point until it leaves the edge.
        await page.keyboard.press('Escape');
        await page.mouse.click(1254, 320);
        await page.mouse.move(1259, 320);
        const lateral = () =>
            page.evaluate(() => window.goldenCrownTest.range.tv.focus?.z ?? 0);
        const edgeStart = await lateral();
        await expect.poll(lateral).toBeGreaterThan(edgeStart + 140);
        await page.keyboard.press('Escape');
    }
    await expect.poll(captured).toBe(false);
    await expect(legend).toContainText('Click to pan');
    await expect(page.locator('canvas.tv-picture')).not.toHaveCSS(
        'cursor',
        'none'
    );
    await page.mouse.click(640, 360);
    await expect(legend).not.toContainText('Click to pan');
    await expect(page.locator('canvas.tv-picture')).toHaveCSS('cursor', 'none');
    if (nativeLock) await expect.poll(captured).toBe(true);
    const beforeZoom = await point();
    await page.mouse.wheel(0, 100);
    await expect(legend).toContainText('2×');
    expect(await point()).toBeCloseTo(beforeZoom);
    await page.mouse.wheel(0, -100);
    await expect(legend).toContainText('1×');
    await page.keyboard.press('Space');
    await expect(legend).toContainText('LOCKED');
    await page.mouse.down({ button: 'right' });
    await expect(legend).toContainText('GROUND HOLD');
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('canvas.tv-picture')).toHaveCSS('cursor', 'none');
    expect(await captured()).toBe(nativeLock);
    await expect(page.locator('.stores-row.selected b')).toHaveText('4');
    await page.screenshot({
        path: info.outputPath(
            nativeLock ? 'cancel-captured.png' : 'cancel-fallback.png'
        )
    });
    expect(await page.evaluate(() => window.launchCount)).toBe(0);
    for (let n = 3; n >= 0; n--) {
        await page.keyboard.press('Space');
        await expect(legend).toContainText('LOCKED');
        await page.keyboard.press('Space');
        if (n) {
            await expect(legend).toContainText('GROUND HOLD');
            await expect(page.locator('.stores-row.selected b')).toHaveText(
                String(n)
            );
            await page.mouse.move(640 + (4 - n) * 46, 240);
        }
    }
    await expect(legend).toBeHidden();
    await expect.poll(captured).toBe(false);
    await expect(page.locator('.stores-row.selected b')).toHaveText(/\d+ s/);
    await expect(page.locator('#camera-mode-value')).toHaveText('Chase');
    await page.keyboard.press('Space');
    expect(await page.evaluate(() => window.launchCount)).toBe(4);
    await page.screenshot({ path: info.outputPath('empty.png') });
    expect(
        await page.evaluate(() => window.goldenCrownTest.range.mission.cleared)
    ).toBe(0);
});

test('TV shows distant range targets at 27 km but only locks inside 25 km', async ({
    page
}, info) => {
    test.setTimeout(80000);
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('3');
    await page.keyboard.press('Enter');
    await page.mouse.move(640, 360);
    const place = (distance, offset = 0) =>
        page.evaluate(
            ([distance, offset]) => {
                const { range, planeState: s } = window.goldenCrownTest;
                const p = range.mission.targets[0].position;
                Object.assign(s, {
                    position: {
                        x: p.x - distance - 11,
                        y: p.y + distance * 0.38,
                        z: p.z + offset
                    },
                    yawAngle: 0,
                    pitchAngle: 0,
                    rollAngle: 0,
                    speed: 1.55,
                    thrust: 0.5,
                    isAirborne: true,
                    gearDown: false,
                    gearExtension: 0,
                    attitude: { x: 0, y: 0, z: 0, w: 1 }
                });
                range.tv.reset();
            },
            [distance, offset]
        );
    await place(25500);
    await page.keyboard.press('Space');
    const legend = page.locator('.tv-legend');
    await expect(legend).toContainText(/OUT OF RANGE · 27\.\d km/);
    await expect(page.locator('.range-pins span:visible')).toHaveCount(6);
    await page.keyboard.press('Space');
    await expect(page.locator('.range-radio')).toContainText(
        'Lock below 25 km'
    );
    for (const n of [2, 4, 8]) {
        await page.mouse.wheel(0, 100);
        await expect(legend).toContainText(n + '×');
    }
    await page.screenshot({ path: info.outputPath('zoom-out-of-range.png') });
    // Match a lock beside the range. All six markers stay amber.
    await place(5400, 415);
    await page.waitForFunction(
        () => window.goldenCrownTest.range.tv.focus !== null
    );
    await expect(legend).toContainText('GROUND HOLD');
    await page.keyboard.press('Space');
    await expect(legend).toContainText('LOCKED · Ground point');
    await expect(page.locator('.range-pins span:visible')).toHaveCount(6);
    await expect(page.locator('.range-pins .locked-target')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('ground-lock.png') });
    await page.mouse.click(640, 360, { button: 'right' });
    await expect(legend).toContainText('GROUND HOLD');
    await place(21400);
    await page.waitForFunction(
        () => window.goldenCrownTest.range.tv.focus !== null
    );
    await expect(legend).toContainText('GROUND HOLD');
    await page.keyboard.press('Space');
    await expect(legend).toContainText(/LOCKED · Shed 1 · 22\.\d km/);
    await page.mouse.wheel(0, 100);
    await expect(legend).toContainText('2× · LOCKED');
    await expect(page.locator('.range-pins .locked-target:visible')).toHaveText(
        '◆ 1'
    );
    await page.screenshot({ path: info.outputPath('zoom-locked.png') });
});

test('Last missile streams distant ground through impact and returns to the F-4', async ({
    page
}, info) => {
    test.setTimeout(80000);
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('3');
    await page.keyboard.press('Enter');
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        // The last shot closes TV, so its longer draw distance cannot mask a
        // regression to aircraft-centered scenery in the follow camera.
        range.missiles.reset(1);
        const p = range.mission.targets[0].position;
        Object.assign(s, {
            position: { x: p.x - 14411, y: p.y + 5472, z: p.z },
            yawAngle: 0,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 1.55,
            thrust: 0.5,
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
    });
    await page.keyboard.press('Space');
    await expect(page.locator('.tv-legend')).toContainText('GROUND HOLD');
    await page.keyboard.press('Space');
    await expect(page.locator('.tv-legend')).toContainText('LOCKED · Shed 1');
    await page.keyboard.press('Space');
    await expect(page.locator('.tv-legend')).toBeHidden();
    // Give the last missile time to move away with the pilot still in view.
    await page.waitForFunction(() => {
        const { range, planeState } = window.goldenCrownTest;
        const p = range.missiles.followPosition;
        return p && p.distanceTo(planeState.position) > 3500;
    });
    const lead = await page.evaluate(() => {
        const { range } = window.goldenCrownTest;
        return range.followPreview?.distanceTo(range.missiles.followPosition);
    });
    expect(lead).toBeGreaterThan(0);
    expect(lead).toBeLessThanOrEqual(2000.01);
    await page.keyboard.down('u');
    const ui = page.locator('#range-ui');
    await expect(ui).toHaveClass(/following/);
    await page.waitForFunction(() => {
        const { range: r } = window.goldenCrownTest;
        return (
            r.followPosition?.distanceTo(r.mission.targets[0].position) < 3000
        );
    });
    await page.screenshot({ path: info.outputPath('distant-approach.png') });
    await expect(page.locator('.range-follow')).toHaveText('Impact');
    const distances = await page.evaluate(() => {
        const { range: r, planeState: s } = window.goldenCrownTest;
        const shed = r.mission.targets[0];
        return [
            r.followPosition.distanceTo(shed.position),
            shed.position.distanceTo(s.position),
            shed.damage
        ];
    });
    expect(distances[0]).toBeLessThan(10);
    expect(distances[1]).toBeGreaterThan(8000);
    expect(distances[2]).toBe(1);
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath('distant-impact.png') });
    const groundStrength = () =>
        page.evaluate(
            () =>
                JSON.parse(document.documentElement.dataset.sceneryStats)
                    .groundTextureStrength
        );
    await expect.poll(groundStrength).toBeGreaterThan(0.3);
    await expect(ui).not.toHaveClass(/following/);
    await page.keyboard.up('u');
    expect(
        await page.evaluate(() => window.goldenCrownTest.range.followPosition)
    ).toBeNull();
    await expect.poll(groundStrength).toBeLessThan(0.1);
    await expect(page.locator('#camera-mode-value')).toHaveText('Chase');
});

test('TV keeps panning past HUD and browser edges without pointer lock', async ({
    page
}, info) => {
    test.setTimeout(80000);
    await page.addInitScript(() => {
        Object.defineProperty(
            HTMLCanvasElement.prototype,
            'requestPointerLock',
            { value: undefined }
        );
    });
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('3');
    await page.keyboard.press('Enter');
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const p = range.mission.center;
        Object.assign(s, {
            position: { x: p.x - 2400, y: p.y + 610, z: p.z },
            yawAngle: 0,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 1.55,
            thrust: 0.5,
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
    });
    await page.mouse.move(1253, 320);
    await page.keyboard.press('v');
    await page.keyboard.press('v');
    const tv = page.locator('canvas.tv-picture');
    await expect(tv).toHaveCSS('cursor', 'none');
    await expect(page.locator('.tv-assist')).toHaveCSS('cursor', 'none');
    const lateral = () =>
        page.evaluate(() => window.goldenCrownTest.range.tv.focus?.z ?? 0);
    await page.waitForFunction(
        () => window.goldenCrownTest.range.tv.focus !== null
    );
    const start = await lateral();
    // Cross a HUD element, then leave the browser. The canvas receives
    // neither the move nor any further relative movement at the edge.
    await page.locator('.tv-assist').evaluate((button) => {
        button.dispatchEvent(
            new MouseEvent('mousemove', {
                bubbles: true,
                clientX: 1279,
                clientY: 320,
                movementX: 3
            })
        );
        button.dispatchEvent(
            new MouseEvent('mouseout', {
                bubbles: true,
                clientX: 1280,
                clientY: 320,
                relatedTarget: null
            })
        );
    });
    await expect.poll(lateral).toBeGreaterThan(start + 160);
    // Back away from the edge without leaving TV. Once motion stops, the
    // same ground point must stay centered as the aircraft moves forward.
    const edge = await lateral();
    await page.mouse.move(1100, 320);
    await expect.poll(lateral).toBeLessThan(edge - 60);
    const afterPan = await page.evaluate(
        () => window.goldenCrownTest.planeState.position.x
    );
    await page.waitForFunction(
        (x) => window.goldenCrownTest.planeState.position.x > x + 40,
        afterPan
    );
    const hold = await page.evaluate(() => {
        const { range, planeState } = window.goldenCrownTest;
        return { x: planeState.position.x, point: range.tv.focus.toArray() };
    });
    await page.waitForFunction(
        (x) => window.goldenCrownTest.planeState.position.x > x + 30,
        hold.x
    );
    expect(
        await page.evaluate(() =>
            window.goldenCrownTest.range.tv.focus.toArray()
        )
    ).toEqual(hold.point);
    await page.keyboard.press('Escape');
    await expect(tv).not.toHaveCSS('cursor', 'none');
    await expect(page.locator('.tv-legend')).toContainText('Click to pan');
    await page.mouse.click(640, 350);
    await expect(tv).toHaveCSS('cursor', 'none');
    const resumed = await lateral();
    await page.mouse.move(550, 350);
    await expect.poll(lateral).toBeLessThan(resumed - 60);
    await page.screenshot({ path: info.outputPath('edge-resumed.png') });
    await page.keyboard.press('v');
    await expect(tv).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveClass(/range-mouse-look/);
});

test('Cockpit radio and Follow stay clear of each other and the sight', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.keyboard.press('2');
    await page.keyboard.press('Enter');
    await page.keyboard.press('v');
    await expect(page.locator('.has-phantom-panel')).toBeVisible();
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const t = range.mission.targets[0];
        Object.assign(s, {
            position: {
                x: t.position.x - 2500,
                y: t.position.y + 850,
                z: t.position.z
            },
            speed: 2,
            thrust: 0.65,
            isAirborne: true,
            gearDown: false,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
        range.missiles.launch(t);
    });
    const radio = page.locator('.range-radio');
    await expect(page.locator('.range-follow')).toBeVisible();
    for (const [width, height] of [
        [1440, 900],
        [844, 390]
    ]) {
        await page.setViewportSize({ width, height });
        // The caption lasts two seconds. Trigger it after each resize so a
        // slow screenshot of the first viewport cannot consume the second.
        await page.keyboard.press('x');
        await expect(radio).toBeVisible();
        await expect(radio).toContainText('AGM-65');
        const [caption, follow] = await page
            .locator('.range-messages > *')
            .evaluateAll((nodes) =>
                nodes.map((node) => node.getBoundingClientRect().toJSON())
            );
        expect(caption.height).toBeGreaterThan(0);
        expect(caption.bottom).toBeLessThan(height * 0.4);
        expect(follow.width).toBeGreaterThan(0);
        expect(follow.bottom).toBeLessThan(height * 0.4);
        if (width === 844) {
            // Landscape phones reserve the first row for actions and the
            // second for captions. Both are centred between the HUD panels.
            expect(follow.bottom).toBeLessThan(caption.top);
            expect(
                Math.abs(
                    follow.x +
                        follow.width / 2 -
                        (caption.x + caption.width / 2)
                )
            ).toBeLessThan(1);
        } else {
            expect(caption.right).toBeLessThan(follow.left);
        }
        await page.screenshot({
            path: info.outputPath('cockpit-follow-' + width + '.png')
        });
        await page.keyboard.press('x');
    }
});

test('Maverick TV pinch preserves ground hold and lock on touch', async ({
    browser
}, info) => {
    test.setTimeout(90000);
    const page = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        viewport: { width: 844, height: 390 }
    });
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await page.locator('[data-loadout=mavericks]').tap();
    await page.locator('.range-confirm').tap();
    await page.evaluate(() => {
        const { range, planeState: s } = window.goldenCrownTest;
        const p = range.mission.targets[0].position;
        Object.assign(s, {
            position: { x: p.x - 5411, y: p.y + 2052, z: p.z },
            yawAngle: 0,
            pitchAngle: 0,
            rollAngle: 0,
            speed: 1.55,
            thrust: 0.5,
            isAirborne: true,
            gearDown: false,
            gearExtension: 0,
            attitude: { x: 0, y: 0, z: 0, w: 1 }
        });
    });
    const fire = page.locator('.touch-fire');
    await fire.tap();
    const legend = page.locator('.tv-legend');
    await expect(legend).toContainText('1× · GROUND HOLD');
    const focus = () =>
        page.evaluate(() => window.goldenCrownTest.range.tv.focus.toArray());
    const before = await focus();
    const session = await page.context().newCDPSession(page);
    const pinch = (type, radius) =>
        session.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: radius
                ? [
                      { id: 1, x: 422 - radius, y: 190 },
                      { id: 2, x: 422 + radius, y: 190 }
                  ]
                : []
        });
    await pinch('touchStart', 35);
    for (const [radius, zoom] of [
        [57, 2],
        [79, 4],
        [101, 8],
        [130, 8]
    ]) {
        await pinch('touchMove', radius);
        await expect(legend).toContainText(zoom + '× · GROUND HOLD');
    }
    await pinch('touchEnd');
    expect(await focus()).toEqual(before);
    await page.screenshot({ path: info.outputPath('pinch-ground.png') });
    await pinch('touchStart', 130);
    await pinch('touchMove', 35);
    await pinch('touchEnd');
    await expect(legend).toContainText('1× · GROUND HOLD');
    expect(await focus()).toEqual(before);
    await fire.tap();
    await expect(legend).toContainText('LOCKED · Shed 1');
    await pinch('touchStart', 35);
    await pinch('touchMove', 110);
    await expect(legend).toContainText('8× · LOCKED · Shed 1');
    await page.screenshot({ path: info.outputPath('pinch-lock.png') });
    await pinch('touchMove', 40);
    await pinch('touchCancel');
    await expect(legend).toContainText('1× · LOCKED · Shed 1');
    await page.locator('.tv-cancel').tap();
    await expect(legend).toContainText('GROUND HOLD');
    const center = await focus();
    for (const [type, x] of [
        ['touchStart', 400],
        ['touchMove', 440],
        ['touchEnd', null]
    ])
        await session.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: x ? [{ id: 1, x, y: 190 }] : []
        });
    await expect
        .poll(async () => (await focus())[2])
        .toBeGreaterThan(center[2] + 50);
    await page.close();
});

test('Mobile F-4 mission status shares the flight header and clears the toolbar', async ({
    browser
}, info) => {
    test.setTimeout(120000);
    const page = await browser.newPage({
        viewport: { width: 874, height: 402 },
        isMobile: true,
        hasTouch: true
    });
    const setScreen = async (width, height, inset) => {
        await page.setViewportSize({ width, height });
        await page.evaluate((inset) => {
            for (const side of ['left', 'right'])
                document.documentElement.style.setProperty(
                    '--safe-' + side,
                    inset + 'px'
                );
        }, inset);
    };
    await page.goto('/3d-plane/?mission=tehran');
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    await setScreen(874, 402, 62);
    await page.locator('[data-loadout=mavericks]').tap();
    await page.locator('.range-confirm').tap();
    const status = page.locator('#flight-data .range-status');
    const toggle = page.locator('#mobile-data-toggle');
    await expect(status).toBeVisible();
    await expect(status.locator('.range-change')).toBeVisible();
    await page.screenshot({ path: info.outputPath('parked.png') });
    await status.locator('.range-change').tap();
    await expect(status).toBeHidden();
    await page.locator('.range-confirm').tap();
    await page.evaluate(() => {
        const s = window.goldenCrownTest.planeState;
        s.position.y += 1200;
        Object.assign(s, {
            speed: 2.4,
            thrust: 0.8,
            gearDown: false,
            isAirborne: true
        });
    });
    await expect(status.locator('.range-change')).toBeHidden();
    await expect(status).toHaveText(/Range 0\/6 · [\d.]+ km/);
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.tap();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    for (const [width, height, inset] of [
        [874, 402, 62],
        [812, 375, 44],
        [667, 375, 0],
        [568, 320, 0],
        [740, 360, 48]
    ]) {
        await setScreen(width, height, inset);
        await page.screenshot({
            path: info.outputPath('hud-' + width + '.png')
        });
        const [panel, details, progress, fly, camera] = await Promise.all(
            [
                '#flight-data',
                '#mobile-data-toggle',
                '.range-status',
                '#golden-crown-fly',
                '#camera-shortcut'
            ].map((sel) => page.locator(sel).boundingBox())
        );
        expect(panel.x).toBeGreaterThanOrEqual(inset);
        expect(details.x + details.width).toBeLessThanOrEqual(progress.x);
        expect(progress.x + progress.width).toBeLessThanOrEqual(
            panel.x + panel.width
        );
        expect(
            panel.x + panel.width + 4,
            'Golden Crown clearance at ' + width
        ).toBeLessThanOrEqual(fly.x);
        expect(fly.x + fly.width).toBeLessThanOrEqual(camera.x);
        expect(progress.y + progress.height).toBeLessThanOrEqual(
            (await page.locator('.primary-instruments').boundingBox()).y
        );
    }
    await page.close();
});
