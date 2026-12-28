import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { Vector3, Matrix4 } from 'three';
import { createParisTrains, trainDistance } from './parisTrains.js';
import { parisTrees } from './parisTrees.js';

const { trees, routes } = JSON.parse(
    readFileSync(new URL('../../data/paris/life.json', import.meta.url), 'utf8')
);

it('connects each of the seven Paris terminals to the boundary without reversing on a link', () => {
    expect(Object.keys(routes).sort()).toEqual([
        'austerlitz',
        'gare-bercy',
        'gare-est',
        'gare-lyon',
        'gare-montparnasse',
        'gare-nord',
        'saint-lazare'
    ]);
    for (const points of Object.values(routes)) {
        const [x, z] = points.at(-1);
        expect(
            Math.max(
                Math.abs(x) /
                    (111320 * 0.345 * Math.cos((48.87 * Math.PI) / 180)),
                Math.abs(z) / (111320 * 0.17)
            )
        ).toBeGreaterThanOrEqual(0.99999);
        let last;
        for (let i = 1; i < points.length; i++) {
            const [a, b] = points[i - 1],
                [u, v] = points[i];
            const delta = new Vector3(u - a, 0, v - b);
            if (
                !Number.isFinite(delta.length()) ||
                delta.length() <= 0.01 ||
                (last && last.dot(delta) < 0)
            )
                throw Error('Disconnected or reversed rail link');
            last = delta;
        }
    }
});

it('brakes, waits at the buffers, accelerates and returns after clearing the map', () => {
    const length = 18000,
        d = (t) => trainDistance(t, length);
    expect(d(-10)).toBeCloseTo(60);
    for (const t of [0, 5, 17, 18]) expect(d(t)).toBeCloseTo(0);
    expect(d(28)).toBeCloseTo(d(-10));
    const end = 15 + (length + 120) / 36;
    expect(d(end + 17)).toBeGreaterThan(length);
    expect(d(end + 32)).toBe(Infinity);
    expect(d(end + 51)).toBeGreaterThan(length);
    expect(d(end + 58)).toBeLessThan(length);
    expect(d(end * 2 + 50)).toBeCloseTo(0);
});

it('hides tunnel cars and follows the height of the viaduct, including pause and reset', () => {
    const ramp = [
        [0, 0, 0, 9],
        [0, 950, 0, 19]
    ];
    const world = {
        height: () => 0,
        quays: { bridges: { metroPaths: [ramp] } }
    };
    const trains = createParisTrains(world, {
        'gare-nord': [
            [0, 0],
            [0, 550, 1],
            [0, 900]
        ]
    });
    const [main, metro] = trains.mesh.children;
    const advance = (t) => trains.update(new Vector3(), 'high', t);
    const p = () => {
        const m = new Matrix4();
        metro.getMatrixAt(0, m);
        return new Vector3().setFromMatrixPosition(m);
    };
    advance(0);
    expect(main.count).toBe(0);
    expect(metro.count).toBe(5);
    const first = p();
    expect(first.y).toBeCloseTo(9 + first.z / 95);
    advance(1);
    const next = p();
    expect(next.z - first.z).toBeCloseTo(15);
    advance(0);
    expect(p()).toEqual(next);
    trains.reset();
    advance(0);
    expect(p()).toEqual(first);
    trains.dispose();
});

it('streams mapped trees in both hemispheres of the local grid and evicts old cells', () => {
    expect(Object.keys(trees).length).toBeGreaterThan(8000);
    const world = {
        height: () => 3,
        obstacle: () => '',
        onRunway: () => false
    };
    const { group, update } = parisTrees(world, {
        '-1,-1': [159999],
        '3,0': [0],
        '9,9': [0]
    });
    update({ x: 0, z: 0 }, 'low');
    expect(group.children).toHaveLength(1);
    const m = new Matrix4();
    group.updateMatrixWorld(true);
    group.children[0].getMatrixAt(0, m);
    m.premultiply(group.children[0].matrixWorld);
    expect(m.elements[12]).toBe(-1);
    expect(m.elements[14]).toBe(-1);
    update({ x: 0, z: 0 }, 'high');
    expect(group.children).toHaveLength(2);
    update({ x: 3500, z: 3500 }, 'high');
    expect(group.children).toHaveLength(1);
    group.updateMatrixWorld(true);
    group.children[0].getMatrixAt(0, m);
    m.premultiply(group.children[0].matrixWorld);
    expect(m.elements[12]).toBe(3600);
});
