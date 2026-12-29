import { test, expect, vi, afterEach } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { CanvasTexture } from 'three';
import {
    createGeographicCanvas,
    createReliefCanvas
} from '../map/cartography.js';
import {
    bakeGroundPages,
    vectorPageSource
} from '../../scripts/scenery/groundPages.mjs';
import { groundGrid } from './groundGrid.js';
import {
    loadGroundPages,
    bindGroundPages,
    groundPages,
    decodeDeparture
} from './groundPages.js';
import { groundFocal, groundTargets } from './metricGround.js';
import { sceneryBudget } from './sceneryBudget.js';

afterEach(() => vi.unstubAllGlobals());
const centered = (side) => ({
    minX: -side / 2,
    minZ: -side / 2,
    width: side,
    depth: side,
    maxX: side / 2,
    maxZ: side / 2,
    spawn: { x: 0, z: 0 }
});

test('local detail is independent of bounds and responds to height, camera and atmospheric extinction', () => {
    const targets = (
        side,
        altitude = 20,
        focal = 600,
        density = 0.00015,
        direction = 1
    ) =>
        groundTargets(
            centered(side),
            { x: -169, y: altitude, z: -430 },
            { x: direction, y: 0, z: 0 },
            altitude,
            focal,
            density,
            new Map()
        );
    const small = targets(32768),
        large = targets(1048576);
    expect(large).toEqual(small);
    expect(small.some((t) => t.level === 1)).toBe(false);
    expect(large.some((t) => t.level === 3 && t.x === -1 && t.z === -2)).toBe(
        true
    );
    expect(targets(32768, 1200).every((t) => t.level !== 3)).toBe(true);
    expect(targets(32768, 12000)).toHaveLength(0);
    expect(targets(32768, 200, 30).length).toBeLessThan(small.length);
    expect(targets(32768, 200, 600, 0.008).length).toBeLessThan(small.length);
    expect(targets(32768, 20, 600, 0.00015, -1)[0].x).toBeLessThan(small[0].x);
});

test('high passes retain local 9 m and 5 m detail without extending fog or fine layers', () => {
    const below = (altitude, focal, density = 0.00015) =>
        groundTargets(
            centered(1048576),
            { x: 100, y: altitude, z: 100 },
            { x: 0, y: -1, z: 0 },
            altitude,
            focal,
            density,
            new Map()
        );
    for (const focal of [256, 600]) {
        const tiles = below(4758, focal);
        expect(tiles.some((t) => t.x === 1 && t.z === 0)).toBe(true);
        expect(new Set(tiles.map((t) => t.level))).toEqual(new Set([0, 1]));
        // A 64-slot touch atlas keeps four spares. Both resolutions directly
        // below the pilot must survive even when the horizon fills the rest.
        for (const level of [0, 1]) {
            const local = tiles.filter((t) => t.level === level);
            expect(local.length).toBeLessThanOrEqual(49);
            expect(
                tiles
                    .slice(0, 60)
                    .some((t) => t.level === level && t.x === 0 && t.z === 0)
            ).toBe(true);
        }
        expect(below(4758, focal, 0.00045)).toHaveLength(0);
        expect(below(12000, focal)).toHaveLength(0);
    }
});

test('mobile graphics tiers trim distant terrain while keeping the near 1 m page', () => {
    const counts = ['standard', 'high', 'ultra'].map((tier) => {
        expect(groundFocal(524, false, tier)).toBe(524);
        expect(groundFocal(200, true, tier)).toBe(200);
        const tiles = groundTargets(
            centered(1048576),
            { x: -169, y: 300, z: -430 },
            { x: 1, y: 0, z: 0 },
            300,
            groundFocal(524, true, tier),
            0.00015,
            new Map()
        );
        expect(
            tiles.some((t) => t.level === 3 && t.x === -1 && t.z === -2)
        ).toBe(true);
        return tiles.length;
    });
    expect(counts[0]).toBeLessThan(counts[1]);
    expect(counts[1]).toBeLessThan(counts[2]);
});

test('both coarse layers have constant bounds for 65, 262 and 1049 km maps', () => {
    for (const size of [65536, 262144, 1048576]) {
        const world = centered(size);
        const g = groundGrid(world, 0),
            parent = groundGrid(world, 1);
        expect(g.whole).toBe(false);
        expect(g.count ** 2 + parent.count ** 2).toBe(65);
        for (const [grid, step] of [
            [g, 32],
            [parent, 128]
        ]) {
            expect(grid.dx).toBe(step);
            expect(grid.dz).toBe(step);
            const start = grid.target(world.spawn);
            expect(grid.target({ x: world.minX, z: world.minZ })).toEqual({
                x: 0,
                z: 0
            });
            expect(grid.target({ x: world.maxX, z: world.maxZ })).toEqual({
                x: grid.cols - grid.count,
                z: grid.rows - grid.count
            });
            expect(grid.target(world.spawn)).toEqual(start);
        }
    }
    expect(groundGrid(centered(896 * 32), 0).whole).toBe(true);
    expect(groundGrid(centered(897 * 32), 0).whole).toBe(false);
});

