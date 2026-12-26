import { expect, it, vi } from 'vitest';
import { writeDirectory } from '../../scripts/scenery/featureDirectory.mjs';
import {
    openDirectory,
    mapColumns,
    groundColumns
} from './featureDirectory.js';
import { createDetailIndex } from '../map/detailMap.js';

const world = { minX: -524288, minZ: -524288, width: 1048576, depth: 1048576 };
function assemble(payload, intercept) {
    const pages = new Map();
    writeDirectory(payload, world, (key, value) =>
        pages.set(key, JSON.parse(value))
    );
    const read = vi.fn(async (key, signal) =>
        intercept ? intercept(key, signal, pages.get(key)) : pages.get(key)
    );
    const directory = openDirectory(
        payload.directory,
        new Set(payload.manifest),
        payload.packBytes,
        read
    );
    return { read, directory, pages };
}
const fixture = (n = 1000) => {
    const payload = { region: { features: [] }, manifest: [], packBytes: {} };
    for (let i = 0; i < n; ++i) {
        const key = 'b' + (i - 500) + ',' + ((i % 11) - 6);
        payload.packBytes[key] = i + 1;
        payload.manifest.push(key);
    }
    for (const key of ['a-1,0', 'h-2,-2', 's0,0', 't1,2']) {
        payload.packBytes[key] = 777;
        payload.manifest.push(key);
    }
    payload.manifest.push('m32-0', 'r32-332');
    return payload;
};
async function resolve(callback) {
    for (let i = 0; i < 200; ++i) {
        const value = callback();
        if (value !== undefined) return value;
        await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    }
    throw Error('Directory did not resolve');
}
it('keeps sector discovery sparse and deterministic across signed boundaries and enlarged extents', async () => {
    for (const n of [1800, 7200]) {
        const source = fixture(n);
        const { directory, read, pages } = assemble(source);
        expect(source.manifest).toHaveLength(0);
        expect(source.directory.flight.length).toBeLessThanOrEqual(32);
        expect(JSON.stringify(source.directory).length).toBeLessThan(6000);
        expect(pages).toEqual(assemble(fixture(n)).pages);
        expect(directory.packSize('h-500,-500')).toBeUndefined();
        expect(read).not.toHaveBeenCalled();
        for (const key of ['a-1,0', 'h-2,-2', 's0,0', 't1,2']) {
            expect(await resolve(() => directory.packSize(key))).toEqual(777);
        }
        for (const i of [0, 499, 500, 501, n - 1]) {
            expect(
                await resolve(() =>
                    directory.packSize('b' + (i - 500) + ',' + ((i % 11) - 6))
                )
            ).toEqual(i + 1);
        }
        expect(directory.packSize('a-2,-2')).toBeUndefined();
        expect(read.mock.calls.length).toBeLessThan(30);
        expect(directory.stats().directoryBytes).toBeLessThan(48 * 1024);
        const west = world.minX;
        expect(
            directory.tile(
                'm32-0',
                [west, west, west + 32768, west + 32768],
                false
            ).present
        ).toBe(true);
        directory.dispose();
        expect(directory.stats().directoryBytes).toBe(0);
    }
});
it('keeps legacy and small manifests inline without asynchronous discovery', () => {
    const record = fixture(15);
    const { directory, read } = assemble(record);
    expect(record.manifest).toContain('s0,0');
    expect(directory.packSize('s0,0')).toBe(777);
    expect(directory.packSize('s0,1')).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
    expect(() => openDirectory({ version: 0 })).toThrow('Unsupported');
});
it('does not publish mismatched pages and aborts in-flight discovery on disposal', async () => {
    const { directory, read } = assemble(fixture(1800), (key, sig, data) => ({
        ...data,
        key: 'wrong'
    }));
    directory.packSize('s0,0');
    await new Promise((r) => globalThis.setTimeout(r, 0));
    expect(directory.packSize('s0,0')).toBeUndefined();
    expect(read).toHaveBeenCalled();
    expect(directory.stats().directoryBytes).toBe(0);
    const pending = assemble(fixture(1800), () => new Promise(() => {}));
    pending.directory.packSize('a-1,0');
    pending.directory.dispose();
    for (const [, signal] of pending.read.mock.calls)
        expect(signal.aborted).toBe(true);
});
it('restores single-owner land in source order at both sides of a boundary and isolates browsing', async () => {
    const payload = fixture(10);
    const features = Array.from({ length: 1900 }, (_, i) => {
        const x = i % 7 === 0 ? i * 400 : 0;
        return {
            id: String(i),
            kind: 'grass',
            width: 5,
            line: false,
            points: [
                [x, 0],
                [x + 10, 1],
                [x + 10, 5],
                [x, 0]
            ],
            holes: []
        };
    });
    payload.region.features = [...features, { kind: 'runway', id: 'active' }];
    const { directory, pages } = assemble(payload);
    expect(payload.region.features.map((r) => r.id)).toEqual(['active']);
    const saved = [...pages.values()]
        .filter((r) => r.key.startsWith('geo-land-'))
        .flatMap((r) => r.items);
    expect(saved).toHaveLength(features.length);
    const expected = features
        .filter((f) => f.points[0][0] === 0)
        .map((f) => f.id);
    for (const box of [
        [-100, -100, 0, 0],
        [0, 0, 100, 100]
    ]) {
        const answer = await resolve(() => {
            const t = directory.tile('m32-1', box, false);
            if (t.ready) return t;
        });
        expect(answer.land.map((f) => f.id)).toEqual(expected);
        expect(answer.present).toBe(false);
        for (const f of answer.land)
            expect(directory.sourceOrder.get(f)).toBe(+f.id);
    }
    expect(directory.stats().groundVectorBytes).toBe(0);
    expect(directory.stats().mapVectorBytes).toBeGreaterThan(0);
    directory.dispose();
    expect(directory.stats().mapVectorBytes).toBe(0);
});
it('bounds detail requests and sparse geometry on country-sized maps while panning', () => {
    const width = mapColumns(world.width) * 512;
    const city = { available: new Set(), canRead: () => true };
    const index = createDetailIndex({ ...world, data: { city } }, width);
    expect(index.span).toBeLessThanOrEqual(1600);
    expect(index.tiles([-1e6, -1e6, 1e6, 1e6], 24).length).toBeLessThanOrEqual(
        49 ** 2
    );
    for (let i = 0; i < 250; ++i) expect(index.ensure(i * 257)).toBe(true);
    expect(Object.keys(index.buckets).length).toBeLessThanOrEqual(6);
    expect(Object.keys(index.streets).length).toBeLessThanOrEqual(48);
    index.releaseLocal();
    expect(Object.keys(index.buckets)).toHaveLength(0);
    expect(Object.keys(index.streets)).toHaveLength(0);
    for (const w of [100, 5100, 10240, 25200, 50880, world.width]) {
        const count = groundColumns(w);
        const span = w / count;
        const max = Math.min(count, Math.ceil(2340 / span) + 1);
        expect(max * max).toBeLessThanOrEqual(16);
    }
});

