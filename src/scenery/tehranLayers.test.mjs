import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { prepareRegion } from './regionalLife.js';
import { tehranBuildingStyle } from './tehranBuildingStyle.js';
import { packBuilding, unpackBuilding } from './compactBuilding.js';
import { sportsLayout, sportsMeshes } from './sports.js';
import { clipToTerrain, createRenderedHeight } from './groundDetail.js';

const read = (file) =>
    JSON.parse(
        readFileSync(
            new URL('../../data/tehran/' + file + '.json', import.meta.url)
        )
    );
test('platform lineage covers every split part and preserves adjacent offices and busways', () => {
    const ids = read('bus-platforms');
    expect(ids).toHaveLength(12);
    const data = {
        airfield: 'OIII',
        features: [
            ...ids.map((id) => ({ kind: 'building', id: id + '-1' })),
            { id: 'w871857234-0', kind: 'building' },
            { id: 'w1448398312-0', kind: 'road' }
        ]
    };
    prepareRegion(data, { fixed: [], buried: [], uses: {}, land: {} });
    expect(data.features.map((f) => f.id)).toEqual([
        'w871857234-0',
        'w1448398312-0'
    ]);
});
test('streamed footprints keep 52-bit identities, coordinates, style and explicit height', () => {
    const f = {
        id: 'o4503599627370495-0',
        kind: 'building',
        name: '',
        line: false,
        points: [
            [-42.3, 1.1],
            [12, -20],
            [10, 20],
            [-42.3, 1.1]
        ],
        holes: [],
        height: 8,
        roofTint: 0x1afeeee,
        buildingType: 'residential'
    };
    const packed = JSON.parse(JSON.stringify(packBuilding(f)));
    expect(unpackBuilding(packed)).toEqual(f);
    const tinted = tehranBuildingStyle(f);
    const original = tehranBuildingStyle({ ...f, roofTint: 0 });
    expect(tinted.wall).toBe(original.wall);
    expect(tinted.roof).not.toBe(original.roof);
    const courtyard = { ...f, holes: [f.points] };
    expect(packBuilding(courtyard)).toBe(courtyard);
});
test('sports grounds keep the air above fields clear and collide at mapped stands', () => {
    const venues = read('sports');
    const plan = sportsLayout(venues, (x, z) => x * 0.03 + z * 0.01);
    expect(venues).toHaveLength(29);
    expect(venues.filter((v) => v.strips || v.stands.length)).toHaveLength(11);
    for (const site of plan.sites) {
        const { x, z, angle, pitch, strips } = site.v;
        if (pitch) {
            expect(plan.field(x, z)).toBeCloseTo(site.plane(0, 0) + 0.66);
            expect(plan.obstacle(x, z, site.plane(0, 0) + 1)).toBe(false);
        }
        if (strips) {
            const [, p, q] = strips[Math.floor(strips.length / 2)];
            const a = ((p[0] + q[0]) * (p[2] + p[3] + q[2] + q[3])) / 8;
            const b = ((p[1] + q[1]) * (p[2] + p[3] + q[2] + q[3])) / 8;
            const X = x + a * Math.cos(angle) + b * Math.sin(angle),
                Z = z + b * Math.cos(angle) - a * Math.sin(angle);
            expect(plan.obstacle(X, Z, site.plane(a, b) + 1)).toBe(true);
            expect(plan.obstacle(X, Z, site.plane(a, b) + 20)).toBe(false);
        }
    }
    const group = sportsMeshes(plan);
    group.traverse((o) => {
        if (!o.isMesh) return;
        expect(
            o.geometry.attributes.position.array.every(Number.isFinite)
        ).toBe(true);
        o.geometry.dispose();
        o.material.dispose();
    });
});
test('terrain interpolation and cuts use the same last triangle of a denser grid', () => {
    const world = {
        width: 512,
        depth: 512,
        minX: 0,
        minZ: 0,
        terrainSegments: 512,
        height: (x, z) => (x === 511 && z === 511 ? 20 : 0)
    };
    const height = createRenderedHeight(world);
    expect(height(511.25, 511.25)).toBeCloseTo(10);
    expect(height(511.75, 511.75)).toBe(0);
    const vertices = clipToTerrain(
        [
            [511, 511],
            [512, 511],
            [512, 512],
            [511, 512]
        ],
        world
    );
    let area = 0;
    for (let i = 0; i < vertices.length; i += 3) {
        const [a, b, c] = vertices.slice(i, i + 3);
        area +=
            Math.abs(
                (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            ) / 2;
        const signs = [a, b, c].map(([x, z]) => x + z - 1023);
        expect(Math.max(...signs) * Math.min(...signs)).toBeGreaterThanOrEqual(
            0
        );
    }
    expect(area).toBeCloseTo(1);
});

test('field queries retain source order across signed cell boundaries', () => {
    const venue = (x) => ({
        x,
        z: -500,
        angle: 0,
        tracks: [],
        stands: [],
        pitch: {
            w: 40,
            h: 40,
            ground: [
                [
                    [
                        [-20, -20],
                        [20, -20],
                        [20, 20],
                        [-20, 20]
                    ]
                ]
            ]
        }
    });
    const first = venue(-2),
        second = venue(5);
    const height = (x) => 0.0001 * x * x;
    const plan = sportsLayout([first, second], height);
    const a = sportsLayout([first], height),
        b = sportsLayout([second], height);
    for (const x of [-21, -1, 1, 24, 500])
        for (const z of [-501, -499])
            expect(plan.field(x, z)).toBe(a.field(x, z) ?? b.field(x, z));
    expect(plan.field(1, -499)).toBeDefined();
});