test.each([4096, 65536])(
    'compiled %i m coverage is ready in one request and releases its leases',
    async (size) => {
        const dir = mkdtempSync(tmpdir() + '/ground-') + '/';
        try {
            const sheet = createCanvas(256, 256);
            const ctx = sheet.getContext('2d');
            for (let i = 0; i < 256; i++) {
                ctx.fillStyle = 'rgb(' + i + ',' + i + ',' + i + ')';
                ctx.fillRect(i, 0, 1, 256);
            }
            bakeGroundPages(dir, centered(size), sheet);
            const payload = readFileSync(dir + 'ground-meta.gz');
            const binary = gunzipSync(payload);
            expect(() => decodeDeparture(binary.slice(0, -1))).toThrow();
            const requests = [];
            let failNext = false;
            let now = 0;
            vi.stubGlobal('performance', { now: () => now });
            vi.stubGlobal('document', {
                createElement: () => createCanvas(1, 1)
            });
            vi.stubGlobal('fetch', async (url) => {
                requests.push(url);
                if (failNext) {
                    failNext = false;
                    throw Error('Delayed coverage');
                }
                return new globalThis.Response(readFileSync(url));
            });
            vi.stubGlobal('createImageBitmap', async (blob, ...crop) => {
                const image = await loadImage(await blob.arrayBuffer());
                const [x, z, width, height] = crop.length
                    ? crop
                    : [0, 0, image.width, image.height];
                const result = createCanvas(width, height);
                result.getContext('2d').drawImage(image, -x, -z);
                result.close = () => {};
                return result;
            });
            const budget = sceneryBudget(true);
            const canvas = await loadGroundPages(dir, budget);
            const texture = new CanvasTexture(canvas);
            bindGroundPages(texture);
            const pages = groundPages(texture);
            expect(requests).toEqual([dir + 'ground-meta.gz']);
            expect(!!pages.parent).toBe(size > 30000);
            expect(budget.stats().streamPendingBytes).toBe(0);
            if (pages.parent) {
                const sample = () =>
                    canvas.getContext('2d').getImageData(448, 448, 1, 1)
                        .data[0];
                const before = sample(),
                    origin = pages.near.rect.x;
                pages.update({ x: 4200, z: 0 });
                expect(pages.near.rect.x).toBe(origin);
                await vi.waitFor(() =>
                    expect(pages.stats().groundPageActive).toBe(0)
                );
                expect(pages.near.rect.x).toBe(origin + 4096);
                expect(sample()).toBeGreaterThan(before + 10);
                const count = requests.length;
                pages.update({ x: 0, z: 0 });
                await vi.waitFor(() =>
                    expect(pages.stats().groundPageActive).toBe(0)
                );
                expect(sample()).toBe(before);
                expect(requests.length).toBe(count);
                expect(pages.stats().groundPagesCached).toBe(7);
                pages.update({ x: 8400, z: 0 });
                pages.update({ x: 0, z: 0 });
                await vi.waitFor(() =>
                    expect(pages.stats().groundPageActive).toBe(0)
                );
                expect(sample()).toBe(before);
                expect(pages.stats().groundPageCancels).toBeGreaterThan(0);
                failNext = true;
                const distant = { x: -18000, z: 0 };
                pages.update(distant);
                await vi.waitFor(() =>
                    expect(pages.stats().groundPageActive).toBe(0)
                );
                expect(pages.stats().groundPageFailures).toBe(1);
                expect(pages.stats().groundPageLate).toBe(1);
                expect(pages.stats().groundPageMisses).toBe(0);
                expect(sample()).toBe(before);
                now = 1000;
                pages.update(distant);
                await vi.waitFor(() =>
                    expect(pages.stats().groundPageActive).toBe(0)
                );
                expect(pages.near.rect.x).toBeLessThan(distant.x);
                expect(sample()).toBeLessThan(before - 20);
            } else {
                expect(pages.stats().groundPageCacheBytes).toBe(0);
            }
            pages.dispose();
            expect(budget.stats().streamBytes).toBe(0);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    },
    30000
);

test('country-size vector pages paint local features in source order without a world canvas', async () => {
    const world = {
        ...centered(1048576),
        dem: { size: 2, values: [0, 0, 0, 0] },
        data: { features: [] }
    };
    for (let i = 0; i < 240; i++) {
        const x = i < 2 ? 0 : i * 2000 + 30000;
        world.data.features.push({
            id: 'patch-' + i,
            kind: 'forest',
            points: [
                [x - 400, 0],
                [x + 400, 0],
                [x + 400, 2000],
                [x - 400, 2000]
            ],
            holes: [],
            line: false
        });
    }
    let largest = 0;
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
    const api = {
        createReliefCanvas,
        createGeographicCanvas(...args) {
            expect(args[0].data.features.map((f) => f.id)).toEqual([
                'patch-0',
                'patch-1'
            ]);
            const canvas = createGeographicCanvas(...args);
            largest = Math.max(largest, canvas.width, canvas.height);
            return canvas;
        }
    };
    const render = vectorPageSource(world, api),
        g = groundGrid(world, 0);
    const left = await loadImage(
        render(g, g.width / 2 - 128, g.height / 2, 128, 128)
    );
    const right = await loadImage(
        render(g, g.width / 2, g.height / 2, 128, 128)
    );
    expect(largest).toBe(136);
    const ctx = createCanvas(272, 136).getContext('2d');
    ctx.drawImage(left, 0, 0);
    ctx.drawImage(right, 136, 0);
    const pixel = (x) => ctx.getImageData(x, 30, 1, 1).data[0];
    expect(pixel(131)).toBeLessThan(pixel(40) - 20);
    expect(Math.abs(pixel(131) - pixel(140))).toBeLessThan(8);
});

test('verified sea skips both levels, preserves an island and keeps an unknown tile', async () => {
    const dir = mkdtempSync(tmpdir() + '/sea-') + '/';
    try {
        const sheet = createCanvas(256, 256);
        const paint = sheet.getContext('2d');
        paint.fillStyle = '#efeebf';
        paint.fillRect(0, 0, 256, 256);
        const world = centered(32768);
        const coast = {
            grid: { ...world, columns: 8, rows: 8, step: 64 },
            tile(x, z) {
                if (x === 4 && z === 4)
                    return {
                        kind: 'coast',
                        land: [
                            [
                                [
                                    [1200, 1200],
                                    [2800, 1200],
                                    [2800, 2800],
                                    [1200, 2800],
                                    [1200, 1200]
                                ]
                            ]
                        ]
                    };
                if (x === 7 && z === 7) return { kind: 'unknown' };
                return { kind: 'sea' };
            }
        };
        expect(bakeGroundPages(dir, world, sheet, null, null, coast)).toEqual({
            seaPages: 65
        });
        const data = gunzipSync(readFileSync(dir + 'ground-meta.gz'));
        const { blobs, sea } = decodeDeparture(data);
        expect(sea.byteLength).toBe(8);
        expect([...blobs.keys()]).toEqual([
            'surface-1-1-1',
            'surface-0-4-4',
            'surface-0-7-7'
        ]);
        data[data.indexOf(10) + 1] ^= 1;
        expect(() => decodeDeparture(data)).toThrow('Invalid sea coverage');
        vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
        const fetch = vi.fn(
            async (path) => new globalThis.Response(readFileSync(path))
        );
        vi.stubGlobal('fetch', fetch);
        vi.stubGlobal('createImageBitmap', async (blob, x, z, w, h) => {
            const image = await loadImage(await blob.arrayBuffer());
            const canvas = createCanvas(w, h);
            canvas.getContext('2d').drawImage(image, -x, -z);
            canvas.close = () => {};
            return canvas;
        });
        const budget = sceneryBudget(true);
        const canvas = await loadGroundPages(dir, budget);
        const texture = new CanvasTexture(canvas);
        bindGroundPages(texture);
        const pages = groundPages(texture);
        const red = (sheet, x, z) =>
            sheet.getContext('2d').getImageData(x, z, 1, 1).data[0];
        expect(red(canvas, 10, 10)).toBe(75);
        expect(red(canvas, 394, 394)).toBeLessThan(90);
        expect(red(canvas, 448, 448)).toBeGreaterThan(220);
        expect(red(canvas, 830, 830)).toBeGreaterThan(220);
        expect(red(pages.parent.canvas, 144, 144)).toBeGreaterThan(220);
        pages.update({ x: -14000, z: -14000 });
        await vi.waitFor(() => expect(pages.stats().groundPageActive).toBe(0));
        expect(fetch).toHaveBeenCalledTimes(1);
        // 47 sea tiles at spawn, 3 sea parents and 13 new tiles after moving.
        expect(pages.stats().groundSeaPages).toBe(47 + 3 + 13);
        pages.dispose();
        expect(budget.stats().streamBytes).toBe(0);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
