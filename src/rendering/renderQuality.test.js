import { expect, it } from 'vitest';
import { flightPixelRatio, getRenderQuality } from './renderQuality.js';
it('caps high DPI rendering without supersampling standard displays', () => {
    expect(getRenderQuality('high', 3).pixelRatio).toBe(2);
    expect(getRenderQuality('balanced', 3).pixelRatio).toBe(1.5);
    expect(getRenderQuality('balanced', 1).pixelRatio).toBe(1);
    expect(getRenderQuality('low', 3).shadows).toBe(false);
    expect(getRenderQuality('unknown', 2)).toEqual(getRenderQuality('high', 2));
});

it('uses one mobile scale and pixel limit for every effects tier', () => {
    const area = 874 * 402;
    for (const [tier, preset] of Object.entries({
        standard: 1,
        high: 1.5,
        ultra: 2
    })) {
        for (const scale of [1, 1.5, 2]) {
            expect(flightPixelRatio(tier, preset, 3, area, scale)).toBe(scale);
            expect(flightPixelRatio(tier, preset, 1, area, scale)).toBe(1);
        }
        expect(flightPixelRatio(tier, preset, 3, 1200 * 800, 2)).toBeCloseTo(
            Math.sqrt(2200000 / 960000)
        );
        expect(flightPixelRatio(tier, preset, 3, area)).toBe(preset);
    }
});
