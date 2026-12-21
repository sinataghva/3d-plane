import { afterEach, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { cityCollision, createCityStream } from './cityStream.js';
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

function stream(keys) {
    return createCityStream(
        '/city/',
        new Set(keys),
        () => false,
        null,
        null,
        {}
    );
}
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
