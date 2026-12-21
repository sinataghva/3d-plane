import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { Batch } from './parisArchitecture.js';
import { regionalGeometry } from './regionalGeometry.js';
import { createGeography, inFeature } from './geography.js';
import { prepareRegion } from './regionalLife.js';
import { sitesFor } from './regionalSites.js';
import { regionalLandmarks } from './regionalLandmarks.js';
import { createParisTrains, throughDistance } from './parisTrains.js';

const load = (region, file) =>
    JSON.parse(
        readFileSync(
            new URL(
                '../../data/' + region + '/' + file + '.json',
                import.meta.url
            )
        )
    );
test('through trains slow down, dwell, continue forward and wrap only beyond the boundary', () => {
    const at = (t) => throughDistance(t, 10000, 3000);
    expect([-30, -10, 0, 9, 18, 28, 48].map(at)).toEqual([
        2550, 2950, 3000, 3000, 3000, 3050, 3450
    ]);
    expect(at(287)).toBe(Infinity);
    expect(at(306)).toBeLessThan(0);
});
test('an explicit eight metres, airport towers and below-grade passages keep their source meaning', () => {
    const f = {
        kind: 'building',
        points: [
            [0, 0],
            [4, 0],
            [4, 5],
            [0, 5],
            [0, 0]
        ],
        height: 8
    };
    const data = {
        features: [
            { ...f, id: 'w1-0' },
            { ...f, id: 'w2-0' },
            { ...f, id: 'w3-0', aeroway: 'tower' },
            { ...f, id: 'w4-0' }
        ]
    };
    prepareRegion(data, {
        fixed: ['w1'],
        buried: ['w4-0'],
        uses: { w2: 'shed' },
        land: {}
    });
    expect(data.features.map((f) => f.height)).toEqual([
        8,
        expect.any(Number),
        8
    ]);
    expect(data.features[1].height).toBeLessThan(5);
});
for (const [region, airfield] of [
    ['saint-cyr', 'LFPZ'],
    ['luxeuil', 'LFSX'],
    ['tehran', 'OIII']
]) {
    test(
        region +
            ' keeps every modeled footprint unique and all four rail corridors clear',
        () => {
            const data = load(region, 'map'),
                life = load(region, 'life');
            Object.assign(data, { airfield, regionalSites: true });
            prepareRegion(data, life);
            const w = createGeography(
                data,
                load(region, 'elevation'),
                region === 'tehran'
                    ? { icao: 'OIII', runwayRef: '11R/29L' }
                    : undefined
            );
            const ids = sitesFor(data).flatMap((s) => s.ids),
                features = new Set(data.features.map((f) => f.id));
            expect(new Set(ids).size).toBe(ids.length);
            expect(
                ids.filter(
                    (id) => !features.has(id) || !w.replacedLandmarks.has(id)
                )
            ).toEqual([]);
            const labels = regionalLandmarks(w.data).map((l) => l.id);
            expect(new Set(labels).size).toBe(labels.length);
            for (const mesh of w.districts.group.children) {
                expect(
                    mesh.geometry.attributes.position.array.every(
                        Number.isFinite
                    )
                ).toBe(true);
            }
            // Three parallel sweeps along the route, including the bridge profile.
            const failures = [];
            for (const { path, id } of life.services) {
                for (let i = 1; i < path.length; i++) {
                    const [a, b] = path[i - 1],
                        [x, z, hidden] = path[i];
                    if (hidden) continue;
                    const len = Math.hypot(x - a, z - b);
                    for (let j = 0; j < len; j += 2)
                        for (const side of [-1.4, 0, 1.4]) {
                            const u = a + ((x - a) * j - (z - b) * side) / len,
                                v = b + ((z - b) * j + (x - a) * side) / len;
                            const y = w.crossings.railHeight(u, v);
                            if (
                                w.obstacle(u, v, y + 2, 0) === 'building' ||
                                w.obstacle(u, v, y + 4, 0) === 'building'
                            )
                                failures.push([id, u, v]);
                        }
                }
            }
            expect(failures).toEqual([]);
            const trains = createParisTrains(w, {}, life.services);
            const camera = new Vector3(
                life.services[0].path[0][0],
                0,
                life.services[0].path[0][1]
            );
            trains.update(camera, 'high', 2);
            trains.reset();
            trains.update(camera, 'low', 0);
            trains.dispose();
            if (region === 'tehran') {
                // Valiasr platforms tagged building=yes and building=roof.
                for (const [id, x, z] of [
                    ['w1332143700-0', 2806, -10284],
                    ['w1240948364-0', 2275, -2972]
                ]) {
                    expect(features.has(id)).toBe(false);
                    expect(w.obstacle(x, z, w.height(x, z) + 4, 0)).toBe('');
                }
                expect(features.has('w1448398312-0')).toBe(true); // Busway
                expect(features.has('w871857234-0')).toBe(true); // Office
                const reza = sitesFor(data).find((s) => s.id === 'reza');
                const local = (u, v) => [
                    reza.x +
                        u * Math.cos(reza.angle) -
                        v * Math.sin(reza.angle),
                    reza.z + u * Math.sin(reza.angle) + v * Math.cos(reza.angle)
                ];
                const base = w.height(reza.x, reza.z);
                const hit = (u, v, h) => {
                    const [x, z] = local(u, v);
                    return w.obstacle(x, z, base + h, 0);
                };
                expect(hit(0, 0, 10)).toBe('building');
                expect(hit(0, 12, 8)).toBe('');
                expect(hit(0, 12, 22)).toBe('building');
                expect(hit(0, 0, 26)).toBe('building');
                expect(hit(0, 0, 28)).toBe('building');
                expect(hit(0, 0, 28.5)).toBe('');
                expect(hit(8, 0, 26)).toBe('');
                expect(
                    w.obstacle(3357, -1400, w.height(3357, -1400) + 8, 0)
                ).toBe('building');
                expect(
                    w.obstacle(3408, -1350, w.height(3408, -1350) + 8, 0)
                ).toBe('');
                const tower = sitesFor(data).find((s) => s.id === 'toghrol');
                const rim = w.districts.group.getObjectByName(
                    tower.name
                ).geometry;
                const rimPos = rim.attributes.position,
                    indices = rim.index;
                let topTriangles = 0;
                for (let i = 0; i < indices.count; i += 3) {
                    if (
                        [0, 1, 2].every(
                            (j) => rimPos.getY(indices.getX(i + j)) === 20
                        )
                    )
                        topTriangles++;
                }
                // Exactly one pair of triangles per edge of the star-shaped rim.
                expect(topTriangles).toBe(96);
                const palace = sitesFor(data).find((s) => s.id === 'niavaran');
                const pool = w.districts.group.getObjectByName(palace.name);
                const pos = pool.geometry.attributes.position;
                const water = [];
                for (let i = 0; i < pos.count; i++) {
                    if (
                        Math.abs(pos.getX(i)) === 13.5 &&
                        Math.abs(pos.getZ(i) - 49) === 5
                    ) {
                        const p = new Vector3()
                            .fromBufferAttribute(pos, i)
                            .applyEuler(pool.rotation)
                            .add(pool.position);
                        expect(p.y).toBeGreaterThan(w.height(p.x, p.z));
                        water.push(p.y);
                    }
                }
                expect(water.length).toBeGreaterThan(0);
                expect(Math.max(...water) - Math.min(...water)).toBeCloseTo(
                    0.08
                );
                expect(hit(0, 52, 5)).toBe('');
                const rey = sitesFor(data).find((s) => s.id === 'rey');
                for (const u of [-90, -83, -74, -70])
                    for (const v of [16, 49]) {
                        const x =
                            rey.x +
                            u * Math.cos(rey.angle) -
                            v * Math.sin(rey.angle);
                        const z =
                            rey.z +
                            u * Math.sin(rey.angle) +
                            v * Math.cos(rey.angle);
                        expect(
                            w.obstacle(x, z, w.height(rey.x, rey.z) + 4, 0)
                        ).toBe('');
                    }
                const shrine = data.features.find(
                    (f) => f.id === 'w168091064-0'
                );
                expect(inFeature(reza.x, reza.z, shrine)).toBe(false);
                expect(
                    w.obstacle(3337, -1232, w.height(3337, -1232) + 4, 0)
                ).toBe('');
            }
            if (region === 'luxeuil') {
                const lake = data.features.find((f) => f.id === 'w121376028-0');
                const levels = lake.points.map((p) => w.height(...p));
                expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(
                    0.02
                );
                const span = data.features.find((f) => f.id === 'w128522590-0');
                const [x, z] = span.points[Math.floor(span.points.length / 2)];
                const y = w.crossings.railHeight(x, z);
                expect(y - w.height(x, z)).toBeGreaterThan(1.3);
                expect(w.crossings.contains(x, z, y - 0.24)).toBe(true);
                expect(w.crossings.contains(x, z, y + 1)).toBe(false);
                expect(life.services[0].path.some((p) => p[2])).toBe(true);
            }
        },
        20000
    );
}

test('indexed masonry keeps the exact span, face normals and separate glazing tint', () => {
    const b = new Batch();
    const a = [18672.125, 3.4, 407],
        c = [18674.875, 3.4, 410];
    b.quad(a, [18674.875, 3.4, 407], c, [18672.125, 3.4, 410], 0x355266);
    b.triangle(a, c, [18672.125, 3.4, 410], 0xffcb43);
    b.triangle(a, c, [18674.875, 3.4, 407], 0xffcb43);
    const original = b.geometry();
    const compact = regionalGeometry(b);
    expect(compact.index.count).toBe(12);
    expect(compact.attributes.position.count).toBe(10);
    for (const name of ['position', 'normal', 'color']) {
        for (let i = 0; i < 12; i++) {
            const from = new Vector3().fromBufferAttribute(
                original.attributes[name],
                i
            );
            const to = new Vector3().fromBufferAttribute(
                compact.attributes[name],
                compact.index.getX(i)
            );
            if (name === 'position') expect(to).toEqual(from);
            else expect(from.distanceTo(to)).toBeLessThan(0.00003);
        }
    }
});
