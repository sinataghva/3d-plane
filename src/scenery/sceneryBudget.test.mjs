import { afterEach, it, expect, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { sceneryBudget } from './sceneryBudget.js';
import { createCityStream } from './cityStream.js';
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('protects near detail and charges concurrent decode and replacement only until released', () => {
    const budget = sceneryBudget(true, 100);
    const old = budget.reserve(40, 20);
    old.ready(35);
    expect(budget.reserve(41)).toBeNull();
    const next = budget.reserve(40, 25, true);
    expect(budget.stats()).toMatchObject({
        streamBytes: 100,
        streamPendingBytes: 65,
        streamPeak: 100
    });
    expect(budget.reserve(1, 0, true)).toBeNull();
    next.ready();
    old.release();
    old.release();
    expect(budget.stats().streamBytes).toBe(40);
    next.release();
    expect(budget.stats().streamBytes).toBe(0);
});
it('defers detail without blocking startup or collisions and releases failed, aborted and resident pages', async () => {
    let now = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new globalThis.Response(null, { status: 503 }))
        .mockResolvedValueOnce(
            new globalThis.Response(gzipSync('{}'.padEnd(10)))
        )
        .mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetcher);
    const budget = sceneryBudget(true, 100);
    const other = budget.reserve(70);
    const city = createCityStream(
        '/region/',
        new Set(['t0,0', 't5,0']),
        () => true,
        null,
        null,
        {},
        null,
        budget,
        { 't0,0': 10, 't5,0': 10 }
    );
    const drop = vi.fn();
    city.register('t', () => drop);
    const tick = (x = 50) => city.update({ x, z: 10 }, 2000, true);
    tick();
    expect(city.trafficReady()).toBe(true);
    expect(city.collision(0, 0, 0)).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
    other.release();
    now = 400;
    tick();
    await vi.waitFor(() => expect(city.stats().cityFailures).toBe(1));
    expect(budget.stats().streamBytes).toBe(0);
    now = 3000;
    tick();
    await vi.waitFor(() => {
        tick();
        expect(budget.stats().streamBytes).toBe(30);
        expect(city.trafficReady()).toBe(true);
    });
    expect(budget.stats().streamBytes).toBe(30);
    now = 6000;
    tick(10500);
    expect(drop).toHaveBeenCalledOnce();
    expect(budget.stats().streamPendingBytes).toBe(40);
    city.dispose();
    expect(budget.stats().streamBytes).toBe(0);
    expect(fetcher.mock.calls.at(-1)[1].signal.aborted).toBe(true);
});
