import { createCanvas } from '@napi-rs/canvas';
import { expect, it, vi } from 'vitest';
import { drawChartLabels, labelBudget } from './chartLabels.js';
import { mapPlaces } from './mapPlaces.js';
import { referenceFrame } from '../scenery/referenceFrame.js';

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
