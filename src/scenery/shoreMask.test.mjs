import { it, expect, vi, afterEach } from 'vitest';
import { seaAt, SHORE_BYTES, splitShore, withShore } from './shoreMask.js';
import { encodeTerrain, decodeTerrain, STRIDE } from './terrainFormat.js';
import { createTerrainStream } from './terrainStream.js';
import { sceneryBudget } from './sceneryBudget.js';

const grid = {
    version: 1,
    revision: 7,
    columns: 24,
    rows: 24,
    minX: -40960,
    minZ: -40960,
    origin: [25, 56],
    datum: 12,
    step: 64,
    shore: true
};
const position = { x: 120, z: 240 };
afterEach(() => vi.unstubAllGlobals());
it('keeps the height checksum and rejects damaged or truncated coastline data', () => {
    for (const mask of [
        Uint8Array.of(0),
        Uint8Array.of(1),
        new Uint8Array(SHORE_BYTES)
    ]) {
        const values = new Float32Array(STRIDE ** 2);
        values[14] = 1.25;
        const bytes = withShore(encodeTerrain(1, 1, 1, 1, values), mask);
        const out = splitShore(bytes);
        expect(decodeTerrain(out.heights, 1, 1, 1, 1)[14]).toBe(1.25);
        expect(out.mask.length).toBe(mask.length);
        expect(() => splitShore(bytes.slice(0, -1))).toThrow();
        bytes[bytes.length - 5] ^= 1;
        expect(() => splitShore(bytes)).toThrow();
    }
});
it('maps north and south edges and single ocean and land cells', () => {
    const mask = new Uint8Array(SHORE_BYTES);
    mask[0] = 1;
    mask[SHORE_BYTES - 1] = 128;
    expect(seaAt(mask, 0, 0)).toBe(true);
    expect(seaAt(mask, 1, 1)).toBe(true);
    expect(seaAt(mask, 1, 0)).toBe(false);
    expect(seaAt(mask, 0.5, 0.5)).toBe(false);
    expect(seaAt(Uint8Array.of(1), 0.3, 0.5)).toBe(true);
    expect(seaAt(Uint8Array.of(0), 0.3, 0.5)).toBe(false);
});
it('keeps the shoreline with its terrain lease and frees both on departure', async () => {
    const budget = sceneryBudget(true),
        stream = createTerrainStream('', grid, budget);
    vi.stubGlobal('fetch', async (url) => {
        const [level, x, z] = url
            .split('/')
            .pop()
            .split('.')[0]
            .split('-')
            .map(Number);
        const bytes = encodeTerrain(
            grid.revision,
            level,
            x,
            z,
            new Float32Array(STRIDE ** 2)
        );
        const mask =
            x === 10 && z === 10
                ? new Uint8Array(SHORE_BYTES).fill(255)
                : Uint8Array.of(0);
        return new globalThis.Response(
            level === 1 ? withShore(bytes, mask) : bytes
        );
    });
    await stream.prepare([position], position, true);
    expect(stream.sea(120, 240)).toBe(true);
    expect(stream.sea(-120, 240)).toBe(false);
    const end = { x: 40000, z: 30000 };
    await stream.prepare([end], end, true);
    expect(stream.sea(120, 240)).toBeUndefined();
    stream.dispose();
    expect(budget.stats().terrainBytes).toBe(0);
});
