import { expect, test } from 'vitest';
import * as THREE from 'three';
import {
    appendMansard,
    createParisRoofDetails,
    parisMansardCandidate,
    planMansard
} from './parisMansard.js';

const block = [
    [0, 0],
    [32, 0],
    [32, 24],
    [0, 24]
];
/** @param {number[][][]} rings */
function build(rings) {
    const paths = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
    const triangles = THREE.ShapeUtils.triangulateShape(
        paths[0],
        paths.slice(1)
    );
    const points = rings.flat();
    const plan = planMansard(
        points,
        rings.map((r) => r.length),
        triangles
    );
    if (!plan) throw new Error('Expected a valid roof');
    /** @type {{a:number[],b:number[],c:number[],uv:number[]}[]} */
    const faces = [];
    /** @type {import('./parisMansard.js').Front[]} */
    const fronts = [];
    appendMansard(
        plan,
        points,
        rings[0].length,
        triangles,
        20 - plan.rise,
        new THREE.Color(0x818994),
        (a, b, c, color, uv) => faces.push({ a, b, c, uv }),
        fronts
    );
    return { faces, fronts, plan };
}

test('central Paris homes qualify without replacing tagged flat roofs or utility buildings', () => {
    const f = {
        id: 'w2',
        kind: 'building',
        name: '',
        line: false,
        points: [],
        holes: [],
        height: 20
    };
    expect(parisMansardCandidate(f, 20, 20, 500)).toBe(true);
    for (const override of [
        { roofShape: 'flat' },
        { aeroway: 'hangar' },
        { palace: true },
        { buildingType: 'office' },
        { buildingType: 'industrial' },
        { height: 43 },
        { height: 8 }
    ])
        expect(parisMansardCandidate({ ...f, ...override }, 0, 0, 500)).toBe(
            false
        );
    expect(parisMansardCandidate(f, -6500, 0, 500)).toBe(false);
});

test('both winding orders preserve the courtyard, upward normals and building height', () => {
    const yard = [
        [10, 8],
        [22, 8],
        [22, 16],
        [10, 16]
    ];
    for (const outer of [block, [...block].reverse()])
        for (const inner of [yard, [...yard].reverse()]) {
            const { faces, plan } = build([outer, inner]);
            let area = 0;
            for (const { a, b, c, uv } of faces) {
                const twice =
                    (b[2] - a[2]) * (c[0] - a[0]) -
                    (b[0] - a[0]) * (c[2] - a[2]);
                expect(twice).toBeGreaterThan(0);
                area += twice / 2;
                expect(uv.every(Number.isFinite)).toBe(true);
            }
            expect(area).toBeCloseTo(32 * 24 - 12 * 8);
            expect(plan.cap[4][0]).toBeLessThan(10);
            expect(
                new Set(faces.flatMap(({ a, b, c }) => [a[1], b[1], c[1]]))
            ).toEqual(new Set([20 - plan.rise, 20 - plan.rise + 2.9, 20]));
            expect(2.9 / plan.lower).toBeGreaterThan(2);
            expect(
                (plan.rise - 2.9) / (plan.cap[0][0] - plan.lower)
            ).toBeCloseTo(0.28);
        }
});

test('offsets adapt at a reentrant corner and reject collapsed or inconsistent rings', () => {
    const { plan } = build([
        [
            [0, 0],
            [24, 0],
            [24, 6],
            [8, 6],
            [8, 18],
            [0, 18]
        ]
    ]);
    expect(plan.cap[0][0]).toBeLessThan(3);
    const triangles = [
        [0, 1, 2],
        [0, 2, 3]
    ];
    expect(planMansard(block, [3], triangles)).toBeNull();
    expect(planMansard([...block, block[0]], [5], triangles)).toBeNull();
    expect(
        planMansard(
            [
                [0, 0],
                [20, 0],
                [20, 1],
                [0, 1]
            ],
            [4],
            triangles
        )
    ).toBeNull();
});

test('ornaments ease in with distance and batch age and disappear on eviction or Low', () => {
    const { fronts } = build([block]);
    const f = fronts[0];
    const batch = new THREE.BufferGeometry();
    batch.setAttribute(
        'buildingBorn',
        new THREE.Float32BufferAttribute([10], 1)
    );
    const details = createParisRoofDetails();
    details.register(batch, [f]);
    const dormers = /** @type {THREE.InstancedMesh} */ (
        details.group.children[0]
    );
    /** @param {number} distance */
    const sample = (distance, quality = 'high', time = 11) => {
        details.update({ x: f.x, y: f.y + distance, z: f.z }, quality, time);
        return dormers.count ? dormers.instanceMatrix.array[5] : 0;
    };
    expect(sample(0, 'high', 10)).toBe(0);
    expect(sample(0, 'high', 10.55)).toBeCloseTo(0.5);
    expect(sample(325)).toBe(0);
    expect(sample(247)).toBeCloseTo(0.5);
    expect(sample(247, 'balanced')).toBe(0);
    expect(sample(100, 'balanced')).toBe(1);
    expect(sample(0, 'low')).toBe(0);
    expect(sample(0)).toBe(1);
    batch.dispose();
    expect(sample(0)).toBe(0);
});
