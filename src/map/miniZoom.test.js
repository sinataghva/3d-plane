import { createPlaneState } from '../flight/physics.js';
import { expect, it } from 'vitest';
import { createMiniZoom, miniSpan } from './miniZoom.js';

const jet = {
    ...createPlaneState('rafale'),
    speed: 200 / 60,
    verticalSpeed: 0,
    isAirborne: true
};
it('keeps 36 s of horizontal travel between the aircraft and rim, including in climbs', () => {
    expect(miniSpan(jet)).toBeCloseTo(14400);
    expect(miniSpan({ ...jet, verticalSpeed: 120 / 60 })).toBeCloseTo(11520);
    expect(miniSpan({ ...jet, speed: 0 })).toBe(4000);
    expect(miniSpan({ ...jet, speed: 7 })).toBe(24000);
    expect(miniSpan({ ...jet, speed: 7 }, 'LFSX')).toBe(20000);
    for (const aircraft of [
        'atlas',
        'alpha-jet',
        'golden-crown',
        'phantom',
        'mirage'
    ])
        expect(miniSpan({ ...jet, aircraft })).toBeCloseTo(14400);
});
it('uses Robin arcade units even on shared Paris scenery', () => {
    const robin = { ...jet, aircraft: 'cessna', pitchAngle: 0, rollAngle: 0 };
    expect(miniSpan({ ...robin, speed: 0 })).toBe(1800);
    expect(miniSpan({ ...robin, speed: 2 }, 'LFPB')).toBeCloseTo(3600);
    expect(miniSpan({ ...robin, speed: 4 })).toBe(5000);
});
it('zooms gradually through the speed limits and preserves the same response across frame rates', () => {
    /** @param {number} hz */
    const evolve = (hz) => {
        const step = createMiniZoom();
        let last = step(4000, 0);
        for (let i = 1; i <= hz; i++) {
            const span = step(24000, (i * 1000) / hz);
            expect(span).toBeGreaterThan(last);
            expect(span).toBeLessThan(24000);
            last = span;
        }
        expect(step(4000, 1000)).toBeCloseTo(last);
        expect(step(4000, 1010)).toBeGreaterThan(last);
        for (let t = 1050; t <= 5000; t += 50) step(4000, t);
        expect(step(4000, 5001)).toBe(4000);
        return last;
    };
    expect(evolve(15)).toBeCloseTo(evolve(60));
});
