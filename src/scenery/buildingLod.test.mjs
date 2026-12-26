import { it, expect, afterEach, vi } from 'vitest';
import * as T from 'three';
import { Buffer } from 'node:buffer';
import { packBuilding, unpackBuilding } from './compactBuilding.js';
import {
    partitionBuildings,
    skylinePages
} from '../../scripts/scenery/buildings.mjs';
import { districtStyle } from './districtStyle.js';
import {
    DISTRICT,
    MASK_SIZE,
    HEIGHT_SCALE,
    HORIZONTAL_SCALE,
    districtIndex
} from './spatial.js';
import { footprint, needsFacades, skylineBlocks } from './buildingLod.js';
import { districtStream } from './districtStream.js';
import { addRegionDistanceFade } from './regionDetail.js';
import { sceneryBudget } from './sceneryBudget.js';
import { roofFittings } from './roofFittings.js';
import { cityCollision } from './cityStream.js';
afterEach(() => vi.restoreAllMocks());
const box = (x, z, n = 10) => [
    [x, z],
    [x + n, z],
    [x + n, z + n],
    [x, z + n],
    [x, z]
];
const building = (id, x = 0, z = 0) => ({
    id,
    points: box(x, z),
    kind: 'building',
    name: '',
    line: false,
    holes: [],
    height: 12,
    roof: 'hipped',
    buildingType: 'house',
    palace: false
});

it('round trips provider-qualified keys and roof metadata without simplifying courtyards or losing precision', () => {
    for (const id of ['w00012-1', 'osm:way/9007199254740993#3', 'r14-0']) {
        const f = building(id, -75221.4, 40001.9);
        const raw = packBuilding(f);
        expect(Array.isArray(raw)).toBe(true);
        const restored = unpackBuilding(JSON.parse(JSON.stringify(raw)));
        expect(restored).toEqual(f);
        const { x, z, area } = footprint(restored);
        expect(districtStyle(restored, x, z, area, false, true)).toEqual(
            districtStyle(f, x, z, area, false, true)
        );
    }
    const courtyard = { ...building('a'), holes: [box(2, 2, 4)] };
    for (const f of [
        courtyard,
        building('b', 0.001),
        { ...building('c'), historic: 'castle' }
    ])
        expect(packBuilding(f)).toBe(f);
});
it('keeps airport, landmark, boat and tall silhouettes out of ordinary packs and rejects duplicate ownership', () => {
    const features = [
        'anchor',
        'house',
        'hangar',
        'model',
        'boat',
        'tower',
        'palace'
    ].map((id, i) => building(id, 4000 + 12 * i, 100));
    features[5].height = 80;
    features[6].palace = true;
    const api = {
        airfieldBuilding: (f) => f.id === 'hangar',
        isBoat: (f) => f.id === 'boat'
    };
    const world = { spawn: { x: 0, z: 0 }, data: { features } };
    const pack = {};
    const owners = () =>
        partitionBuildings(api, world, new Set(['model']), () => pack, false);
    expect(owners().map((f) => f.id)).toEqual(['house']);
    expect(
        Object.values(pack)
            .flat()
            .map((r) => unpackBuilding(r).id)
    ).toEqual(['house']);
    features.push(features[0]);
    expect(owners).toThrow('Duplicate building owner');
});
it('chooses by cost and screen size and holds a detailed mesh through small distance changes', () => {
    expect(needsFacades(4, 500, 4500, false)).toBe(true);
    expect(needsFacades(500, 500, 4500, false)).toBe(false);
    expect(needsFacades(500, 1500, 4500, false)).toBe(true);
    expect(needsFacades(500, 500, 2600, true)).toBe(true);
    expect(needsFacades(500, 500, 2600, false)).toBe(false);
});

function pageFor(x, z) {
    const f = building('w1-3', x - 5, z - 5);
    const i = Math.floor(x / 500),
        j = Math.floor(z / 500);
    const packs = new Map([
        [
            'b' + Math.floor(x / 2000) + ',' + Math.floor(z / 2000),
            { [i + ',' + j]: [packBuilding(f)] }
        ]
    ]);
    const [[, bytes]] = [
        ...skylinePages(
            packs,
            { data: {} },
            { buildingBase: () => 8365.375, districtStyle }
        )
    ];
    return new Uint8Array(bytes).buffer;
}

