import { expect, test } from 'vitest';
import { vegetationClearance, woodlandSchedule } from './vegetationLayout.js';

/** @param {string} id @param {number} x */
const forest = (id, x) => ({
    id,
    kind: 'forest',
    points: [
        [x, 0],
        [x + 100, 0],
        [x + 100, 100],
        [x, 100]
    ],
    holes: [],
    line: false,
    name: ''
});
test('woodland distribution is independent of source polygon order', () => {
    const a = forest('a', 0),
        b = forest('b', 1800),
        c = forest('c', 0);
    /** @param {import('./geography.js').GeoFeature[]} features */
    const world = (features) => ({
        minX: 0,
        maxX: 3000,
        minZ: 0,
        maxZ: 1000,
        data: { features }
    });
    expect(woodlandSchedule(world([a, b, c]))).toEqual(
        woodlandSchedule(world([c, b, a]))
    );
    expect(woodlandSchedule(world([a, b, c]))).toHaveLength(2);
});
test('canopies clear roads across spatial cell boundaries but tunnels do not remove trees', () => {
    const road = {
        ...forest('road', 0),
        kind: 'road',
        line: true,
        width: 12,
        points: [
            [245, -100],
            [245, 100]
        ]
    };
    const clear = vegetationClearance([road]);
    expect(clear(251, 0)).toBe(false);
    expect(clear(260, 0)).toBe(true);
    expect(vegetationClearance([{ ...road, tunnel: 'yes' }])(245, 0)).toBe(
        true
    );
});

test.each(['building', 'water', 'taxiway'])(
    'Luxeuil canopies clear %s outlines and hole edges across cells',
    (kind) => {
        const area = {
            ...forest('area', 155),
            kind,
            points: [
                [155, 0],
                [255, 0],
                [255, 100],
                [155, 100],
                [155, 0]
            ],
            holes: [
                [
                    [180, 25],
                    [230, 25],
                    [230, 75],
                    [180, 75],
                    [180, 25]
                ]
            ]
        };
        const clear = vegetationClearance([area], true);
        expect(clear(262, 50)).toBe(false);
        expect(clear(150, 50)).toBe(false);
        expect(clear(170, 50)).toBe(false);
        expect(clear(185, 50)).toBe(false);
        expect(clear(205, 50)).toBe(true);
        expect(clear(265, 50)).toBe(true);
        expect(vegetationClearance([area])(262, 50)).toBe(true);
    }
);

test('Luxeuil protects stream banks but permits trees over culverts', () => {
    const stream = {
        ...forest('stream', 0),
        kind: 'waterway',
        line: true,
        width: 4,
        points: [
            [245, 0],
            [245, 100]
        ]
    };
    expect(vegetationClearance([stream], true)(255, 50)).toBe(false);
    expect(
        vegetationClearance([{ ...stream, tunnel: 'culvert' }], true)(245, 50)
    ).toBe(true);
});
