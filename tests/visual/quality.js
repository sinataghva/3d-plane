import { expect, test } from '@playwright/test';

const strict = process.env.OPEN_SKIES_REQUIRE_QUALITY === '1';

// Compact layouts can also be activated by width alone in desktop Chromium.
export async function enableTouch(page) {
    const input = await page.context().newCDPSession(page);
    await input.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 5
    });
    expect(
        await page.evaluate(
            () =>
                matchMedia('(pointer: coarse)').matches &&
                navigator.maxTouchPoints > 0
        )
    ).toBe(true);
}

export function requireWebGPU(available) {
    if (strict)
        expect(available, 'Quality review requires WebGPU').toBeTruthy();
    test.skip(!available, 'WebGPU adapter unavailable');
}
