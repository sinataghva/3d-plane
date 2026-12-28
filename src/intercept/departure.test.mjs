import { expect, it, vi } from 'vitest';
import map from '../../data/gulf/map.json';
import { distanceToLine } from '../scenery/surfaceFeatures.js';
import { createDeparture, departurePose } from './departure.js';

const runway = map.features.find((r) => r.ref === '13R/31L' && r.line);
const field = { runway, height: () => 10 };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

it('follows the mapped connector from the end of the queue onto 31L toward the Gulf', () => {
    const lines = map.features.filter((f) =>
        ['w636023466-0', 'w990514630-0'].includes(f.id)
    );
    const { start } = createDeparture(field);
    expect(start.y).toBe(10.5);
    expect(
        distanceToLine(
            start.x,
            start.z,
            lines.find((l) => l.id === 'w636023466-0').points
        )
    ).toBeLessThan(0.11);
    expect(90 - (start.yaw * 180) / Math.PI).toBeCloseTo(35.717, 2);
    let previous = start;
    let maxMiss = 0,
        maxStepError = 0;
    for (let d = -209; d <= 350; d++) {
        const p = departurePose(field, d);
        const paved = [runway, ...lines].map(
            (l) => distanceToLine(p.x, p.z, l.points) - l.width / 2
        );
        maxMiss = Math.max(maxMiss, Math.min(...paved));
        maxStepError = Math.max(
            maxStepError,
            Math.abs(distance(p, previous) - 1)
        );
        previous = p;
    }
    expect(maxMiss).toBe(0);
    expect(maxStepError).toBeLessThan(0.0001);
    expect(450 - (previous.yaw * 180) / Math.PI).toBeCloseTo(307.436, 2);
    expect(distanceToLine(previous.x, previous.z, runway.points)).toBeLessThan(
        0.11
    );
    expect(
        departurePose({ runway: { points: runway.points.toReversed() } }, 0)
    ).toEqual(departurePose(field, 0));
});

it('stages five individual departures, retracts each set of wheels and hands over continuous poses without remote terrain work', () => {
    const height = vi.fn(field.height);
    const { update } = createDeparture({ runway, height });
    height.mockClear();
    const jets = Array.from({ length: 5 }, () => ({}));
    for (const [index, jet] of jets.entries()) {
        expect(update(jet, index, 0)).toBe(true);
        expect(jet).toMatchObject({
            phase: index ? 'taxi' : 'roll',
            speed: 0,
            gear: 1,
            pitch: 0,
            roll: 0
        });
        expect(jet.y).toBeCloseTo(12.135);
        const roll = index * 12;
        const start = { ...jet };
        update(jet, index, roll + 8);
        expect(jet).toMatchObject({ phase: 'roll', gear: 1 });
        expect(jet.pitch).toBeGreaterThan(0);
        expect(jet.y - 1.8 * Math.sin(jet.pitch)).toBeCloseTo(12.135);
        update(jet, index, roll + 11);
        expect(jet.phase).toBe('climb');
        expect(jet.gear).toBeGreaterThan(0);
        expect(jet.gear).toBeLessThan(1);
        update(jet, index, roll + 20);
        expect(jet.gear).toBe(0);
        expect(jet.speed).toBeGreaterThanOrEqual(152);
        expect(jet.y).toBeGreaterThan(175);
        expect(jet.pitch).toBeCloseTo(0.17);
        const handoff = { ...jet };
        expect(update(jet, index, roll + 20.1)).toBe(false);
        expect(jet).toEqual(handoff);
        update(jet, index, 0);
        expect(jet).toEqual(start);
    }
    let minimum = Infinity;
    for (let i = 0; i < 57 * 60; i++) {
        for (const [index, jet] of jets.entries()) {
            if (
                update(jet, index, i / 60) &&
                index &&
                i / 60 <= (index - 1) * 12 + 20
            )
                minimum = Math.min(minimum, distance(jet, jets[index - 1]));
        }
    }
    expect(minimum).toBeGreaterThan(40);
    expect(height).not.toHaveBeenCalled();
});
