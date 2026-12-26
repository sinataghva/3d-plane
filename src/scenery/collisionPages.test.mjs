import { Buffer } from 'node:buffer';
import { crc32, gzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { cityCollision } from './cityStream.js';
import { contactDemand, openCollisionPages } from './collisionPages.js';
import { checkDirectory, decodeContact, readContact } from './contactFormat.js';
import { sceneryBudget } from './sceneryBudget.js';

function block(page, height = 23.5) {
    const top = new Int16Array(new Float64Array([height]).buffer);
    const outer = [4, 0, 0, 200, 0, 200, 200, 0, 200];
    const hole = [4, 100, 100, 150, 100, 150, 150, 100, 150];
    const records = [...top, 2, ...outer, ...hole];
    return Buffer.from(
        Int16Array.from([page * 8, 0, records.length, 0, ...records]).buffer
    );
}
const start = { x: 5, z: 5 };
const base = { format: 1, span: 2000, spawn: start, streetPacks: false };
function fixture() {
    const files = new Map();
    function put(key, raw, split = raw.length) {
        const zipped = gzipSync(raw);
        files.set('contact-' + key + '.gz', zipped);
        return [raw.length, zipped.length, crc32(raw), split];
    }
    const read = vi.fn(async (url) => new globalThis.Response(files.get(url)));
    vi.stubGlobal('fetch', read);
    return { files, read, put };
}
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('matches a whole signed collision index at seams, roof clearances and holes', async () => {
    const { put, read } = fixture();
    const pages = {},
        records = [];
    for (const i of [-1, 0, 1]) {
        const cell = block(i);
        pages[i + ',0'] = put(i + ',0', cell);
        records.push(cell);
    }
    const legacy = cityCollision(
        Uint8Array.from(Buffer.concat(records)).buffer
    );
    const budget = sceneryBudget(true);
    const flight = await openCollisionPages(
        '',
        { ...base, pages },
        cityCollision,
        budget
    );
    expect(flight.update([start])).toBe(true);
    expect(flight.stats().contactHolds).toBe(0);
    expect(read).toHaveBeenCalledTimes(3);
    for (const origin of [-2000, 0, 2000])
        for (const dx of [-0.01, 0, 0.01, 8, 12, 16, 19.99, 20])
            for (const z of [-0.1, 0, 7, 12, 19, 20])
                for (const y of [23.49, 23.5, 23.51]) {
                    const x = origin + dx;
                    expect(flight.collision(x, z, y)).toBe(legacy(x, z, y));
                }
    expect(flight.collision(-1988, 12, 0)).toBe(false);
    expect(flight.collision(-1999, 12, 0)).toBe(true);
    expect(budget.stats().contactBytes).toBeGreaterThan(0);
    flight.dispose();
    expect(budget.stats().contactBytes).toBe(0);
});

it('pins a distant actor, retries damaged input and does not publish an unknown cell as empty', async () => {
    const { put, files } = fixture();
    const pages = {
        '0,0': put('0,0', block(0)),
        '10,0': put('10,0', block(10))
    };
    const actors = [start, { x: 20005, z: 5 }];
    const flight = await openCollisionPages(
        '',
        { ...base, pages },
        cityCollision
    );
    let now = 1000;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now);
    const key = 'contact-10,0.gz',
        saved = files.get(key);
    files.set(key, gzipSync(block(10, 12)));
    expect(flight.has(4000, 0)).toBe(true);
    expect(flight.has(20005, 5)).toBe(false);
    expect(flight.collision(20005, 5, 0)).toBeUndefined();
    expect(flight.update(actors)).toBe(false);
    await vi.waitFor(() => expect(flight.stats().contactFailures).toBe(1));
    expect(flight.update(actors)).toBe(false);
    expect(flight.collision(20005, 5, 0)).toBeUndefined();
    expect(flight.collision(5, 5, 0)).toBe(true);
    files.set(key, saved);
    now += 501;
    expect(flight.update(actors)).toBe(false);
    await vi.waitFor(() => expect(flight.has(20005, 5)).toBe(true));
    expect(flight.update(actors)).toBe(true);
    expect(flight.stats().contactHolds).toBe(1);
    expect(flight.collision(20005, 5, 0)).toBe(true);
    flight.update([start]);
    now += 2500;
    flight.update([start]);
    expect(flight.has(20005, 5)).toBe(false);
    flight.dispose();
});

