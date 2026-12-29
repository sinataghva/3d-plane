import { test, expect } from '@playwright/test';
import { enableTouch } from './quality.js';

test.use({
    viewport: { width: 874, height: 402 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true
});
test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    await enableTouch(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
        insets: { left: 62, right: 62, top: 20, bottom: 20 }
    });
});

test('Paris at 1.86× leaves room between names on a short phone map', async ({
    page
}, info) => {
    await page.goto('/3d-plane/?mission=paris&automation=1');
    await page.waitForFunction(
        () =>
            window.planeAutomation &&
            !document.querySelector('#scenery-loading')
    );
    await page.locator('#mini-map').tap();
    const map = page.locator('#world-map-canvas');
    await map.evaluate((canvas) => {
        const ctx = canvas.getContext('2d'),
            text = ctx.fillText.bind(ctx),
            reset = ctx.setTransform.bind(ctx);
        ctx.setTransform = (...args) => {
            canvas.names = [];
            reset(...args);
        };
        ctx.fillText = (str, ...args) => {
            canvas.names.push(str);
            text(str, ...args);
        };
        const r = canvas.getBoundingClientRect();
        for (let i = 0; i < 2; i++)
            canvas.dispatchEvent(
                new WheelEvent('wheel', {
                    clientX: r.x + r.width / 2,
                    clientY: r.y + r.height / 2,
                    deltaY: Math.log(1.86) * 250
                })
            );
    });
    await expect(page.locator('#map-zoom-level')).toHaveText('1.86×');
    const names = await map.evaluate((c) => c.names);
    expect(names).toContain('Paris');
    expect(names).toContain('Tour Eiffel');
    // Sixteen geographic names, plus north, scale and two live callsigns.
    expect(names.length).toBeLessThanOrEqual(20);
    await page.screenshot({ path: info.outputPath('paris-186.png') });
});

for (const mission of ['paris', 'al-dhafra']) {
    test(`${mission} keeps place names on the same side during a small pinch reversal`, async ({
        page
    }) => {
        await page.goto(`/3d-plane/?mission=${mission}&automation=1&seed=2`);
        await page.waitForFunction(
            () =>
                window.planeAutomation &&
                !document.querySelector('#scenery-loading')
        );
        await page.locator('#mini-map').tap();
        const result = await page
            .locator('#world-map-canvas')
            .evaluate(async (canvas) => {
                const ctx = canvas.getContext('2d');
                const draw = ctx.fillText.bind(ctx);
                let frame = new Map();
                ctx.fillText = (name, x, y, ...args) => {
                    if (ctx.globalAlpha > 0.5 && name.length >= 4)
                        frame.set(name, [x, y]);
                    draw(name, x, y, ...args);
                };
                const rect = canvas.getBoundingClientRect();
                canvas.dispatchEvent(
                    new Event('gesturestart', { cancelable: true })
                );
                let previous = new Map(),
                    compared = 0,
                    jumps = 0;
                for (let i = 0; i < 36; i++) {
                    await new Promise(requestAnimationFrame);
                    frame = new Map();
                    canvas.dispatchEvent(
                        Object.assign(
                            new Event('gesturechange', { cancelable: true }),
                            {
                                clientX: rect.x + rect.width / 2,
                                clientY: rect.y + rect.height / 2,
                                scale:
                                    1.86 + 0.012 * Math.sin((i * Math.PI) / 6)
                            }
                        )
                    );
                    for (const [name, [x, y]] of frame) {
                        if (!previous.has(name)) continue;
                        const [px, py] = previous.get(name);
                        compared++;
                        if (Math.hypot(x - px, y - py) > 12) jumps++;
                    }
                    previous = frame;
                }
                canvas.dispatchEvent(new Event('gestureend'));
                return { compared, jumps };
            });
        expect(result.compared).toBeGreaterThan(150);
        expect(result.jumps).toBe(0);
    });
}

test('a grouped report on the Rafale minimap cycles without opening the full map', async ({
    page
}, info) => {
    await page.goto(
        '/3d-plane/?mission=al-dhafra&intercept=rack&automation=1&seed=2'
    );
    await page.waitForFunction(
        () =>
            window.planeAutomation &&
            !document.querySelector('#scenery-loading')
    );
    const mini = page.locator('#mini-map-canvas'),
        map = page.locator('#world-map');
    await expect(mini).toHaveAttribute('data-range', '8784');
    await page.evaluate(() => window.planeAutomation.step({ seconds: 0.25 }));
    await page.waitForTimeout(300);
    await mini.screenshot({ path: info.outputPath('group-start.png') });
    const box = await mini.boundingBox();
    // The rehearsal starts with a group just ahead at about 3 km.
    const position = { x: box.width / 2, y: box.height * 0.16 };
    for (const id of ['S01', 'S02']) {
        await mini.tap({ position });
        await expect(map).toBeHidden();
        await mini.tap({ position: { x: 4, y: box.height - 5 } });
        await expect(map).toBeVisible();
        await expect(page.locator('#link-track')).toHaveText(id);
        await page.locator('#close-world-map').tap();
    }
    await page.screenshot({ path: info.outputPath('group.png') });
});