it('keeps only a ranked overview in the root and pages labels exclusively for the map', async () => {
    const payload = fixture(3);
    payload.region.places = Array.from({ length: 2200 }, (_, i) => ({
        id: i,
        name: 'Place ' + i,
        kind: i === 2000 ? 'city' : 'village',
        point: [i - 1024, 0]
    }));
    const { directory, read } = assemble(payload);
    expect(payload.region.places.find((p) => p.kind === 'city')).toBeDefined();
    expect(payload.region.places.length).toBeLessThanOrEqual(512);
    const box = [0, 0, 500, 500];
    const ground = directory.tile('r32-0', box, true);
    expect(ground.labels).toHaveLength(0);
    expect(read).not.toHaveBeenCalled();
    const local = await resolve(() => {
        const tile = directory.tile('m32-0', box, false);
        if (tile.ready) return tile;
    });
    expect(local.labels.length).toBe(500);
    expect(local.labels.every((p) => p.point[0] >= 0 && p.point[0] < 500)).toBe(
        true
    );
    directory.releaseMap();
    expect(directory.stats().mapVectorBytes).toBe(0);
    directory.dispose();
});

it('preserves shoreline obstacle order while streaming ordinary skyline anchors', async () => {
    const { partitionBuildings } =
        await import('../../scripts/scenery/buildings.mjs');
    const api = { airfieldBuilding: () => false, isBoat: () => false };
    const square = (x) => [
        [x, 0],
        [x + 10, 0],
        [x + 10, 10],
        [x, 10],
        [x, 0]
    ];
    const house = {
        id: 'house',
        kind: 'building',
        height: 12,
        points: square(4000),
        holes: []
    };
    const water = { id: 'shore', kind: 'water', points: square(4005) };
    const anchor = (features, first) => {
        const world = {
            spawn: { x: 0, z: 0 },
            data: { features },
            parisSites: first ? [{}] : []
        };
        const packs = {};
        const remote = partitionBuildings(
            api,
            world,
            new Set(),
            (layer) => (packs[layer] ??= {}),
            false,
            true
        );
        expect(packs.b).toBeUndefined();
        if (remote.length) expect(packs.a).toBeDefined();
        return remote;
    };
    expect(anchor([house, water], false)).toEqual([]);
    expect(anchor([water, house], false)).toEqual([house]);
    expect(anchor([water, house], true)).toEqual([]);
    expect(anchor([house, water], true)).toEqual([house]);
    expect(anchor([house, { ...water, points: square(9000) }], false)).toEqual([
        house
    ]);
});