it('discards obsolete responses after a reversal without revoking a valid page', async () => {
    const { put, read, files } = fixture();
    const pages = {
        '0,0': put('0,0', block(0)),
        '10,0': put('10,0', block(10))
    };
    const budget = sceneryBudget();
    const flight = await openCollisionPages(
        '',
        { ...base, pages },
        cityCollision,
        budget
    );
    const prior = budget.stats().contactBytes;
    let release;
    read.mockImplementationOnce(
        () =>
            new Promise((r) => {
                release = r;
            })
    );
    expect(flight.update([{ x: 20005, z: 5 }])).toBe(false);
    expect(flight.update([start])).toBe(true);
    release(new globalThis.Response(files.get('contact-10,0.gz')));
    await vi.waitFor(() => expect(flight.stats().contactLoading).toBe(0));
    expect(flight.stats().contactCancelled).toBe(1);
    expect(flight.has(20005, 5)).toBe(false);
    expect(budget.stats().contactBytes).toBe(prior);
    flight.dispose();
});

it('resolves sector metadata before declaring an empty cell and separates street contacts from the primary layer', async () => {
    const { put } = fixture();
    const empty = {};
    const primary = block(0),
        street = block(0, 40);
    const pages = {
        '0,0': put('0,0', Buffer.concat([primary, street]), primary.length)
    };
    const sectors = {
        '0,0': put('sector-0,0', Buffer.from(JSON.stringify(pages)), 0),
        '-1,0': put('sector--1,0', Buffer.from(JSON.stringify(empty)), 0)
    };
    const flight = await openCollisionPages(
        '',
        { ...base, sectors, streetPacks: true },
        cityCollision
    );
    expect(flight.hasSupplemental).toBe(true);
    expect(flight.collision(5, 5, 30)).toBe(false);
    expect(flight.supplemental(5, 5, 30)).toBe(true);
    expect(flight.has(-150, 0)).toBe(true);
    expect(flight.stats().contactRequests).toBe(3);
    flight.dispose();
});

it('rejects spatial aliasing, malformed rings, corrupt sizes, checksums and wrong versions', async () => {
    const { put } = fixture(),
        raw = block(-1);
    const descriptor = put('-1,0', raw);
    const signal = new globalThis.AbortController().signal;
    const buffer = await readContact('contact--1,0.gz', descriptor, signal);
    expect(() =>
        decodeContact(buffer, buffer.byteLength, '0,0', cityCollision)
    ).toThrow();
    const bad = buffer.slice(0);
    new Int16Array(bad)[9] = -3;
    expect(() =>
        decodeContact(bad, bad.byteLength, '-1,0', cityCollision)
    ).toThrow();
    const [bytes, zip, crc] = descriptor;
    for (const sizes of [
        [bytes - 2, zip, crc],
        [bytes + 2, zip, crc],
        [bytes, zip, crc + 1]
    ]) {
        await expect(
            readContact('contact--1,0.gz', sizes, signal)
        ).rejects.toThrow();
    }
    expect(() => checkDirectory({ '0,0': descriptor }, '-1,0')).toThrow();
    expect(() => checkDirectory({ '-1,0': [-9, zip, crc, 0] })).toThrow();
    await expect(
        openCollisionPages('', { ...base, format: 9, pages: {} }, cityCollision)
    ).rejects.toThrow();
});

