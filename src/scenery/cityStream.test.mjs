import { afterEach, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { cityCollision, createCityStream } from './cityStream.js';
import { sceneryBudget } from './sceneryBudget.js';
import { createDetailIndex } from '../map/detailMap.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('keeps roof height, negative coordinates and courtyards without any streamed geometry', () => {
    const roof = -3.25;
    const words = [
        ...new Int16Array(new Float64Array([roof]).buffer),
        2,
        4,
        0,
        0,
        100,
        0,
        100,
        100,
        0,
        100,
        4,
        20,
        20,
        80,
        20,
        80,
        80,
        20,
        80
    ];
    const hit = cityCollision(
        new Int16Array([-1, 1, words.length, 0, ...words]).buffer
    );
    expect(hit(-249, 251, -3.251)).toBe(true);
    expect(hit(-249, 251, -3.25)).toBe(false);
    expect(hit(-245, 255, -4)).toBe(false);
    expect(hit(-260, 251, -4)).toBe(false);
    expect(hit(250, 251, -4)).toBe(false);
});

it('rejects truncated or invalid collision cells', () => {
    for (const header of [
        [0, 0],
        [1, 1, 12, 0],
        [0, 0, 0, -1]
    ])
        expect(() => cityCollision(new Int16Array(header).buffer)).toThrow(
            'Invalid city collision cell'
        );
});

function stream(keys, overview = null) {
    return createCityStream(
        '/city/',
        new Set(keys),
        () => false,
        null,
        overview,
        {}
    );
}

it('retains the decoded map for repeated use and closes it with the flight', () => {
    const bitmap = { close: vi.fn() };
    const city = stream([], bitmap);
    expect(city.overview).toBe(bitmap);
    expect(bitmap.close).not.toHaveBeenCalled();
    city.dispose();
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    // The fallback HTML image has no close method.
    expect(() => stream([], { width: 2048 }).dispose()).not.toThrow();
});

const response = (value) =>
    new globalThis.Response(gzipSync(JSON.stringify(value)));
it('prioritizes the current position, aborts stale requests and releases loaded packs', async () => {
    let now = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    const calls = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(
            (url, { signal }) =>
                new Promise((resolve) => calls.push({ url, signal, resolve }))
        )
    );
    const city = stream(['b0,0', 'b1,0', 'b0,1', 'b-1,0', 'b0,-1', 'b20,0']);
    const drop = vi.fn(),
        apply = vi.fn(() => drop);
    city.register('b', apply);
    const first = { x: 1000, z: 1000 },
        next = { x: 41000, z: 1000 };
    city.update(first, 2000, false);
    expect(calls).toHaveLength(4);
    expect(calls[0].url).toBe('/city/b0,0.gz');
    calls[0].resolve(response({ id: 1 }));
    await vi.waitFor(() => {
        city.update(first, 2000, false);
        expect(apply).toHaveBeenCalledWith({ id: 1 });
    });
    city.update(next, 2000, false);
    expect(calls[1].signal.aborted).toBe(true);
    calls[1].resolve(response({ id: 2 }));
    now = 3000;
    city.update(next, 2000, false);
    expect(drop).toHaveBeenCalledTimes(1);
    expect(city.stats().cityPacks).toBe(1);
    city.dispose();
    expect(calls.at(-1).signal.aborted).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
});
it('prepares the remote follow view without a camera cut and promotes its in-flight requests on entry', () => {
    vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    const calls = new Map();
    vi.stubGlobal(
        'fetch',
        (url, { signal }) =>
            new Promise((resolve, reject) => {
                calls.set(url, signal);
                signal.addEventListener('abort', () => reject(signal.reason));
            })
    );
    const city = stream(['b0,0', 'b8,0', 's8,0', 'h2,0', 'b11,0']);
    for (const layer of ['b', 's', 'h']) city.register(layer, () => () => {});
    const pilot = { x: 1000, z: 1000 };
    const remote = { x: 17000, z: 1000 };
    city.update(pilot, 2000, false);
    expect([...calls.keys()]).toEqual(['/city/b0,0.gz']);
    city.update(pilot, 2000, false, undefined, pilot, remote);
    expect([...calls.keys()]).toEqual([
        '/city/b0,0.gz',
        '/city/b8,0.gz',
        '/city/s8,0.gz',
        '/city/h2,0.gz'
    ]);
    const initial = [...calls.values()];
    city.update(remote, 2000, false, undefined, pilot);
    expect(initial.every((s) => !s.aborted)).toBe(true);
    city.update(pilot, 2000, false, undefined, pilot);
    expect(initial[0].aborted).toBe(false);
    expect(initial.slice(1).every((s) => s.aborted)).toBe(true);
    expect(city.stats().cityPacks).toBe(1);
    city.dispose();
});