it('reuses shared road inputs across ground levels and releases them on reset', async () => {
    const columns = groundColumns(world.width);
    const city = {
        available: new Set(
            Array.from({ length: 96 }, (_, i) => 'r' + columns + '-' + i)
        ),
        canRead: () => true,
        read: vi.fn(async () => [
            {
                kind: 'road',
                points: [
                    [world.minX, world.minZ],
                    [world.minX + 10, world.minZ]
                ]
            }
        ])
    };
    const index = createDetailIndex(
        { ...world, data: { city } },
        columns * 512,
        false,
        true
    );
    for (let i = 0; i < 96; i++) {
        expect(index.ensure(i)).toBe(false);
        await Promise.resolve();
        expect(index.ensure(i)).toBe(true);
    }
    for (let i = 64; i < 96; i++) expect(index.ensure(i)).toBe(true);
    expect(city.read).toHaveBeenCalledTimes(96);
    expect(Object.keys(index.buckets)).toHaveLength(64);
    index.releaseLocal();
    expect(Object.keys(index.buckets)).toHaveLength(0);
    expect(Object.keys(index.streets)).toHaveLength(0);
});

it('indexes a country-wide polygon without allocating every map or ground tile', () => {
    const columns = mapColumns(world.width),
        span = world.width / columns;
    const city = { available: new Set(), canRead: () => true };
    const polygon = (id, half) => ({
        id,
        kind: 'water',
        points: [
            [-half, -half],
            [half, -half],
            [half, half],
            [-half, half],
            [-half, -half]
        ],
        holes: [],
        line: false
    });
    for (const ground of [true, false]) {
        const index = createDetailIndex(
            { ...world, data: { city } },
            columns * 512,
            false,
            ground
        );
        const first = polygon('small', span),
            large = polygon('large', world.width),
            last = polygon('last', span / 2);
        for (const f of [first, large, last]) index.add(f);
        expect(Object.keys(index.buckets)).toHaveLength(0);
        const center = columns * (columns / 2) + columns / 2;
        expect(index.ensure(center)).toBe(true);
        expect(index.buckets[center].flat()).toEqual([first, large, last]);
        for (let id = 0; id < 200; id++) {
            expect(index.ensure(id)).toBe(true);
            expect(index.buckets[id].flat()).toEqual([large]);
        }
        expect(Object.keys(index.buckets).length).toBeLessThanOrEqual(
            ground ? 64 : 6
        );
        expect(index.ensure(center)).toBe(true);
        expect(index.buckets[center].flat()).toEqual([first, large, last]);
        index.releaseLocal();
        expect(Object.keys(index.buckets)).toHaveLength(0);
    }
});
