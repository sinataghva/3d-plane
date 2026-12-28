import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
    bakeTerrain,
    openRaster,
    terrainReader
} from '../../scripts/scenery/terrainPack.mjs';
import { createTerrainStream } from './terrainStream.js';
import {
    encodeTerrain,
    decodeTerrain,
    terrainBounds,
    STRIDE,
    POST_BYTES
} from './terrainFormat.js';
import { sceneryBudget } from './sceneryBudget.js';
import { SHORE_BYTES, withShore } from './shoreMask.js';

const grid = {
    version: 1,
    step: 64,
    columns: 265,
    rows: 18,
    origin: [25, 55],
    minX: -32768,
    minZ: -32768,
    datum: 200,
    revision: 7
};
const start = { x: 100, z: 250 },
    end = { x: 1000100, z: 250 };
const post = (i, j) => Math.fround(2 * i + 3 * j + 0.25);
const scratch = [];
afterEach(() => {
    vi.unstubAllGlobals();
    for (const root of scratch.splice(0))
        rmSync(root, { recursive: true, force: true });
});

function packet(url) {
    const [level, x, z] = url
        .split('/')
        .pop()
        .slice(0, -4)
        .split('-')
        .map(Number);
    const values = new Float32Array(STRIDE ** 2);
    for (let i = 0; i < STRIDE; i++)
        for (let j = 0; j < STRIDE; j++)
            values[i + STRIDE * j] = post(
                (x * 64 + i - 1) * level,
                (z * 64 + j - 1) * level
            );
    return encodeTerrain(grid.revision, level, x, z, values);
}
it('mixes raw parents with gzip elevations and shoreline masks in the same window', async () => {
    const budget = sceneryBudget(true);
    const s = createTerrainStream('region/', { ...grid, shore: true }, budget);
    vi.stubGlobal('fetch', async (url) => {
        const heights = packet(url);
        const body = url.includes('/1-')
            ? gzipSync(withShore(heights, Uint8Array.of(1)))
            : heights;
        return new globalThis.Response(body);
    });
    await s.prepare([start], start, true);
    expect(s.stats().terrainFailures).toBe(0);
    expect(s.page(8, 8).values[0]).toBe(post(511, 511));
    expect(s.sea(start.x, start.z)).toBe(true);
    expect(budget.stats().terrainPendingBytes).toBe(0);
    s.dispose();
    expect(budget.stats()).toMatchObject({ terrainBytes: 0, streamBytes: 0 });
});
it.each(['truncated', 'oversized'])(
    'rejects %s gzip pages and releases scratch space',
    async (kind) => {
        const budget = sceneryBudget(true);
        const s = createTerrainStream('region/', grid, budget);
        vi.stubGlobal('fetch', async (url) => {
            const heights = packet(url);
            if (!url.endsWith('1-8-8.bin'))
                return new globalThis.Response(heights);
            const bad =
                kind === 'truncated'
                    ? gzipSync(heights).subarray(0, -4)
                    : gzipSync(new Uint8Array(heights.length + 1));
            return new globalThis.Response(bad);
        });
        s.view(start.x, start.z);
        expect(s.update([start])).toBe(false);
        await vi.waitFor(() =>
            expect(s.stats()).toMatchObject({
                terrainPending: 0,
                terrainFailures: 1,
                terrainRetries: 1
            })
        );
        expect(s.page(8, 8)).toBeUndefined();
        expect(budget.stats().terrainPendingBytes).toBe(0);
        s.dispose();
        expect(budget.stats().terrainBytes).toBe(0);
    }
);
it('pins the pilot while browsing, then releases remote heights, retries and leases every time the view returns', async () => {
    const budget = sceneryBudget(true),
        s = createTerrainStream('region/', grid, budget);
    vi.stubGlobal('fetch', async (url) => new globalThis.Response(packet(url)));
    await s.prepare([start], start, true);
    const initial = s.stats(),
        h = s.height(start.x, start.z);
    expect(initial.terrainPages).toBe(85);
    for (let i = 0; i < 3; i++) {
        await s.prepare([start], end, true);
        expect(s.page(8, 8)).toBeDefined();
        expect(s.height(start.x, start.z)).toBe(h);
        expect(s.page(252, 8)).toBeDefined();
        await s.prepare([end], end, true);
        expect(s.page(8, 8)).toBeUndefined();
        expect(s.parent(8, 8)).toBeUndefined();
        expect(s.update([start])).toBe(false);
        await s.prepare([start], start, true);
        expect(s.page(252, 8)).toBeUndefined();
        expect(s.parent(252, 8)).toBeUndefined();
        expect(s.stats()).toMatchObject({
            terrainPages: initial.terrainPages,
            terrainPending: 0,
            terrainRetries: 0,
            terrainFailures: 0
        });
        expect(budget.stats().terrainBytes).toBe(
            initial.terrainPages * POST_BYTES
        );
    }
    expect(s.stats().terrainEvictions).toBeGreaterThan(400);
    expect(s.update([{ x: 1e8, z: 0 }])).toBe(false);
    s.dispose();
    expect(budget.stats().terrainBytes).toBe(0);
});
it('never accepts a wrong location, version, bad checksum or truncated height page', () => {
    const bytes = packet('1-0-0.bin');
    expect(() => decodeTerrain(bytes, 8, 1, 0, 0)).toThrow();
    expect(() => decodeTerrain(bytes, 7, 1, 1, 0)).toThrow();
    expect(() => decodeTerrain(bytes.subarray(0, 40), 7, 1, 0, 0)).toThrow();
    bytes[100] ^= 1;
    expect(() => decodeTerrain(bytes, 7, 1, 0, 0)).toThrow();
    expect(() => terrainBounds({ ...grid, step: 0 })).toThrow();
});
it('retries missing terrain and never grants collision clearance using only the parent', async () => {
    const pool = sceneryBudget(true),
        s = createTerrainStream('', grid, pool);
    let fail = true;
    vi.stubGlobal(
        'fetch',
        async (url) =>
            new globalThis.Response(
                fail && url.endsWith('1-8-8.bin')
                    ? new Uint8Array(0)
                    : packet(url)
            )
    );
    s.view(start.x, start.z);
    expect(s.update([start])).toBe(false);
    await vi.waitFor(() => expect(s.stats().terrainRetries).toBe(1));
    expect(s.covered(8, 8)).toBe(true);
    expect(s.update([start])).toBe(false);
    fail = false;
    await s.prepare([start], start, true);
    expect(s.stats().terrainFailures).toBe(1);
    expect(s.update([start])).toBe(true);
    s.dispose();
    expect(pool.stats().terrainBytes).toBe(0);
});
it.each([false, true])(
    'releases pending downloads on close and rejects callbacks that arrive late (shore=%s)',
    async (shore) => {
        const pool = sceneryBudget(true),
            s = createTerrainStream('', { ...grid, shore }, pool);
        const pending = [];
        vi.stubGlobal(
            'fetch',
            (url, { signal }) =>
                new Promise((resolve) => pending.push({ url, signal, resolve }))
        );
        s.update([start]);
        expect(pool.stats().terrainPendingBytes).toBeGreaterThan(0);
        if (shore) expect(pool.stats().streamPendingBytes).toBeGreaterThan(0);
        s.dispose();
        for (const { url, signal, resolve } of pending) {
            expect(signal.aborted).toBe(true);
            resolve(new globalThis.Response(packet(url)));
        }
        await vi.waitFor(() => expect(pool.stats().terrainBytes).toBe(0));
        expect(pool.stats().streamBytes).toBe(0);
        expect(s.stats().terrainPages).toBe(0);
    }
);
it('covers two mixed-coast windows on mobile and releases the remote masks on return', async () => {
    const budget = sceneryBudget(true);
    const s = createTerrainStream('region/', { ...grid, shore: true }, budget);
    const requests = [];
    const mixed = new Uint8Array(SHORE_BYTES).fill(85);
    vi.stubGlobal('fetch', async (url) => {
        const heights = packet(url);
        const fine = url.includes('/1-');
        requests.push(fine ? 'fine' : 'parent');
        const mask = url.endsWith('/1-8-8.bin') ? Uint8Array.of(0) : mixed;
        return new globalThis.Response(
            fine ? withShore(heights, mask) : heights
        );
    });
    await s.prepare([start], start, true);
    const home = budget.stats();
    expect(home.streamBytes).toBe(80 * SHORE_BYTES + 1);
    expect(home.terrainBytes).toBe(85 * POST_BYTES);
    requests.length = 0;
    s.view(end.x, end.z, start);
    await vi.waitFor(() => {
        expect(s.update([start])).toBe(true);
        expect(s.stats().terrainPages).toBe(s.stats().terrainWanted);
    });
    expect(requests.lastIndexOf('parent')).toBeLessThan(
        requests.indexOf('fine')
    );
    for (const center of [8, 252])
        for (let x = center - 4; x <= center + 4; x++)
            for (let z = 4; z <= 12; z++) {
                expect(s.parent(x, z)).toBeDefined();
                expect(s.page(x, z)?.mask).toBeDefined();
            }
    expect(budget.stats().streamBytes).toBe(161 * SHORE_BYTES + 1);
    expect(budget.stats().terrainBytes).toBe(
        s.stats().terrainPages * POST_BYTES
    );
    expect(budget.stats().terrainPeakBytes).toBeLessThan(5 * 1024 ** 2);
    await s.prepare([start], start, true);
    expect(s.page(252, 8)).toBeUndefined();
    expect(budget.stats()).toMatchObject({
        terrainBytes: home.terrainBytes,
        streamBytes: home.streamBytes,
        streamPendingBytes: 0,
        streamDeferrals: 0
    });
    s.dispose();
    expect(budget.stats()).toMatchObject({ streamBytes: 0, terrainBytes: 0 });
});
it('compiles a continuous graded runway and matching normal halos over a cell edge, including an incremental edit', () => {
    const root = mkdtempSync(join(tmpdir(), 'terrain-'));
    scratch.push(root);
    const mini = { ...grid, columns: 5, rows: 2, minX: 0, minZ: 0 };
    const raster = join(root, 'height.bin');
    const rows = new Float32Array(321 * 129);
    for (let i = 0; i < rows.length; i++)
        rows[i] = post(i % 321, Math.floor(i / 321));
    writeFileSync(raster, rows);
    const source = openRaster(raster, mini);
    const runways = [
        {
            points: [
                [3300, 4096],
                [4800, 4096]
            ],
            width: 30,
            elevation: 200
        }
    ];
    try {
        const { pages } = bakeTerrain(root, mini, source.sample, { runways });
        expect(pages).toBe(11);
        const h = terrainReader(root, mini);
        expect(h.height(4096, 4096)).toBe(0);
        expect(h.height(4800, 4096)).toBe(0);
        const read = (x, z) =>
            decodeTerrain(
                readFileSync(
                    join(root, 'elevation', '1-' + x + '-' + z + '.bin')
                ),
                7,
                1,
                x,
                z
            );
        const left = read(0, 0),
            right = read(1, 0);
        for (let j = 0; j < STRIDE; j++)
            for (let i = 0; i < 3; i++)
                expect(left[STRIDE * j + 64 + i]).toBe(right[STRIDE * j + i]);
        expect(
            bakeTerrain(root, mini, source.sample, { runways, dirty: [[0, 0]] })
                .pages
        ).toBe(5);
        expect(() =>
            bakeTerrain(root, mini, () => 0, { coast: { at: () => 'unknown' } })
        ).toThrow(/coverage/);
    } finally {
        source.close();
    }
});

