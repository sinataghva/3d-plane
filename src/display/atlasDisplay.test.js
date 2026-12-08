import { expect, test } from 'vitest';
import { Vector3, Euler } from 'three';
import { sampleAtlas, atlasPeriod } from './atlasDisplay.js';

test('Atlas follows a continuous transport flypast through the circuit seam', () => {
    const pos = new Vector3(),
        before = new Vector3(),
        attitude = new Euler();
    sampleAtlas(-0.2, before, attitude);
    let lastBank = attitude.z;
    for (let time = 0; time < atlasPeriod + 1; time += 0.2) {
        sampleAtlas(time, pos, attitude);
        expect(pos.distanceTo(before) / 0.2).toBeCloseTo(103, -1);
        expect(pos.y).toBeGreaterThan(108);
        expect(Math.abs(attitude.z)).toBeLessThan(0.65);
        expect(Math.abs(attitude.z - lastBank) / 0.2).toBeLessThan(0.34);
        before.copy(pos);
        lastBank = attitude.z;
    }
    sampleAtlas(atlasPeriod, pos, attitude);
    sampleAtlas(0, before, attitude);
    expect(pos.distanceTo(before)).toBeLessThan(0.001);
});
