import { afterEach, expect, test, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import * as T from 'three';
import { createGroundDetail } from './groundDetail.js';
import { districtGeometry } from './parisDistrict.js';
import { treeDetail } from './treeDetail.js';
import { WOOD } from './landGrid.js';
import { scatterTrees } from './forest.js';
import { instanceStaticScenery } from '../rendering/instancing.js';
import { createRunwayLights } from '../rendering/runwayLights.js';

afterEach(() => vi.unstubAllGlobals());

const x = -384000,
    z = 488000;

test('nested static batches retain a millimetre offset at the edge of a chart', () => {
    const root = new T.Group(),
        original = new T.Mesh(new T.BoxGeometry());
    root.rotation.y = 0.41;
    original.position.set(x + 0.001, 15, z - 0.001);
    root.add(original);
    root.updateMatrixWorld(true);
    const expected = new T.Vector3().setFromMatrixPosition(
        original.matrixWorld
    );
    instanceStaticScenery(root, [original]);
    root.updateMatrixWorld(true);
    const batch = root.children[0],
        matrix = new T.Matrix4();
    batch.getMatrixAt(0, matrix);
    const actual = new T.Vector3().setFromMatrixPosition(
        matrix.premultiply(batch.matrixWorld)
    );
    expect(actual.distanceTo(expected)).toBeLessThan(0.00002);
    expect(
        batch.boundingSphere
            .clone()
            .applyMatrix4(batch.matrixWorld)
            .containsPoint(actual)
    ).toBe(true);
});

test('district worker transmits local vertices with chart bounds and building offsets', () => {
    const ring = [
        [0, 0],
        [12, 0],
        [12, 15],
        [0, 15],
        [0, 0]
    ].map(([u, v]) => [x + u + 0.001, z + v - 0.002]);
    const r = districtGeometry(
        [['b', 10, ring, []]],
        {
            minX: x - 100,
            minZ: z - 100,
            width: 200,
            depth: 200,
            heights: new Float32Array(4)
        },
        new Set()
    );
    expect(r.minX).toBe(ring[0][0]);
    expect(r.maxZ).toBe(ring[2][1]);
    expect(r.position[0] + r.x).toBeCloseTo(ring[0][0], 5);
    expect(r.position[2] + r.z).toBeCloseTo(ring[0][1], 5);
    expect(r.offsets[1]).toBe(r.position.length / 3);
});

test('pavement and late street layers share chart coordinates across a 500 m seam', () => {
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
    let publish;
    const points = [
        [x - 60, z + 25.113],
        [x + 60, z + 25.113]
    ];
    const world = {
        width: 2048,
        depth: 2048,
        minX: x - 1024,
        minZ: z - 1024,
        terrainSegments: 32,
        height: () => 0,
        elevationStream: { height: () => 0 },
        data: {
            airfield: 'Test',
            features: [
                {
                    id: 'a',
                    kind: 'taxiway',
                    line: true,
                    width: 12,
                    surface: 'asphalt',
                    points,
                    holes: []
                }
            ],
            city: {
                register: (kind, callback) => {
                    if (kind === 's') publish = callback;
                }
            }
        }
    };
    const detail = createGroundDetail(world);
    const update = () => detail.update({ x, y: 5, z }, 'high', 0.32);
    for (let i = 0; i < 4; i++) update();
    const road = {
        kind: 'road',
        points: [
            [x + 5, z + 90.013],
            [x + 45, z + 90.013]
        ],
        width: 10
    };
    publish({ [x / 500 + ',' + z / 500]: { ribbons: [[road, [0, 0, 2]]] } });
    for (let i = 0; i < 4; i++) update();
    detail.group.updateMatrixWorld(true);
    const kinds = [];
    detail.group.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const kind = mesh.material.userData.kind;
        const box = new T.Box3().setFromObject(mesh);
        kinds.push(kind);
        expect(box.getCenter(new T.Vector3()).z).toBeCloseTo(
            z + (kind === 'road' ? 90.013 : 25.113),
            4
        );
        expect(Math.abs(box.min.x - x)).toBeLessThan(61);
    });
    expect(kinds.filter((k) => k === 'taxiPaint')).toHaveLength(2);
    expect(kinds).toContain('road');
    detail.dispose();
});

