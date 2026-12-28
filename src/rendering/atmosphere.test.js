import { expect, test } from 'vitest';
import {
    createAtmosphere,
    shadowRadius,
    shadowSoftness
} from './atmosphere.js';

test.each(['saint-cyr', 'luxeuil', 'tehran', 'paris'])(
    '%s fog and world horizon share one colour through time changes',
    (region) => {
        const { fog, sky, setTime } = createAtmosphere(region);
        const colors = new Set();
        for (const mode of /** @type {const} */ ([
            'day',
            'afternoon',
            'sunset',
            'night'
        ])) {
            setTime(mode);
            expect(fog.color).toBe(sky.material.uniforms.horizon.value);
            colors.add(fog.color.getHex());
            expect(fog.density).toBeGreaterThan(0);
        }
        expect(colors.size).toBe(4);
        setTime('day');
        if (region === 'tehran')
            expect(fog.color.r).toBeGreaterThan(fog.color.b);
        else expect(fog.color.r).toBeLessThan(fog.color.b);
        expect(sky.material.depthWrite).toBe(false);
        sky.geometry.dispose();
        sky.material.dispose();
    }
);
test('the temperate default preserves Paris and regional overrides stay local', () => {
    const paris = createAtmosphere('paris');
    const rural = createAtmosphere('luxeuil');
    const other = createAtmosphere('future-region');
    expect(paris.fog.color.getHex()).toBe(0xa9bfd2);
    expect(paris.fog.density).toBeCloseTo(0.000022, 10);
    expect(other.fog.density).toBe(paris.fog.density);
    expect(rural.fog.density).toBeLessThan(paris.fog.density);
    for (const atmosphere of [paris, rural, other]) {
        atmosphere.setTime('night');
        expect(atmosphere.fog.density).toBeCloseTo(0.000018, 10);
        atmosphere.sky.geometry.dispose();
        atmosphere.sky.material.dispose();
    }
});
test('shadow coverage grows continuously from runway to cruise', () => {
    expect(shadowRadius(-1)).toBe(140);
    expect(shadowRadius(10)).toBe(140);
    expect(shadowRadius(340)).toBe(1050);
    expect(shadowRadius(1500)).toBe(1050);
    for (let i = 1; i <= 360; i++) {
        const step = shadowRadius(i) - shadowRadius(i - 1);
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThan(4.2);
    }
});

test('shadow filtering retains contact and adds a bounded penumbra as the plane climbs', () => {
    for (const size of [1024, 2048, 4096]) {
        let previous = 0;
        for (const height of [-1, 0, 5, 20, 100, 340, 1500]) {
            const texel = (2 * shadowRadius(height)) / size;
            const radius = shadowSoftness(height, texel);
            if (height <= 0) expect(radius).toBe(1);
            else expect(radius).toBeGreaterThan(1);
            expect(radius).toBeLessThanOrEqual(2.65);
            expect(radius * texel).toBeGreaterThanOrEqual(previous);
            previous = radius * texel;
        }
    }
});
