import { createCanvas } from '@napi-rs/canvas';
import { expect, it, vi } from 'vitest';
import {
    createLabelMotion,
    drawChartLabels,
    labelBudget
} from './chartLabels.js';
import { mapPlaces } from './mapPlaces.js';
import { referenceFrame } from '../scenery/referenceFrame.js';

it('keeps names anchored through subpixel motion and holds the side that still fits', () => {
    const ctx = createCanvas(726, 247).getContext('2d');
    const text = vi.spyOn(ctx, 'fillText');
    const motion = createLabelMotion();
    const labels = [{ name: 'Argenteuil', point: [290, 40], priority: 2 }];
    function move(dx, boxes = []) {
        drawChartLabels(ctx, labels, boxes, ([x, y]) => [x + dx, y], {
            width: 726,
            height: 247,
            zoom: 1.86,
            gulf: false,
            rich: false,
            motion
        });
        return text.mock.calls.at(-1)[1] - dx;
    }
    const first = move(0);
    for (const dx of [0.2, 0.6, 1.3, 1.8, 0.1, -0.5])
        expect(move(dx)).toBeCloseTo(first);
    const otherSide = move(0, [[297, 18, 409, 63]]);
    expect(otherSide).toBeLessThan(290);
    expect(move(0.6)).toBeCloseTo(otherSide);
});

it('eases place names in and out, yielding immediately to reserved symbols and rotation', () => {
    const ctx = createCanvas(726, 247).getContext('2d');
    const motion = createLabelMotion();
    const label = { name: 'Versailles', point: [180, 100], priority: 2 };
    function paint(now, visible, boxes = [], width = 726) {
        drawChartLabels(ctx, visible ? [label] : [], boxes, (p) => p, {
            width,
            height: 247,
            zoom: 1.86,
            gulf: false,
            rich: false,
            motion,
            now
        });
        return motion.visible.get(label.name)?.alpha;
    }
    expect(paint(0, false)).toBeUndefined();
    expect(paint(20, true)).toBe(0);
    expect(paint(100, true)).toBeCloseTo(0.5);
    expect(paint(180, true)).toBe(1);
    expect(motion.animating).toBe(false);
    expect(paint(220, false)).toBeCloseTo(0.75);
    expect(paint(240, false, [[160, 80, 200, 120]])).toBeUndefined();
    expect(paint(260, true, [], 390)).toBe(1);
    expect(paint(300, false, [], 390)).toBeCloseTo(0.75);
    expect(paint(440, false, [], 390)).toBeUndefined();
    expect(motion.animating).toBe(false);
});

it('budgets by actual drawable size after the mobile header and footer', () => {
    expect(labelBudget(726, 263, 1.86, false)).toBe(16);
    expect(labelBudget(390, 844, 1, false)).toBe(12);
    expect(labelBudget(844, 390, 1, true)).toBe(18);
    expect(labelBudget(1140, 840, 1, true)).toBe(26);
    expect(labelBudget(550, 210, 1, false)).toBeLessThan(12);
    expect(labelBudget(726, 263, 4, false)).toBeGreaterThan(16);
});

it('keeps callsigns and reserved overlays clear of crowded labels, including duplicates', () => {
    const ctx = createCanvas(726, 263).getContext('2d');
    const text = vi.spyOn(ctx, 'fillText');
    const boxes = [[275, 120, 400, 165]];
    const labels = Array.from({ length: 75 }, (_, i) => ({
        point: [20 + (i % 10) * 70, 18 + Math.floor(i / 10) * 32],
        name: 'Town ' + i,
        priority: 3
    }));
    labels.push(
        { name: 'Team', point: [110, 110], color: 'blue', priority: -1 },
        { name: 'Port', point: [220, 90], kind: 'port', priority: 2 },
        { name: 'Port', point: [460, 90], kind: 'port', priority: 2 },
        { name: 'Hidden', point: [335, 140], priority: 2 }
    );
    drawChartLabels(ctx, labels, boxes, (p) => p, {
        width: 726,
        height: 263,
        zoom: 1.86,
        gulf: false,
        rich: false
    });
    const names = text.mock.calls.map(([name]) => name);
    expect(names[0]).toBe('Team');
    expect(names.filter((n) => n === 'Port')).toHaveLength(1);
    expect(names).not.toContain('Hidden');
    expect(names).toHaveLength(17);
    for (const [i, [l, t, r, b]] of boxes.entries())
        expect(
            boxes
                .slice(0, i)
                .some(([x, y, u, v]) => l < u && r > x && t < v && b > y)
        ).toBe(false);
});

it('shares ranked names between maps without changing OSM data or leaking ports across flights', () => {
    const world = {
        frame: referenceFrame([25, 55]),
        data: {
            airfield: 'OMAM',
            places: [{ name: 'Seerik', kind: 'town', point: [10, 20] }]
        }
    };
    const places = mapPlaces(world);
    expect(mapPlaces(world)).toBe(places);
    expect(places.filter((p) => p.kind === 'port')).toHaveLength(7);
    expect(places.map((p) => p.name)).toContain('Sirik');
    expect(world.data.places[0].name).toBe('Seerik');
    const { x, z } = world.frame.local(24.81203, 54.65176);
    expect(places.find((p) => p.name === 'Khalifa Port').point).toEqual([x, z]);
    expect(mapPlaces({ data: {} })).toEqual([]);
});
