import { describe, it, expect } from 'vitest';
import { shipDetail, shipScale, updateDetail } from './shipDetail.js';
describe('Civilian vessel detail', () => {
    it('maintains complementary coverage in both directions, then fades into the horizon', () => {
        const state = shipDetail();
        for (const scale of [
            shipScale(320, true),
            shipScale(860, false),
            shipScale(1200, false)
        ]) {
            for (const dir of [1, -1]) {
                let prior;
                for (let step = 0; step <= 3200; step++) {
                    const d = dir === 1 ? step * 10 : 32000 - step * 10;
                    updateDetail(state, d, scale);
                    const { close, middle, far } = state;
                    if (d / scale < 15900)
                        expect(close + middle + far).toBeCloseTo(1);
                    if (d / scale > 24100) expect(close + middle + far).toBe(0);
                    if (prior)
                        expect(
                            Math.abs(close - prior.close) +
                                Math.abs(middle - prior.middle) +
                                Math.abs(far - prior.far)
                        ).toBeLessThan(0.08);
                    prior = { ...state };
                }
            }
        }
    });
    it('prevents flicker without sharing history between vessels', () => {
        const a = shipDetail(),
            b = shipDetail();
        updateDetail(a, 1250, 1);
        const blend = a.close;
        updateDetail(b, 21000, 1);
        updateDetail(a, 1252, 1);
        updateDetail(a, 1251, 1);
        expect(a.close).toBeCloseTo(blend, 1);
        expect(b.close).toBe(0);
        expect(b.far).toBeGreaterThan(0);
        expect(b.far).toBeLessThan(1);
    });
});
