/* global Response, AbortController */
import { test, expect, vi, afterEach } from 'vitest';
import {
    mkdtempSync,
    writeFileSync,
    mkdirSync,
    readFileSync,
    rmSync
} from 'node:fs';
import { Buffer } from 'node:buffer';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openCoast } from '../../scripts/scenery/coast.mjs';
import { publishPack } from '../../scripts/scenery/delivery.mjs';
import { registerDelivery, fetchPage } from './delivery.js';
import { sceneryBudget } from './sceneryBudget.js';
import { BLOCK_BYTES, MEMBER_BYTES } from './bundleFormat.js';

const url = 'https://scenery.example/abc/demo/';
let dir, service;
afterEach(() => {
    service?.dispose();
    vi.unstubAllGlobals();
    if (dir) rmSync(dir, { recursive: true, force: true });
});

function setup() {
    dir = mkdtempSync(join(tmpdir(), 'pack-'));
    const source = join(dir, 'source');
    mkdirSync(join(source, 'elevation'), { recursive: true });
    writeFileSync(join(source, 'elevation', 't.bin'), 'height');
    writeFileSync(join(source, 'surface-0-0-0.webp'), 'west');
    writeFileSync(join(source, 'surface-0-1-0.webp'), 'east');
    // Filenames sort differently from payload order.
    writeFileSync(join(source, 'r16-96.gz'), 'top');
    writeFileSync(join(source, 'r16-112.gz'), 'bottom');
    writeFileSync(join(source, 'r16-113.gz'), Buffer.alloc(BLOCK_BYTES, 25));
    const build = () => publishPack(source, join(dir, 'releases'), 'demo');
    const revision = build();
    const budget = sceneryBudget(true);
    service = registerDelivery(url, budget);
    const get = vi.fn(
        async (path) =>
            new Response(
                readFileSync(join(revision.root, path.slice(url.length)))
            )
    );
    vi.stubGlobal('fetch', get);
    return { get, source, build, revision, budget };
}

test('releases preserve nested elevation and keep immutable previous versions', async () => {
    const { get, source, build, revision, budget } = setup();
    expect(build()).toMatchObject({ reused: true, version: revision.version });
    expect(revision).toMatchObject({ pages: 5, blocks: 2, overflow: 1 });
    expect(
        readFileSync(join(revision.root, 'elevation', 't.bin'), 'utf8')
    ).toBe('height');
    writeFileSync(join(source, 'surface-0-0-0.webp'), 'new');
    expect(build().version).not.toBe(revision.version);
    for (const [name, value] of [
        ['surface-0-0-0.webp', 'west'],
        ['surface-0-1-0.webp', 'east'],
        ['r16-96.gz', 'top'],
        ['r16-112.gz', 'bottom']
    ]) {
        expect(await (await fetchPage(url + name)).text()).toBe(value);
    }
    const overflow = await (await fetchPage(url + 'r16-113.gz')).arrayBuffer();
    expect(overflow.byteLength).toBe(BLOCK_BYTES);
    expect(new Uint8Array(overflow)[0]).toBe(25);
    expect(get).toHaveBeenCalledTimes(3);
    await expect(fetchPage(url + 'r16-97.gz')).rejects.toThrow('Unavailable');
    expect(get).toHaveBeenCalledTimes(3);
    service.dispose();
    expect(budget.stats().streamBytes).toBe(0);
    writeFileSync(join(source, 'r16-113.gz'), Buffer.alloc(MEMBER_BYTES + 1));
    expect(build).toThrow('oversized');
});

test('one abort leaves a shared sibling request alive', async () => {
    const { get } = setup();
    const ctl = new AbortController();
    const first = fetchPage(url + 'surface-0-0-0.webp', ctl.signal);
    const second = fetchPage(url + 'surface-0-1-0.webp');
    ctl.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(await (await second).text()).toBe('east');
    expect(get).toHaveBeenCalledTimes(1);
});

test('terminal abort cancels the shared transport and allows retry', async () => {
    const { get, budget } = setup();
    get.mockImplementationOnce(
        (_, { signal }) =>
            new Promise((resolve, reject) =>
                signal.addEventListener('abort', () => reject(signal.reason))
            )
    );
    const ctl = new AbortController();
    const request = fetchPage(url + 'surface-0-0-0.webp', ctl.signal);
    ctl.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(await (await fetchPage(url + 'surface-0-1-0.webp')).text()).toBe(
        'east'
    );
    expect(get).toHaveBeenCalledTimes(2);
    expect(budget.stats().streamPendingBytes).toBe(0);
});

test('rejects missing, corrupt and oversized blocks without retaining leases', async () => {
    const { get, budget, revision } = setup();
    const damaged = readFileSync(join(revision.root, 'bundles/s0-0-0.bin'));
    damaged[damaged.length - 1] ^= 1;
    for (const body of [
        new Response(null, { status: 404 }),
        new Response(damaged),
        new Response(new Uint8Array(BLOCK_BYTES + 1))
    ]) {
        get.mockResolvedValueOnce(body);
        await expect(fetchPage(url + 'surface-0-0-0.webp')).rejects.toThrow();
        expect(budget.stats().streamBytes).toBe(0);
    }
    expect(get).toHaveBeenCalledTimes(3);
});

test('coast compiler reader resolves islands and holes, rejects bad sectors and reports outside as unknown', () => {
    dir = mkdtempSync(join(tmpdir(), 'coast-'));
    const store = (folder, value) => {
        mkdirSync(join(dir, folder), { recursive: true });
        const data = JSON.stringify(value);
        const key = createHash('sha256').update(data).digest('hex');
        writeFileSync(join(dir, folder, key + '.json'), data);
        return key;
    };
    const square = (n) => [
        [n, n],
        [n, 1000 - n],
        [1000 - n, 1000 - n],
        [1000 - n, n],
        [n, n]
    ];
    const mask = store('masks', [[square(0), square(100)]]);
    const sector = store('sectors', { 0: mask, 1: 'land', 2: 'sea' });
    const grid = {
        columns: 4,
        rows: 1,
        step: 64,
        minX: -10,
        minZ: -20,
        coverage: [0, 0, 1, 1]
    };
    const path = join(dir, 'coast.json');
    writeFileSync(
        path,
        JSON.stringify({ version: 1, grid, sectors: { '0,0': sector } })
    );
    const coast = openCoast(path, grid);
    expect(coast.at(-5, -15)).toBe('land');
    expect(coast.at(40, 40)).toBe('sea');
    expect(coast.at(-11, 0)).toBe('unknown');
    expect(coast.at(4086, 0)).toBe('land');
    expect(coast.at(9000, 0)).toBe('sea');
    expect(() => coast.at(13000, 0)).toThrow('Missing coast');
    expect(() => openCoast(path, { minX: 0 })).toThrow('grid mismatch');
    writeFileSync(join(dir, 'sectors', sector + '.json'), '{}');
    expect(() => openCoast(path).tile(0, 0)).toThrow('Corrupt coast');
});
