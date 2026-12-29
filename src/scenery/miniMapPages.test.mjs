import { afterEach, expect, it, vi } from 'vitest';
import { createMiniMapPages } from './miniMapPages.js';
import { sceneryBudget } from './sceneryBudget.js';

const world = { minX: -200000, minZ: -200000, width: 421888, depth: 380928 };
const bytes = 516 * 516 * 4;
const center = world.minX + world.width / 2;
const flush = () => new Promise((resolve) => globalThis.setTimeout(resolve, 0));
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function fixture(limit = 16 * 1024 ** 2) {
    const budget = sceneryBudget(false, limit);
    const pages = createMiniMapPages('gulf/', 32, budget);
    const close = vi.fn();
    const fetch = vi.fn(async () => ({
        ok: true,
        blob: async () => new globalThis.Blob(['tile'])
    }));
    const decode = vi.fn(async () => ({ width: 516, height: 516, close }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', decode);
    const ctx = { drawImage: vi.fn(), globalAlpha: 1 };
    const draw = (x = center, z = center, radius = 4000) =>
        pages.draw(ctx, world, x, z, radius);
    return { budget, pages, fetch, decode, close, ctx, draw };
}

it('keeps four level 3 tiles at a rotated corner and releases them on flight away and return', async () => {
    const { budget, pages, fetch, close, ctx, draw } = fixture();
    draw();
    expect(ctx.drawImage).not.toHaveBeenCalled();
    await flush();
    draw();
    expect(ctx.drawImage).toHaveBeenCalledTimes(4);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(
        [495, 496, 527, 528].map((n) => 'gulf/radar-' + n + '.webp')
    );
    expect(budget.stats().streamBytes).toBe(4 * bytes);
    expect(budget.stats().streamPendingBytes).toBe(0);
    draw(center - 40000, center - 40000);
    await flush();
    expect(close).toHaveBeenCalledTimes(4);
    draw();
    await flush();
    expect(budget.stats().streamBytes).toBe(4 * bytes);
    pages.dispose();
    expect(close).toHaveBeenCalledTimes(12);
    expect(budget.stats().streamBytes).toBe(0);
});

it('keeps the terrain visible through an incomplete set and retries failed pages', async () => {
    const { pages, fetch, budget, ctx, draw } = fixture();
    const now = vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    fetch.mockRejectedValueOnce(Error('offline'));
    draw();
    await flush();
    draw();
    expect(budget.stats().streamBytes).toBe(3 * bytes);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(4);
    now.mockReturnValue(2100);
    draw();
    await flush();
    draw();
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(ctx.drawImage).toHaveBeenCalledTimes(4);
    pages.dispose();
    expect(budget.stats().streamBytes).toBe(0);
});

it('drops late decodes after disposal, including their pending leases', async () => {
    const { pages, budget, decode, draw, close } = fixture();
    const { promise, resolve } = Promise.withResolvers();
    decode.mockReturnValue(promise);
    draw();
    await flush();
    expect(decode).toHaveBeenCalledTimes(2);
    pages.dispose();
    resolve({ width: 516, height: 516, close });
    await flush();
    expect(close).toHaveBeenCalledTimes(2);
    expect(budget.stats().streamBytes).toBe(0);
});

it('defers minimap work without consuming protected flight memory', async () => {
    const { pages, budget, draw, fetch } = fixture(bytes);
    draw();
    await flush();
    expect(fetch).not.toHaveBeenCalled();
    expect(budget.stats().streamBytes).toBe(0);
    pages.dispose();
});

it('keeps the complete 24 km chart and sheds surplus tiles when slowing down', async () => {
    const { pages, ctx, budget, draw, fetch, close } = fixture();
    const x = center + world.width / 64; // centre of a tile
    draw(x, x, 12000);
    await flush();
    draw(x, x, 12000);
    expect(fetch).toHaveBeenCalledTimes(9);
    expect(ctx.drawImage).toHaveBeenCalledTimes(9);
    expect(budget.stats().streamBytes).toBe(9 * bytes);
    draw(x, x, 2000);
    expect(fetch).toHaveBeenCalledTimes(9);
    expect(close).toHaveBeenCalledTimes(8);
    expect(budget.stats().streamBytes).toBe(bytes);
    pages.dispose();
});

it('skips the four corners outside the circular lead and fades back after a partial load', async () => {
    const { pages, ctx, draw, fetch } = fixture();
    const now = vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    const x = center + world.width / 64;
    const alpha = [];
    ctx.drawImage.mockImplementation(() => alpha.push(ctx.globalAlpha));
    draw(x, x, 8000);
    await flush();
    draw(x, x, 8000);
    now.mockReturnValue(200);
    draw(x, x, 8000);
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(alpha.at(-1)).toBe(1);
    const diagonal = (Math.SQRT2 * world.width) / 64;
    draw(x, x, diagonal - 400);
    expect(alpha.at(-1)).toBeCloseTo(0.5);
    await flush();
    now.mockReturnValue(218);
    draw(x, x, diagonal - 400);
    expect(alpha.at(-1)).toBeCloseTo(0.6);
    pages.dispose();
});
