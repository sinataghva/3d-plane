import { expect, it } from 'vitest';
import { flightPixelRatio, getRenderQuality } from './renderQuality.js';
it('caps high DPI rendering without supersampling standard displays', () => {
    expect(getRenderQuality('high', 3).pixelRatio).toBe(2);
    expect(getRenderQuality('balanced', 3).pixelRatio).toBe(1.5);
    expect(getRenderQuality('balanced', 1).pixelRatio).toBe(1);
    expect(getRenderQuality('low', 3).shadows).toBe(false);
    expect(getRenderQuality('unknown', 2)).toEqual(getRenderQuality('high', 2));
});

it('separates mobile Auto resolution from the Standard graphics preset', () => {
    const area = 874 * 402;
    expect(flightPixelRatio('standard', 1, 3, area, true)).toBe(2);
    expect(flightPixelRatio('standard', 1, 1, area, true)).toBe(1);
    expect(flightPixelRatio('standard', 1, 3, area, false)).toBe(1);
    expect(flightPixelRatio('high', 1.5, 3, area, false)).toBe(1.5);
    expect(flightPixelRatio('standard', 1, 3, 1200 * 800, true)).toBeCloseTo(
        Math.sqrt(2200000 / 960000)
    );
});
