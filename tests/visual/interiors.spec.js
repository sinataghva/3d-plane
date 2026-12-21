import { test, expect } from '@playwright/test';

async function start(page, mission) {
    await page.goto('/3d-plane/?mission=' + mission);
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 60000
    });
    if (mission === 'tehran') {
        await page.locator('[data-loadout=mixed]').click();
        await page.locator('.range-confirm').click();
    }
}

for (const [mission, seats] of [
    ['saint-cyr', ['robin']],
    ['luxeuil', ['mirage']],
    ['paris', ['rafale', 'alpha', 'atlas']],
    ['tehran', ['phantom', 'f5']]
]) {
    test(
        'Cockpit camera loads only the current seat in ' + mission,
        async ({ page }, info) => {
            test.setTimeout(90000);
            const requests = [];
            page.on('request', (r) => {
                const match = r.url().match(/\/cockpits\/(\w+)\.glb/);
                if (match) requests.push(match[1]);
            });
            await start(page, mission);
            const overlay = page.locator('#cockpit-overlay');
            for (const [i, seat] of seats.entries()) {
                if (i) await page.keyboard.press('f');
                await expect(overlay).toBeHidden();
                expect(requests).toEqual(seats.slice(0, i));
                await page.keyboard.press('v');
                await expect(overlay).toHaveAttribute('data-interior', seat, {
                    timeout: 15000
                });
                await expect(page.locator('.cockpit-instruments')).toBeHidden();
                expect(requests).toEqual(seats.slice(0, i + 1));
                await page.screenshot({ path: info.outputPath(seat + '.png') });
                await page.keyboard.press('v');
                await expect(overlay).toBeHidden();
                await expect(overlay).not.toHaveAttribute(
                    'data-interior',
                    seat
                );
                if (i + 1 < seats.length) {
                    if (
                        (await page.locator('#camera-select').inputValue()) ===
                        'maverick'
                    )
                        await page.keyboard.press('v');
                    await page.keyboard.press('v');
                    await expect(page.locator('#camera-select')).toHaveValue(
                        'chase'
                    );
                }
            }
        }
    );
}

test('A missing interior keeps the original instruments usable', async ({
    page
}) => {
    await page.route('**/cockpits/mirage.glb', (r) => r.abort());
    await start(page, 'luxeuil');
    const failed = page.waitForEvent('requestfailed', (r) =>
        r.url().endsWith('mirage.glb')
    );
    await page.keyboard.press('v');
    await failed;
    await expect(page.locator('.cockpit-instruments')).toBeVisible();
    await page.keyboard.press('v');
    await expect(page.locator('#cockpit-overlay')).toBeHidden();
});

test('Touch drag pans the pilot view and a double tap restores it', async ({
    browser
}, info) => {
    const page = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        viewport: { width: 874, height: 402 }
    });
    try {
        await start(page, 'luxeuil');
        await page.locator('#camera-shortcut').tap();
        await expect(page.locator('#cockpit-overlay')).toHaveAttribute(
            'data-interior',
            'mirage'
        );
        const capture = async (name) => {
            await page.waitForTimeout(300);
            const png = await page.screenshot({
                path: info.outputPath(name + '.png'),
                clip: { x: 327, y: 165, width: 220, height: 200 }
            });
            return page.evaluate(async (data) => {
                const bitmap = await createImageBitmap(
                    await (await fetch('data:image/png;base64,' + data)).blob()
                );
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                context.drawImage(bitmap, 0, 0, 40, 40);
                return [...context.getImageData(0, 0, 40, 40).data];
            }, png.toString('base64'));
        };
        const before = await capture('forward');
        const delta = (other) =>
            other.reduce((sum, v, i) => sum + Math.abs(v - before[i]), 0) /
            before.length;
        const cdp = await page.context().newCDPSession(page);
        for (const [type, y] of [
            ['touchStart', 264],
            ['touchMove', 210],
            ['touchMove', 131],
            ['touchEnd', 0]
        ]) {
            await cdp.send('Input.dispatchTouchEvent', {
                type,
                touchPoints: y ? [{ id: 1, x: 431, y }] : []
            });
        }
        expect(delta(await capture('panel'))).toBeGreaterThan(15);
        await page.touchscreen.tap(431, 210);
        await page.touchscreen.tap(431, 210);
        expect(delta(await capture('reset'))).toBeLessThan(5);
    } finally {
        await page.close();
    }
});