test('runway numbers read left to right on both reciprocal approaches', () => {
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
    const runway = {
        id: 'strip',
        kind: 'runway',
        ref: '09R/27L',
        line: true,
        width: 46,
        surface: 'asphalt',
        points: [
            [x - 450, z],
            [x + 450, z]
        ],
        holes: []
    };
    const detail = createGroundDetail({
        width: 2048,
        depth: 2048,
        minX: x - 1024,
        minZ: z - 1024,
        terrainSegments: 32,
        height: () => 0,
        elevationStream: { height: () => 0 },
        data: { airfield: 'Test', features: [runway] }
    });
    for (let i = 0; i < 4; i++) detail.update({ x, y: 5, z }, 'high', 0.32);
    const numbers = [];
    detail.group.traverse((mesh) => {
        const kind = mesh.material?.userData.kind;
        if (!kind?.startsWith('number')) return;
        numbers.push(kind);
        const { position, uv } = mesh.geometry.attributes;
        // On 09R the pilot faces east and their right side is south (+Z).
        const right = kind === 'number09R' ? 1 : -1;
        for (let i = 0; i < position.count; i++) {
            const across = (position.getZ(i) + mesh.position.z - z) * right;
            if (Math.abs(across) > 0.01)
                expect((uv.getX(i) - 0.5) * across).toBeGreaterThan(0);
        }
    });
    expect(numbers.sort()).toEqual(['number09R', 'number27L']);
    detail.dispose();
});

test('runway edge fixtures keep their offset from the same lane as the glow', () => {
    const lights = createRunwayLights(
        () => 0,
        () => true
    );
    lights.register({
        points: [
            [x, z],
            [x + 1000, z]
        ],
        width: 50,
        paved: true
    });
    lights.update({ x, y: 5, z }, 'night');
    expect(lights.group.children).toHaveLength(2);
    for (const mesh of lights.group.children) {
        const bounds = new T.Box3().setFromObject(mesh);
        const radius = mesh.material.isMeshBasicMaterial ? 1.18 : 0.16;
        expect(bounds.max.z).toBeCloseTo(z + 26.45 + radius, 4);
        expect(bounds.min.z).toBeCloseTo(z - 26.45 - radius, 4);
    }
    lights.dispose();
});

test('forest roots and secondary crowns stay fixed across camera cells', () => {
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
    const world = {
        data: {},
        height: () => 1,
        onRunway: () => false,
        obstacle: () => false
    };
    const codes = [WOOD | (WOOD << 1) | (WOOD << 2) | 10];
    const expected = [];
    scatterTrees(world, codes, x / 400, z / 400, null, (u, v, w) =>
        expected.push(new T.Vector3(u, v, w))
    );
    const trees = treeDetail(
        world,
        { [x / 400 + ',' + z / 400]: codes },
        undefined,
        true
    );
    const frustum = new T.Frustum();
    for (const plane of frustum.planes) plane.constant = 1e6;
    for (const dx of [-5, 5, -5]) {
        trees.update(new T.Vector3(x + dx, 10, z), 1000, frustum);
        trees.group.updateMatrixWorld(true);
        const roots = [];
        for (const mesh of trees.group.children) {
            if (!mesh.count) continue;
            for (let i = 0; i < mesh.count; i++) {
                const m = new T.Matrix4();
                mesh.getMatrixAt(i, m);
                roots.push(
                    new T.Vector3().setFromMatrixPosition(
                        m.premultiply(mesh.matrixWorld)
                    )
                );
            }
        }
        expect(expected).toHaveLength(3);
        for (const p of expected)
            expect(roots.some((v) => v.distanceTo(p) < 0.00005)).toBe(true);
    }
    trees.dispose();
});
