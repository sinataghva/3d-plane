import { createCanvas } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import {
    distanceLabel,
    drawScope,
    inScope,
    nextRange,
    projectScope,
    scopeReturns
} from './scope.js';

it('requires a current forward radar return inside both angular gates, regardless of camera visibility', () => {
    const edge = {
        radar: true,
        visual: false,
        distance: 160000,
        azimuth: -70,
        elevation: 70
    };
    expect(inScope(edge)).toBe(true);
    expect(inScope({ ...edge, azimuth: 70, elevation: -70 })).toBe(true);
    for (const delta of [
        { azimuth: -71 },
        { azimuth: 71 },
        { elevation: 70.01 },
        { elevation: -71 },
        { distance: 160001 },
        { distance: -1 },
        { radar: false, visual: true }
    ]) {
        expect(inScope({ ...edge, ...delta })).toBe(false);
    }
});
it('keeps nose up, port left and equal range on the same display arc', () => {
    expect(projectScope(0, 160000)).toEqual([0, -1]);
    const [x, y] = projectScope(45, 80000);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeLessThan(0);
    expect(Math.hypot(x, y)).toBeCloseTo(0.5);
    expect(projectScope(-45, 80000)).toEqual([-x, y]);
});
it('keeps the short-range display readable at near distances', () => {
    expect(distanceLabel(340)).toBe('340 m');
    expect(distanceLabel(15200)).toBe('15.2 km');
    expect(distanceLabel(155200)).toBe('155 km');
});

it('cycles display range and positions a 16 km return on the corresponding fraction of the fan', () => {
    let metres = 160000;
    for (const [expected, position] of [
        [160000, 0.1],
        [80000, 0.2],
        [20000, 0.8],
        [160000, 0.1]
    ]) {
        expect(metres).toBe(expected);
        expect(projectScope(0, 16000, metres)).toEqual([0, -position]);
        metres = nextRange(metres);
    }
});

it('preserves the sensor gates and off-scale count while selecting only displayed returns', () => {
    const contact = (distance) => ({
        distance,
        radar: true,
        azimuth: 0,
        elevation: 0
    });
    const near = contact(20000),
        middle = contact(80000),
        edge = contact(160000);
    const returns = [
        edge,
        near,
        middle,
        contact(160001),
        { ...contact(40000), radar: false, visual: true },
        { ...contact(83000), azimuth: -70.01 },
        { ...contact(22000), elevation: 70.01 }
    ];
    expect(scopeReturns(returns, 20000)).toEqual({
        visible: [near],
        nearest: near,
        offScale: 2
    });
    expect(scopeReturns(returns, 80000)).toEqual({
        visible: [near, middle],
        nearest: near,
        offScale: 1
    });
    expect(scopeReturns(returns, 160000)).toEqual({
        visible: [edge, near, middle],
        nearest: near,
        offScale: 0
    });
    expect(scopeReturns([middle, edge], 20000)).toEqual({
        visible: [],
        nearest: undefined,
        offScale: 2
    });
    expect(scopeReturns(returns.slice(3), 20000)).toEqual({
        visible: [],
        nearest: undefined,
        offScale: 0
    });
});

it('draws the confirmed lock ahead of the nearest candidate, keeps pending returns hollow and restores a missed candidate', () => {
    const c = createCanvas(400, 400).getContext('2d');
    c.translate(25, 10);
    c.scale(1.2, 1.2);
    const target = {
        id: 1,
        azimuth: 0,
        elevation: 0,
        distance: 10000,
        radar: true
    };
    const other = { ...target, id: 2, distance: 12000, azimuth: 35 };
    const aims = [target, other];
    const range = 20000;
    const game = { time: 1, lock: 'idle', targetId: null, shots: [] };
    function paint() {
        c.clearRect(0, 0, 240, 192);
        return drawScope(c, 240, 192, aims, game, range, false);
    }
    expect(paint()).toContain('10.0 km');
    const pixel = () => Array.from(c.getImageData(169, 143, 1, 1).data);
    expect(pixel().slice(0, 3)).toEqual([255, 211, 115]);
    game.lock = 'locked';
    game.targetId = 2;
    expect(paint()).toContain('LOCK · 12.0 km');
    game.lock = 'idle';
    game.targetId = null;
    game.shots.push({ targetId: 1 });
    expect(scopeReturns(aims, range, game.shots).nearest).toBe(other);
    expect(paint()).toContain('12.0 km');
    expect(pixel().slice(0, 3)).not.toEqual([255, 211, 115]);
    game.shots.push({ targetId: 2 });
    expect(paint()).toBe('2 ENGAGED');
    expect(scopeReturns(aims, range, game.shots).nearest).toBeUndefined();
    game.shots.shift();
    expect(paint()).toContain('10.0 km');
    expect(pixel().slice(0, 3)).toEqual([255, 211, 115]);
    expect(c.getTransform().e).toBe(25);
    expect(c.getTransform().a).toBeCloseTo(1.2);
});
