import { expect, it, vi } from 'vitest';
import { createPageScheduler } from './pageScheduler.js';

it('protects contact slots and admits queued requests by priority through the last body read', async () => {
    const { schedule, stats } = createPageScheduler();
    const release = [],
        started = [],
        tasks = [];
    function add(priority, name) {
        tasks.push(
            schedule(
                priority,
                undefined,
                () =>
                    new Promise((resolve) => {
                        started.push(name);
                        release.push(resolve);
                    })
            )
        );
    }
    for (let i = 0; i < 3; i++) add('map', 'map' + i);
    expect(stats().mapActive).toBe(2);
    for (let i = 0; i < 7; i++) add('detail', 'road' + i);
    expect(stats().pageActive).toBe(8);
    add('flight', 'skyline');
    for (let i = 0; i < 3; i++) add('safety', 'contact' + i);
    expect(started.slice(-2)).toEqual(['contact0', 'contact1']);
    expect(stats()).toEqual({ pageActive: 10, pageQueued: 4, mapActive: 2 });
    release.shift()();
    await Promise.resolve();
    expect(started.at(-1)).toBe('contact2');
    for (const resolve of release.splice(0)) resolve();
    await Promise.resolve();
    expect(started.slice(-3)).toEqual(['skyline', 'road6', 'map2']);
    for (const resolve of release) resolve();
    await Promise.all(tasks);
    expect(stats()).toEqual({ pageActive: 0, pageQueued: 0, mapActive: 0 });
});

it('bounds backlog, removes obsolete work and releases a slot after failure', async () => {
    const { schedule, stats } = createPageScheduler();
    const start = vi.fn(),
        jobs = [],
        controllers = [];
    let finish;
    const pending = new Promise((resolve) => {
        finish = resolve;
    });
    for (let i = 0; i < 10; i++)
        jobs.push(schedule('safety', undefined, () => pending));
    for (let i = 0; i < 48; i++) {
        const c = new globalThis.AbortController();
        controllers.push(c);
        jobs.push(schedule('map', c.signal, start).catch((e) => e.name));
    }
    await expect(schedule('map', undefined, start)).rejects.toThrow(
        'queue full'
    );
    const urgent = schedule('safety', undefined, async () => {
        throw Error('missing');
    });
    expect(stats().pageQueued).toBe(48);
    for (const c of controllers) c.abort();
    expect(stats().pageQueued).toBe(1);
    finish();
    await expect(urgent).rejects.toThrow('missing');
    const results = await Promise.all(jobs);
    expect(results.filter((x) => x === 'AbortError')).toHaveLength(47);
    expect(start).not.toHaveBeenCalled();
    expect(stats().pageActive).toBe(0);
});
