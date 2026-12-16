import { expect, test } from 'vitest';
import { createParisAtmosphere, parisShadowRadius } from './parisAtmosphere.js';

test('Paris fog and world horizon share one colour through time changes', () => {
    const { fog, sky, setTime } = createParisAtmosphere();
    const colors = new Set();
    for (const mode of /** @type {const} */ (['day', 'sunset', 'night'])) {
        setTime(mode);
        expect(fog.color).toBe(sky.material.uniforms.horizon.value);
        colors.add(fog.color.getHex());
        expect(fog.density).toBeGreaterThan(0);
    }
    expect(colors.size).toBe(3);
    setTime('day');
    expect(fog.color.r).toBeLessThan(fog.color.b);
    expect(sky.material.depthWrite).toBe(false);
    sky.geometry.dispose();
    sky.material.dispose();
});
test('Paris shadow coverage grows continuously from runway to cruise', () => {
    expect(parisShadowRadius(-1)).toBe(140);
    expect(parisShadowRadius(10)).toBe(140);
    expect(parisShadowRadius(340)).toBe(1050);
    expect(parisShadowRadius(1500)).toBe(1050);
    for (let i = 1; i <= 360; i++) {
        const step = parisShadowRadius(i) - parisShadowRadius(i - 1);
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThan(4.2);
    }
});