it('keeps the near flight reserve unavailable to speculative follow pages', () => {
    const budget = sceneryBudget(true, 150);
    const city = createCityStream(
        '/city/',
        new Set(['b0,0', 'b8,0']),
        () => false,
        null,
        null,
        {},
        undefined,
        budget,
        { 'b0,0': 20, 'b8,0': 10 }
    );
    city.register('b', () => () => {});
    const fetcher = vi.fn(async () => response({}));
    vi.stubGlobal('fetch', fetcher);
    const pilot = { x: 1000, z: 1000 };
    const remote = { x: 17000, z: 1000 };
    city.update(pilot, 2000, false, undefined, pilot, remote);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe('/city/b0,0.gz');
    expect(budget.stats().streamBytes).toBe(80);
    city.update(remote, 2000, false, undefined, pilot);
    expect(budget.stats().streamBytes).toBe(120);
    city.dispose();
    expect(budget.stats().streamBytes).toBe(0);
});

it('backs off after a failed street request and retries without moving', async () => {
    let now = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new globalThis.Response(null, { status: 503 }))
        .mockResolvedValueOnce(response({ trees: {} }));
    vi.stubGlobal('fetch', fetcher);
    const city = stream(['s0,0']);
    const apply = vi.fn(() => () => {});
    city.register('s', apply);
    const tick = () => city.update({ x: 20, z: 20 }, 3000, false);
    tick();
    await vi.waitFor(() => expect(city.stats().cityFailures).toBe(1));
    tick();
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 2600;
    await vi.waitFor(() => {
        tick();
        expect(apply).toHaveBeenCalledTimes(1);
    });
    expect(city.stats().cityPending).toBe(0);
    city.dispose();
});
it('keeps remote map detail and labels separate from active flight tiles', async () => {
    const city = stream(['m8-0', 'm8-1', 's0,0']);
    const world = {
        minX: 0,
        minZ: 0,
        width: 8000,
        depth: 8000,
        data: { city }
    };
    const map = createDetailIndex(world);
    const road = {
        kind: 'road',
        line: true,
        id: '1',
        name: 'Ring Road',
        class: 'primary',
        points: [
            [500, 120],
            [1200, 120]
        ]
    };
    const fetcher = vi.fn(async () => response([road]));
    vi.stubGlobal('fetch', fetcher);
    await vi.waitFor(() => expect(map.ensure(0)).toBe(true));
    expect(map.buckets[0].flat()).toHaveLength(1);
    expect(map.buckets[1].flat()).toHaveLength(0);
    await vi.waitFor(() => expect(map.ensure(1)).toBe(true));
    expect(map.streets[1]).toHaveLength(1);
    expect(city.stats().cityPacks).toBe(0);
    map.releaseLocal();
    expect(map.buckets[0].flat()).toEqual([]);
    expect(map.streets[1]).toEqual([]);
});

it('cancels obsolete browse transfers, ignores late replies and bounds failed sparse cells', async () => {
    const requests = [];
    const city = {
        available: new Set(['m64-0', 'm64-1']),
        canRead: () => true,
        read: (name, signal) =>
            new Promise((resolve) => requests.push({ name, signal, resolve }))
    };
    const grid = createDetailIndex(
        { minX: 0, minZ: 0, width: 8000, depth: 5100, data: { city } },
        64 * 512
    );
    expect(grid.ensure(0)).toBe(false);
    expect(grid.ensure(1)).toBe(false);
    grid.cancelOutside([1]);
    expect(requests.map((r) => r.signal.aborted)).toEqual([true, false]);
    for (const r of requests) r.resolve([]);
    await Promise.resolve();
    expect(grid.buckets[0]).toBeUndefined();
    expect(grid.ensure(1)).toBe(true);
    grid.releaseLocal();
    for (let i = 0; i < 100; i++) {
        city.available.add('m64-' + i);
        grid.ensure(i);
        requests.at(-1).resolve(null);
        await Promise.resolve();
    }
    expect(Object.keys(grid.buckets)).toHaveLength(64);
    grid.releaseLocal();
    expect(Object.keys(grid.buckets)).toHaveLength(0);
    expect(Object.keys(grid.streets)).toHaveLength(0);
});

it('rejects larger and truncated decoded pages before publishing reserved data', async () => {
    const city = stream(['s0,0']);
    const signal = new globalThis.AbortController().signal;
    vi.stubGlobal('fetch', async () => response({ trees: {} }));
    const size = JSON.stringify({ trees: {} }).length;
    expect(await city.read('s0,0', signal, size - 1)).toBeNull();
    expect(await city.read('s0,0', signal, size + 1)).toBeNull();
    expect(await city.read('s0,0', signal, size)).toEqual({ trees: {} });
    expect(city.stats().cityFailures).toBe(2);
    city.dispose();
});
