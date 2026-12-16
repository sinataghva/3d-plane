import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import * as THREE from 'three';
import { appendBoat, BOAT_HEIGHT } from './boats.js';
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
    appendBoat({ ...source, id: 'w871932744-0' }, batch, () => 21);
    const ys = batch.positions.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(21 + BOAT_HEIGHT);
    expect(Math.min(...ys)).toBeLessThan(21);
    expect(batch.windows.every((v) => v === 0)).toBe(true);
    expect(batch.colors).toHaveLength(batch.positions.length);
    expect(batch.windows).toHaveLength(batch.positions.length);
});

test('the single arch clears the river and has four solid, separate pylons', () => {
    const bridges = q.bridges;
    const model = bridges.mesh.getObjectByName('Pont Alexandre III');
    const hit = (x, y, z) => {
        const p = model.localToWorld(new THREE.Vector3(x, y, z));
        return bridges.contains(p.x, p.z, p.y, 0);
    };
    expect(hit(0, 0, 0)).toBe(false);
    expect(hit(0, 3.8, 0)).toBe(true);
    for (const z of [-65.5, 65.5]) {
        expect(hit(0, 8, z)).toBe(false);
        for (const x of [-24.6, 24.6]) {
            expect(hit(x, 16, z)).toBe(true);
            expect(hit(x, 25, z)).toBe(false);
        }
    }
});

test('Bir-Hakeim separates the Métro from the road and clears both channels', () => {
    const model = q.bridges.mesh.getObjectByName('Pont de Bir-Hakeim');
    const hit = (x, y, z) => {
        const p = model.localToWorld(new THREE.Vector3(x, y, z));
        return q.bridges.contains(p.x, p.z, p.y, 0);
    };
    for (const z of [-57, 65]) {
        expect(hit(0, 0, z)).toBe(false);
        expect(hit(0, 2.5, z)).toBe(true);
        expect(hit(0, 6, z)).toBe(false);
        expect(hit(0, 10, z)).toBe(true);
        expect(hit(7, 10, z)).toBe(false);
    }
    for (const z of [-84, -30, 44, 86]) expect(hit(0, -2, z)).toBe(true);
    expect(hit(3.2, 6, -60)).toBe(true);
    expect(hit(3.2, 6, -57)).toBe(false);
    expect(hit(0, 6, 10)).toBe(false);
    expect(hit(4, 6, 10)).toBe(true);
});

test('both custom bridges keep their main silhouette as fine detail fades', () => {
    for (const name of ['Pont Alexandre III', 'Pont de Bir-Hakeim']) {
        const model = q.bridges.mesh.getObjectByName(name);
        expect(model.children).toHaveLength(3);
        for (const mesh of model.children) {
            const { position, normal, color } = mesh.geometry.attributes;
            expect(position.array.every(Number.isFinite)).toBe(true);
            expect(normal.count).toBe(position.count);
            expect(color.count).toBe(position.count);
        }
        const [base, mid, near] = model.children;
        const at = (d, quality = 'high') =>
            q.bridges.update(
                model.position.clone().add(new THREE.Vector3(d, 0, 0)),
                quality
            );
        at(40);
        expect(near.material.opacity).toBe(1);
        at(1030);
        expect(near.material.opacity).toBeGreaterThan(0);
        expect(near.material.opacity).toBeLessThan(1);
        at(1030, 'low');
        expect(near.visible).toBe(false);
        at(3000);
        expect(mid.visible).toBe(false);
        expect(base.visible).toBe(true);
        at(40);
        expect(near.visible).toBe(true);
    }
});

test('all twelve Pont Neuf vaults agree with collision at their crowns and piers', () => {
    for (const [name, first, last, count] of [
        ['Grand Bras', -133, 0, 7],
        ['Petit Bras', 59, 128, 5]
    ]) {
        const model = q.bridges.mesh.getObjectByName('Pont Neuf · ' + name);
        const shell = model.children[0];
        model.updateMatrixWorld(true);
        const point = (x, t, y) =>
            model.localToWorld(new THREE.Vector3(x, y, t));
        const hit = (p) => q.bridges.contains(p.x, p.z, p.y, 0);
        const step = (last - first) / count;
        for (let i = 0; i < count; i++) {
            const t = first + (i + 0.5) * step;
            const ray = new THREE.Raycaster(
                point(0, t, -20),
                new THREE.Vector3(0, 1, 0)
            );
            const crown = ray.intersectObject(shell, false)[0].point;
            expect(hit(crown.clone().add(new THREE.Vector3(0, 0.15, 0)))).toBe(
                true
            );
            expect(hit(crown.clone().add(new THREE.Vector3(0, -0.15, 0)))).toBe(
                false
            );
            expect(hit(point(0, first + i * step, -4))).toBe(true);
        }
        if (name === 'Grand Bras') {
            expect(hit(point(-25, 29.3, 7))).toBe(true);
            expect(hit(point(-18, 29.3, 7))).toBe(false);
        }
    }
});
