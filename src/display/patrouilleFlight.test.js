import { expect, it } from 'vitest';
import { samplePatrouille } from './patrouilleFlight.js';
import { createGoldenCrownPilot } from './goldenCrownPilot.js';
import { createInputController } from '../flight/input.js';

it('keeps eight identifiable slots clear through two ribbon loops and the seam', () => {
    for (let t = 0; t <= 240; t += 1.25) {
        const states = Array.from({ length: 8 }, (_, i) =>
            samplePatrouille(t, i)
        );
        for (const [i, s] of states.entries()) {
            expect(s.position.y).toBeGreaterThan(180);
            expect(s.position.length()).toBeLessThan(4500);
            for (const other of states.slice(i + 1))
                expect(s.position.distanceTo(other.position)).toBeGreaterThan(
                    12
                );
        }
    }
    for (let i = 0; i < 8; i++)
        expect(
            samplePatrouille(240, i).position.distanceTo(
                samplePatrouille(0, i).position
            )
        ).toBeLessThan(0.001);
});

it('preserves the live handoff, opens the tricolour fan on command and returns continuously', () => {
    const p = createGoldenCrownPilot({ height: () => 0 }, true),
        k = createInputController('rafale').state;
    const advance = (/** @type {number} */ n) => {
        for (let i = 0; i < n * 60; i++) p.update(1 / 60, k);
    };
    p.script(59);
    const original = p.states.map((s) => s.position.clone());
    p.takeControl();
    expect(p.flight.aircraft).toBe('alpha-jet');
    expect(p.states.every((s, i) => s.position.equals(original[i]))).toBe(true);
    advance(10);
    const entryHeight = p.states[0].position.y;
    expect(p.command(), p.status).toBe(true);
    expect(p.command()).toBe(false);
    advance(8);
    expect(p.diagnostics.formationBlend).toBeCloseTo(1);
    const heights = p.states.map((s) => s.position.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(170);
    expect(Math.min(...heights) - entryHeight).toBeGreaterThan(50);
    expect(p.diagnostics.completedRolls).toBe(0);
    expect(
        Math.abs(p.states[6].position.z - p.states[7].position.z) +
            Math.abs(p.states[6].position.x - p.states[7].position.x)
    ).toBeGreaterThan(180);
    expect(p.command()).toBe(false);
    advance(18);
    expect(p.diagnostics.formationBlend).toBe(0);
    for (let i = 0; i < 1800 && !p.status.includes('Space'); i++)
        p.update(1 / 60, k);
    expect(p.diagnostics.formationError).toBeLessThan(14);
    expect(p.command()).toBe(true);
    p.release();
    for (let i = 0; i < 60 * 360 && p.mode !== 'script'; i++) {
        const before = p.states.map((s) => s.position.clone());
        p.update(1 / 60, k);
        for (let j = 0; j < 8; j++)
            expect(p.states[j].position.distanceTo(before[j])).toBeLessThan(5);
    }
    expect(p.mode).toBe('script');
});
