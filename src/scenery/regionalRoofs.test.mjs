import { expect, test } from 'vitest';
import { Color, Group, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import {
    appendRidge,
    planRidge,
    regionalBuildingStyle
} from './regionalRoofs.js';
import { addParisBuildingDetail } from './parisMaterials.js';
import { updateRegionDetail } from './regionDetail.js';
import { fieldColor, frenchRoadColor } from '../map/cartography.js';

const ring = [
    [0, 0],
    [16, 0],
    [16, 8],
    [0, 8]
];
const house = {
    id: 'w123-0',
    height: 8,
    holes: [],
    points: [...ring, ring[0]]
};

test('source roof tags override estimates and keep courtyards, utility buildings and the palace out of ridge generation', () => {
    const style = (data, luxeuil = false) =>
        regionalBuildingStyle({ ...house, ...data }, 3400, 700, 128, luxeuil);
    for (const roof of ['gabled', 'hipped'])
        expect(style({ roof, height: 14 }).pitch).toBe(roof);
    for (const data of [
        { roof: 'flat' },
        { roofShape: 'flat' },
        { roof: 'skillion' },
        { holes: [ring] },
        { buildingType: 'hangar' },
        { aeroway: 'tower' },
        { palace: true }
    ])
        expect(style(data)).toMatchObject({ pitch: '', mansard: false });
    expect(style({ height: 14 }).mansard).toBe(true);
    expect(style({ height: 14 }, true).mansard).toBe(false);
    expect(style({ roof: 'mansard' }).mansard).toBe(true);
    expect(style({ roof: 'flat', height: 14 }).mansard).toBe(false);
    expect(style({})).toEqual(style({}));
});

test('both ridge types cover the full footprint without raising the mapped top in either winding', () => {
    const wall = new Color(),
        roof = new Color();
    for (const points of [
        ring,
        [...ring].reverse(),
        [...ring.slice(1), ring[0]]
    ]) {
        for (const type of ['hipped', 'gabled']) {
            const plan = planRidge(points, type, 8);
            const faces = [];
            appendRidge(plan, 8 - plan.rise, roof, wall, (a, b, c, color) =>
                faces.push({ a, b, c, color })
            );
            expect(faces).toHaveLength(6);
            expect(faces.filter((f) => f.color === wall)).toHaveLength(
                type === 'gabled' ? 2 : 0
            );
            let area = 0;
            for (const { a, b, c } of faces) {
                area +=
                    Math.abs(
                        (b[0] - a[0]) * (c[2] - a[2]) -
                            (c[0] - a[0]) * (b[2] - a[2])
                    ) / 2;
                expect(Math.max(a[1], b[1], c[1])).toBeCloseTo(8);
                for (const [x, y, z] of [a, b, c]) {
                    expect(
                        x >= 0 && x <= 16 && z >= 0 && z <= 8 && y >= 3.2
                    ).toBe(true);
                }
            }
            expect(area).toBeCloseTo(128);
        }
    }
});

test('irregular and narrow roofs fall back to the original triangulation', () => {
    for (const points of [
        ring.slice(0, 3),
        [...ring, [0, 3]],
        [
            [0, 0],
            [16, 0],
            [3, 3],
            [0, 8]
        ],
        [
            [0, 0],
            [16, 0],
            [16, 2],
            [0, 2]
        ]
    ])
        expect(planRidge(points, 'gabled', 8)).toBeNull();
});

test('Saint-Cyr facade detail follows the quality setting even without distance culling', () => {
    const material = new MeshLambertMaterial();
    addParisBuildingDetail(material);
    const group = new Group(),
        batch = new Mesh(undefined, material);
    batch.name = 'Buildings · spatial batch';
    group.add(batch);
    for (const [quality, range] of [
        ['low', [0, 0]],
        ['balanced', [400, 800]],
        ['high', [600, 1200]]
    ]) {
        updateRegionDetail(group, new Vector3(11000, 0, 0), quality);
        expect(material.userData.closeBuildingRange.value).toEqual(range);
        expect(batch.visible).toBe(true);
    }
});

test('the 3D terrain palette is stable across tile boundaries and distinguishes road widths', () => {
    const ids = Array.from({ length: 20 }, (_, i) => 'w' + i + '-0');
    expect(new Set(ids.map(fieldColor)).size).toBeGreaterThan(3);
    expect(ids.map(fieldColor)).toEqual(ids.map(fieldColor));
    expect(frenchRoadColor({ width: 8 })).not.toBe(
        frenchRoadColor({ width: 3 })
    );
});
