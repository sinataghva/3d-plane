import { expect, test } from '@playwright/test';

test('weather and clock are independent, persistent and stable on resume', async ({
    page
}, info) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/3d-plane/?mission=luxeuil');
    await page.locator('#settings-button').click();
    const weather = page.locator('#weather'),
        actual = page.locator('#weather-name');
    await expect(weather).toHaveValue('random');
    const initial = await actual.textContent();
    expect(initial).toMatch(/^(clear|scattered|broken|overcast|rain|haze)$/);
    await page.locator('#close-settings').click();
    await page.locator('#settings-button').click();
    await expect(actual).toHaveText(initial);
    await page.locator('#time-of-day').selectOption('sunset');
    await weather.selectOption('rain');
    await page.locator('#time-cycle').selectOption('on');
    await expect(actual).toBeEmpty();
    await expect(page.locator('#time-of-day')).toHaveValue('sunset');
    await page.locator('#close-settings').click();
    await page.reload();
    await page.locator('#settings-button').click();
    await expect(weather).toHaveValue('rain');
    await expect(page.locator('#time-cycle')).toHaveValue('on');
    await expect(page.locator('#time-of-day')).toHaveValue('sunset');
    await page.screenshot({ path: info.outputPath('weather-controls.png') });
    await weather.selectOption('random');
    await expect(actual).not.toBeEmpty();
    await page.locator('#close-settings').click();
    expect(errors).toEqual([]);
});

test('WebGL fallback uses the requested weather with touch controls', async ({
    browser
}, info) => {
    const context = await browser.newContext({
        viewport: { width: 874, height: 402 },
        isMobile: true,
        hasTouch: true
    });
    const page = await context.newPage(),
        errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
        '/3d-plane/?mission=saint-cyr&renderer=webgl&weather=overcast&time=afternoon'
    );
    await page.locator('#settings-button').tap();
    await expect(page.locator('#weather')).toHaveValue('overcast');
    await page.getByRole('button', { name: 'Next Weather', exact: true }).tap();
    await expect(page.locator('#weather')).toHaveValue('rain');
    await expect(page.locator('#time-of-day')).toHaveValue('afternoon');
    await page.locator('#close-settings').tap();
    await page.screenshot({ path: info.outputPath('touch-approach.png') });
    expect(errors).toEqual([]);
    await context.close();
});
