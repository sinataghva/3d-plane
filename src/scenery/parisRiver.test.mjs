import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import * as THREE from 'three';
import { appendParisBoat, BOAT_HEIGHT } from './parisBoats.js';
import { addParisQuays, createParisQuays } from './parisQuays.js';
import { createSeineBridges } from './seineBridges.js';
import { indexScenerySurfaces } from './scenerySurfaces.js';

const cut = JSON.parse(
    readFileSync(
        new URL('../../data/paris/seine.json', import.meta.url),
        'utf8'
    )
);
const source = {
    id: cut.id,
    kind: 'water',
    points: [
        [0, 0],
        [40, 0],
        [40, 10],
        [0, 10],
        [0, 0]
    ],
    holes: [],
    line: false
};
const data = { centralSeine: cut, features: [source] };
const q = createParisQuays(data, 0, () => 36);

test('both sides of the former Saint-Cloud cut share water and leave the islands dry', () => {
    for (const z of [3340, 3560, 3650, 3745, 3830]) {
        expect(q.level(-7460, z)).toBeCloseTo(27.92);
    }
    expect(q.level(1621, 1684)).toBeUndefined();
    expect(q.level(0, 0)).toBeUndefined();
    expect(q.channels.has('r3238606-0')).toBe(true);
    expect(q.channels.has('r2191006-0')).toBe(true);
    expect(q.replaced.has('w22063856')).toBe(true);
    expect(q.replaced.has('w26757407')).toBe(true);
    expect(q.bridges.contains(-7421, 3193, 40.5, 0)).toBe(true);
    expect(q.bridges.contains(-7421, 3193, 52, 0)).toBe(false);
});

test('the water mesh uses one up normal across the merged reach and no duplicate overlay', () => {
    const terrain = new THREE.PlaneGeometry(50524, 37848, 256, 256);
    const group = new THREE.Group();
    addParisQuays(
        terrain,
        { quays: q, minX: -25262, minZ: -18924, width: 50524, depth: 37848 },
        group
    );
    const water = group.getObjectByName('Seine');
    const { position, normal } = water.geometry.attributes;
    expect(normal.count).toBe(position.count);
    expect(normal.array.every((v, i) => v === (i % 3 === 1 ? 1 : 0))).toBe(
        true
    );
    expect(position.array.every(Number.isFinite)).toBe(true);
    const emitted = [];
    const features = [
        source,
        { ...source, id: 'r3238606-0' },
        {
            ...source,
            id: 'w22063856',
            line: true,
            kind: 'rail',
            bridge: 'yes',
            points: [
                [0, 4],
                [40, 4]
            ]
        }
    ];
    indexScenerySurfaces(
        {
            data: { ...data, features },
            quays: q,
            minX: -50,
            maxX: 50,
            minZ: -50,
            maxZ: 50
        },
        50,
        (_x, _z, patch) => emitted.push(patch)
    );
    expect(emitted).toEqual([]);
});

test('bridge collision follows the deck and piers, leaving open water beneath a span', () => {
    const sections = Array.from({ length: 11 }, (_, i) => [i * 10, 0, 18]);
    const b = createSeineBridges(
        [['bridge', 'road', sections]],
        () => 4,
        () => 0
    );
    expect(b.contains(50, 0, 2, 0)).toBe(true);
    expect(b.contains(25, 0, 2, 0)).toBe(false);
    expect(b.contains(25, 0, 6, 0)).toBe(true);
    expect(b.contains(25, 20, 6, 0)).toBe(false);
    expect(b.contains(50, 0, 12, 0)).toBe(false);
});

test('verified regional and streamed houseboats use a low hull with no building windows', () => {
    expect(q.boats.has('w871932743-0')).toBe(true);
    expect(q.boats.has('w871932744-0')).toBe(true);
    expect(q.boats.has('w520966500-0')).toBe(false);
    const batch = { positions: [], colors: [], windows: [] };
    appendParisBoat({ ...source, id: 'w871932744-0' }, batch, () => 21);
    const ys = batch.positions.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(21 + BOAT_HEIGHT);
    expect(Math.min(...ys)).toBeLessThan(21);
    expect(batch.windows.every((v) => v === 0)).toBe(true);
    expect(batch.colors).toHaveLength(batch.positions.length);
    expect(batch.windows).toHaveLength(batch.positions.length);
});