it('decodes local centres and base heights on both sides of the old mask, including points next to cell edges', () => {
    for (const x of [-487000.1, -32500.01, -32000, 32000, 32999.99, 416123.5]) {
        const z = -x,
            buffer = pageFor(x, z),
            [block] = skylineBlocks(buffer);
        const u = block.x + block.codes[0] / HORIZONTAL_SCALE,
            v = block.z + block.codes[1] / HORIZONTAL_SCALE;
        expect(Math.abs(x - u)).toBeLessThan(0.032);
        expect(Math.floor(x / DISTRICT)).toBe(Math.floor(u / DISTRICT));
        expect(Math.floor(z / DISTRICT)).toBe(Math.floor(v / DISTRICT));
        expect(block.y + block.codes[2] / HEIGHT_SCALE).toBe(8365.375);
        expect(block.codes[3] & 255).toBe(12);
        expect(block.tints[0]).toBeGreaterThan(0);
        expect(() => skylineBlocks(buffer.slice(0, -4))).toThrow();
    }
});
it('keeps a distant owner during a delayed handoff and releases the previous window on a large jump', () => {
    const clock = vi.spyOn(globalThis.performance, 'now').mockReturnValue(1000);
    const budget = sceneryBudget(true),
        root = new T.Group(),
        tiles = new Map(),
        skin = new T.MeshLambertMaterial();
    addRegionDistanceFade(skin, true);
    let load;
    const world = {
        data: {
            buildingStream: {
                budget,
                register: (key, handler) => {
                    expect(key).toBe('h');
                    load = handler;
                }
            }
        }
    };
    const full = () => {
        const g = new T.BoxGeometry();
        g.computeBoundingSphere();
        g.setAttribute('buildingBorn', new T.Float32BufferAttribute([0], 1));
        return new T.Mesh(g, skin);
    };
    const district = districtStream(tiles, full, skin, world, root);
    const far = root.getObjectByName('Mapped city in the distance');
    const move = (x, t) => {
        skin.userData.buildingClock.value = t;
        district.update({ x, z: 5, y: 30 }, 'balanced', 6000);
        const { districtOrigin, districtCells } = skin.userData;
        const { x: i, y: j } = districtOrigin.value;
        const index = districtIndex(Math.floor(x / DISTRICT), 0, i, j);
        expect(index).toBe(((MASK_SIZE + 1) * MASK_SIZE) / 2);
        return Array.from(
            districtCells.image.data.slice(2 * index, 2 * index + 2)
        );
    };
    const unload = load(skylineBlocks(pageFor(33005, 5)));
    expect(move(33005, 2)).toEqual([0, 255]);
    clock.mockReturnValue(2000);
    tiles.set('66,0', [building('house', 33000)]);
    district.invalidate();
    expect(move(33005, 2)).toEqual([0, 255]);
    expect(move(33005, 2.4)[0]).toBeGreaterThan(0);
    expect(move(33005, 3)).toEqual([255, 255]);
    expect(district.group.children).toHaveLength(1);
    expect(move(-30995, 3)).toEqual([0, 0]);
    expect(district.group.children).toHaveLength(0);
    unload();
    expect(far.children).toHaveLength(0);
    district.dispose();
    expect(budget.stats().districtPeak).toBeGreaterThan(0);
    expect(budget.stats().districtBytes).toBe(0);
});
it('retains a courtyard opening and the original collision top even without visual packs', () => {
    const height = Buffer.alloc(8);
    height.writeDoubleLE(22.75);
    const rings = [box(0, 0), box(3, 3, 4)];
    const values = [
        ...new Int16Array(height.buffer, height.byteOffset, 4),
        2,
        ...rings.flatMap((r) => [r.length, ...r.flat().map((n) => n * 10)])
    ];
    const hit = cityCollision(
        new Int16Array([0, 0, values.length, 0, ...values]).buffer
    );
    expect(hit(2, 2, 22.74)).toBe(true);
    expect(hit(2, 2, 22.75)).toBe(false);
    expect(hit(5, 5, 0)).toBe(false);
});
it('evicts only the fittings owned by a retired batch, even in a shared cell', () => {
    const fittings = roofFittings();
    const a = new T.BufferGeometry(),
        b = new T.BufferGeometry();
    const count = () => {
        fittings.update({ x: 0, z: 0 }, 'high');
        return fittings.group.children.reduce((sum, m) => sum + m.count, 0);
    };
    fittings.attach(a, [2, 3, 4, 1, 1, 1, 0]);
    fittings.attach(b, [12, 3, 4, 1, 1, 1, 0]);
    expect(count()).toBe(2);
    // Keep even sparse cells on the shared WebGPU instance-attribute path.
    const bytes = fittings.group.children[0].instanceMatrix.array.byteLength;
    expect(bytes).toBeGreaterThan(64 * 1024);
    expect(bytes).toBeLessThan(65 * 1024);
    a.dispose();
    expect(count()).toBe(1);
    b.dispose();
    expect(count()).toBe(0);
});

it('waits for geometry space without rebuilding or starving network pages', () => {
    vi.spyOn(globalThis.performance, 'now').mockReturnValue(1000);
    const budget = sceneryBudget(true);
    const reserved = budget.geometry.reserve(
        budget.stats().districtLimit,
        0,
        true
    );
    reserved.ready();
    const skin = new T.MeshLambertMaterial();
    addRegionDistanceFade(skin, true);
    const full = vi.fn(() => {
        const g = new T.BoxGeometry();
        g.computeBoundingSphere();
        g.setAttribute('buildingBorn', new T.Float32BufferAttribute([0], 1));
        return new T.Mesh(g, skin);
    });
    const stream = districtStream(
        new Map([['0,0', [building('house')]]]),
        full,
        skin,
        { data: { buildingStream: { budget, register: vi.fn() } } },
        new T.Group()
    );
    const update = () => stream.update({ x: 5, z: 5 }, 'balanced');
    for (let i = 0; i < 60; i++) update();
    expect(full).toHaveBeenCalledTimes(1);
    expect(budget.stats().districtDeferrals).toBe(1);
    expect(stream.group.children).toHaveLength(0);
    const page = budget.reserve(1024);
    expect(page).toBeTruthy();
    reserved.release();
    for (let i = 0; i < 12; i++) update();
    expect(stream.group.children).toHaveLength(1);
    expect(full).toHaveBeenCalledTimes(2);
    stream.dispose();
    expect(budget.stats().districtBytes).toBe(0);
    page.release();
});