it('reads the same departure pages on 49 km, 410 × 381 km and 1085 km charts', async () => {
    const samples = [];
    for (const [columns, rows] of [
        [12, 12],
        [100, 93],
        [265, 265]
    ]) {
        const budget = sceneryBudget(true);
        const stream = createTerrainStream(
            'region/',
            { ...grid, minX: -24576, minZ: -24576, columns, rows },
            budget
        );
        const requests = [];
        vi.stubGlobal('fetch', async (url) => {
            requests.push(url);
            return new globalThis.Response(packet(url));
        });
        await stream.prepare([start], start, true);
        samples.push({
            requests: requests.sort(),
            bytes: budget.stats().terrainBytes,
            height: stream.height(start.x, start.z)
        });
        stream.dispose();
        expect(budget.stats().terrainBytes).toBe(0);
    }
    expect(samples[0].requests).toHaveLength(85);
    expect(samples[1]).toEqual(samples[0]);
    expect(samples[2]).toEqual(samples[0]);
});

it('unions the moving pilot and follow windows without refetching terrain on release', async () => {
    const budget = sceneryBudget(true),
        s = createTerrainStream('region/', grid, budget);
    const requests = [];
    vi.stubGlobal('fetch', async (url) => {
        requests.push(url);
        return new globalThis.Response(packet(url));
    });
    const pilot = { ...start, id: 'pilot' };
    const contact = { x: 3 * 4096 + 50, z: 250, id: 'missile' };
    await s.prepare([pilot], pilot, true);
    const original = Array.from({ length: 81 }, (_, i) =>
        s.page(4 + (i % 9), 4 + Math.floor(i / 9))
    );
    const home = budget.stats().terrainBytes;
    async function follow(p, actors) {
        s.view(p.x, p.z, pilot);
        await vi.waitFor(() => {
            expect(s.update(actors)).toBe(true);
            expect(s.stats().terrainPending).toBe(0);
            expect(s.stats().terrainWanted).toBe(s.stats().terrainPages);
        });
    }
    await follow(contact, [pilot, contact]);
    for (const [i, page] of original.entries())
        expect(s.page(4 + (i % 9), 4 + Math.floor(i / 9))).toBe(page);
    expect(s.stats().terrainEvictions).toBe(0);
    // Release before impact. The missile still has its own forecast.
    const loaded = requests.length;
    s.view(pilot.x, pilot.z);
    expect(s.update([pilot, contact])).toBe(true);
    expect(s.stats().terrainPending).toBe(0);
    expect(requests.length).toBe(loaded);
    // A long camera separation and a moving pilot exercise both limits.
    await follow(end, [pilot]);
    expect(s.page(4, 8)).toBeDefined();
    pilot.x += 4096;
    await follow(end, [pilot]);
    expect(s.page(4, 8)).toBeUndefined();
    expect(s.page(13, 8)).toBeDefined();
    expect(s.stats().terrainPages).toBeLessThanOrEqual(180);
    const afterImpact = requests.length;
    await s.prepare([pilot], pilot, true);
    expect(requests.length).toBe(afterImpact);
    expect(s.stats().terrainPages).toBe(85);
    expect(budget.stats().terrainBytes).toBe(home);
    s.dispose();
    expect(budget.stats().terrainBytes).toBe(0);
});