it('prefetches a measured turn alongside straight travel and ignores teleport displacement', () => {
    const history = new Map();
    const p = { x: 100, z: 100, vx: 300, vz: 0 };
    contactDemand([p], history, 0, 1200);
    const turn = contactDemand([{ ...p, x: 250, vz: 45 }], history, 500, 1200);
    expect(turn.predicted.has('2,0')).toBe(true);
    expect(turn.predicted.has('1,1')).toBe(true);
    const jump = contactDemand([{ x: -40000, z: 30000 }], history, 520, 1200);
    expect(jump.predicted.size).toBe(0);
    expect(jump.required.has('-21,14')).toBe(true);
});

it('resolves signed contact branches on demand, retries CRC errors and releases obsolete paths', async () => {
    const { writeContactDirectory } =
        await import('../../scripts/scenery/collisionPages.mjs');
    const { put, files, read } = fixture();
    const pages = {};
    // 289 distinct 192 km parents force two branch levels before the
    // 12 km sector, without having to manufacture all intervening geography.
    for (let x = -8; x <= 8; x++)
        for (let z = -8; z <= 8; z++) {
            const px = x * 96,
                pz = z * 96;
            const key = px + ',' + pz,
                cell = block(px);
            cell.writeInt16LE(pz * 8, 2);
            pages[key] = put(key, cell);
        }
    const index = {
        ...base,
        ...writeContactDirectory(pages, (key, raw) => put(key, raw, 0))
    };
    expect(index.levels).toBe(2);
    expect(Object.keys(index.branches)).toHaveLength(4);
    const budget = sceneryBudget(true);
    const flight = await openCollisionPages('', index, cityCollision, budget);
    const remote = { x: -384000 + 5, z: 5 };
    // Standalone empty sectors are verified after resolving their parent.
    expect(flight.has(12005, 5)).toBe(true);
    expect(flight.collision(remote.x, remote.z, 0)).toBeUndefined();
    const name = 'contact-branch-1--2,0.gz';
    expect(read.mock.calls.map(([url]) => url)).not.toContain(name);
    let time = 1000;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => time);
    const good = files.get(name);
    files.set(name, gzipSync('{}'));
    expect(flight.update([remote])).toBe(false);
    await vi.waitFor(() => expect(flight.stats().contactFailures).toBe(1));
    expect(flight.has(remote.x, remote.z)).toBe(false);
    expect(flight.collision(remote.x, remote.z, 0)).toBeUndefined();
    files.set(name, good);
    time += 501;
    await flight.prepare([remote]);
    expect(flight.update([remote])).toBe(true);
    expect(flight.collision(remote.x, remote.z, 0)).toBe(true);
    time += 2500;
    flight.update([remote]);
    expect(flight.has(start.x, start.z)).toBe(false);
    expect(flight.stats().contactRequests).toBeLessThan(30);
    await flight.prepare([start]);
    expect(flight.collision(start.x, start.z, 0)).toBe(true);
    flight.dispose();
    expect(flight.collision(start.x, start.z, 0)).toBeUndefined();
    expect(budget.stats().contactBytes).toBe(0);
    await expect(
        openCollisionPages('', { ...index, levels: -1 }, cityCollision)
    ).rejects.toThrow('Unsupported');
});

it('reclaims a stalled contact request and reopens the gate only after a successful retry', async () => {
    const { put, read } = fixture();
    const pages = { '10,0': put('10,0', block(10)) };
    const budget = sceneryBudget(true);
    const flight = await openCollisionPages(
        '',
        { ...base, pages },
        cityCollision,
        budget
    );
    const remote = [{ x: 20005, z: 5 }];
    read.mockImplementationOnce(
        (url, { signal }) =>
            new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), {
                    once: true
                });
            })
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
        expect(flight.update(remote)).toBe(false);
        await vi.advanceTimersByTimeAsync(12001);
        expect(flight.stats().contactFailures).toBe(1);
        expect(budget.stats().contactBytes).toBe(0);
        expect(flight.update(remote)).toBe(false);
        await vi.advanceTimersByTimeAsync(501);
        expect(flight.update(remote)).toBe(false);
    } finally {
        vi.useRealTimers();
    }
    await vi.waitFor(() => expect(flight.update(remote)).toBe(true));
    flight.dispose();
    expect(budget.stats().contactBytes).toBe(0);
});
