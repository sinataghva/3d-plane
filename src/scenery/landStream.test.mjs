import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { bakeLand } from '../../scripts/scenery/rural.mjs';
import {
    CELLS,
    CODE_MASK,
    EDGE,
    GUTTER,
    PAGE,
    SECTOR,
    SLOTS,
    TEXELS,
    WOOD,
    slot
} from './landGrid.js';
import { landStream, treeViews } from './landStream.js';
import { sceneryBudget } from './sceneryBudget.js';
import { scatterTrees } from './forest.js';

const dirs = [];
afterEach(() => {
    vi.restoreAllMocks();
    for (const dir of dirs.splice(0))
        rmSync(dir, { recursive: true, force: true });
});

function bake(features, trees = {}) {
    const root = mkdtempSync(join(tmpdir(), 'open-skies-land-')) + '/';
    dirs.push(root);
    const world = {
        minX: -PAGE,
        maxX: PAGE,
        minZ: 0,
        maxZ: PAGE,
        data: { features },
        height: () => 0,
        obstacle: () => false,
        onRunway: () => false
    };
    const manifest = bakeLand(world, trees, root);
    const read = (name) => gunzipSync(readFileSync(root + name + '.gz'));
    const words = (name) => {
        const buf = read(name);
        return new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    };
    return { read, words, manifest, world };
}
function box(kind, x0, x1, z0 = 0, z1 = PAGE) {
    return {
        kind,
        points: [
            [x0, z0],
            [x1, z0],
            [x1, z1],
            [x0, z1]
        ],
        holes: []
    };
}
it('fills unmapped woodland, preserves signed cells and stitches final shaded texels', () => {
    const f = box('forest', -PAGE, PAGE);
    const { manifest, read, words } = bake([f]);
    expect(manifest).toMatchObject({
        wood: true,
        cover: false,
        startX: -1,
        cols: 2
    });
    const left = read('land-1,0'),
        right = read('land0,0');
    for (let j = GUTTER; j < EDGE - GUTTER; j++) {
        const a = 4 * (j * EDGE + TEXELS),
            b = 4 * j * EDGE;
        expect(
            left
                .subarray(a, a + 8 * GUTTER)
                .equals(right.subarray(b, b + 8 * GUTTER))
        ).toBe(true);
    }
    const cells = treeViews(words('trees-1,0'), -1, 0);
    expect(cells['-1,0'][0] & WOOD).toBeTruthy();
    expect(words('index-1,0')[slot(-1, 0, SECTOR)]).toBe(
        words('trees-1,0').byteLength + 1
    );
    expect(bake([f]).read('trees-1,0').equals(read('trees-1,0'))).toBe(true);
});
it('excludes roads, buildings, water and runways from every crown, including neighbours', () => {
    const areas = [
        'road',
        'building',
        'water',
        'runway',
        'airfield',
        'taxiway'
    ].map((k, i) => box(k, i * 300, i * 300 + 120));
    const road = {
        kind: 'road',
        points: [
            [-PAGE, 220],
            [PAGE, 220]
        ],
        width: 30,
        line: true
    };
    const { world, words } = bake(
        [box('forest', -PAGE, PAGE), ...areas, road],
        { '0,0': [40, 220 * 400 + 160, 160000 + 200, 160000 + 200] }
    );
    const cells = treeViews(words('trees0,0'), 0, 0);
    expect(
        Array.from(cells['0,0'], (v) => v & CODE_MASK).filter(
            (v) => v >= 160000
        )
    ).toEqual([160200]);
    let invalid = 0,
        count = 0;
    for (const [id, cell] of Object.entries(cells)) {
        const [i, j] = id.split(',').map(Number);
        scatterTrees(world, cell, i, j, null, (x, y, z) => {
            count++;
            if (
                Math.abs(z - 220) < 15 ||
                areas.some((a) => x >= a.points[0][0] && x <= a.points[1][0])
            )
                invalid++;
        });
    }
    expect(count).toBeGreaterThan(1000);
    expect(invalid).toBe(0);
});
it('supports ground without trees and mapped points without a canopy raster', () => {
    const field = bake([box('field', -PAGE, PAGE)]);
    expect(field.manifest).toMatchObject({
        wood: false,
        cover: true,
        count: 0
    });
    expect(field.words('index-1,0')[slot(-1, 0, SECTOR)]).toBe(1);
    const point = bake([], { '-1,0': [321] });
    expect(point.manifest).toMatchObject({
        wood: false,
        cover: false,
        count: 1
    });
    expect(treeViews(point.words('trees-1,0'), -1, 0)['-1,0'][0]).toBe(321);
});
const page = new Uint32Array(CELLS ** 2 + 1);
page[0] = 1;
page[CELLS ** 2] = 123;
const read = async (name) => {
    if (name.startsWith('index'))
        return new Uint32Array(SECTOR ** 2).fill(page.byteLength + 1).buffer;
    return name.startsWith('land')
        ? new Uint8Array(4 * EDGE ** 2).buffer
        : page.buffer;
};
const manifest = {
    startX: -500,
    startZ: -500,
    cols: 1000,
    rows: 1000,
    count: 1
};
const origin = { x: 0, z: 0 };
async function pump(cache, p = origin, n = 30) {
    for (let i = 0; i < n; i++) {
        cache.update(p);
        await Promise.resolve();
    }
}
it('bounds requests on a 2400 km grid, evicts pages on jumps and drops detail at altitude', async () => {
    const budget = sceneryBudget(true),
        uploads = new Set(),
        fade = vi.fn();
    const cache = landStream(manifest, true, budget, read, {
        upload: (x, z) => uploads.add(slot(x, z, SLOTS)),
        fade
    });
    await pump(cache);
    expect(uploads.size).toBe(SLOTS ** 2);
    expect(cache.stats().landQueue).toBe(0);
    const first = Object.keys(cache.cells);
    expect(first.length).toBeGreaterThan(8);
    expect(first.length).toBeLessThanOrEqual(36);
    const memory = budget.stats().streamBytes;
    await pump(cache, { x: PAGE * 320, z: -PAGE * 320 });
    expect(first.every((k) => !cache.cells[k])).toBe(true);
    expect(budget.stats().streamBytes).toBe(memory);
    expect(budget.stats().streamPendingBytes).toBe(0);
    cache.update(origin, undefined, 9000);
    expect(cache.stats().landPages).toBe(0);
    expect(budget.stats().streamBytes).toBe(0);
    cache.dispose();
});
it('rejects malformed data, retries in place, cancels stale reads and releases reservations', async () => {
    const budget = sceneryBudget(true);
    const clock = vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    const signals = [];
    let fail = true;
    const cache = landStream(manifest, false, budget, (name, signal) => {
        signals.push(signal);
        if (fail && name.startsWith('trees')) {
            fail = false;
            return Promise.resolve(new Uint32Array(page.length).buffer);
        }
        return read(name);
    });
    cache.update({ x: -PAGE * 90, z: PAGE * 90 });
    const stale = signals.slice();
    await pump(cache);
    expect(stale.every((s) => s.aborted)).toBe(true);
    expect(cache.stats()).toMatchObject({ landErrors: 1, landQueue: 1 });
    clock.mockReturnValue(2500);
    await pump(cache);
    expect(cache.stats().landQueue).toBe(0);
    expect(cache.cells['0,0'][0]).toBe(123);
    cache.update({ x: PAGE * 80, z: 0 });
    cache.dispose();
    await pump(cache);
    expect(budget.stats()).toMatchObject({
        streamBytes: 0,
        streamPendingBytes: 0
    });
    expect(cache.cells).toEqual({});
});

it('timestamps new cells only on arrival and keeps them stable when the camera moves', async () => {
    const clock = vi.spyOn(globalThis.performance, 'now').mockReturnValue(200);
    const cache = landStream(manifest, true, sceneryBudget(), read);
    await pump(cache);
    const source = cache.cells['0,0'];
    expect(cache.arrivalTime(source)).toBe(200);
    clock.mockReturnValue(900);
    await pump(cache, { x: 300, z: -180 });
    expect(cache.cells['0,0']).toBe(source);
    expect(cache.arrivalTime(source)).toBe(200);
    await pump(cache, { x: PAGE * 10, z: 0 });
    await pump(cache);
    expect(cache.cells['0,0']).not.toBe(source);
    expect(cache.arrivalTime(cache.cells['0,0'])).toBe(900);
    cache.dispose();
});
