import { expect, it, vi } from 'vitest';
import { createOcean } from './ocean.js';
import { sceneryBudget } from '../scenery/sceneryBudget.js';
import { SHORE_BYTES, SHORE_SIDE } from '../scenery/shoreMask.js';

function setup() {
    const pages = new Map();
    const grid = {
        shore: true,
        step: 64,
        columns: 103,
        minX: -206848,
        minZ: -190464,
        datum: 11.647
    };
    const stream = {
        grid,
        page(x, z) {
            return pages.get(x + ',' + z);
        }
    };
    const budget = sceneryBudget(true);
    const time = { value: 0 };
    const ocean = createOcean(stream, budget, time);
    const move = (x, z, cover = 0, rain = 0) =>
        ocean.update(
            {
                x: grid.minX + (x + 0.5) * 4096,
                z: grid.minZ + (z + 0.5) * 4096
            },
            { rain, cover, night: 0 },
            'standard'
        );
    function pin(x, z, mask) {
        pages.set(x + ',' + z, { revision: 2, mask });
    }
    const at = (x, z, a = 0, b = 0) =>
        ocean.mask.image.data[
            ((z % 3) * SHORE_SIDE + b) * SHORE_SIDE * 3 +
                (x % 3) * SHORE_SIDE +
                a
        ];
    return { stream, time, budget, ocean, move, pin, at };
}

it('decodes mixed coast pages in contact order and wraps slots independently of chart size', () => {
    const { move, pin, at, ocean } = setup();
    const coast = new Uint8Array(SHORE_BYTES);
    coast[0] = 0b10000001;
    coast[64] = 2;
    coast[coast.length - 1] = 128;
    pin(4, 5, coast);
    pin(5, 5, new Uint8Array([0]));
    pin(6, 5, new Uint8Array([1]));
    move(5, 5);
    expect([
        at(4, 5),
        at(4, 5, 1),
        at(4, 5, 7),
        at(4, 5, 1, 1),
        at(4, 5, 511, 511)
    ]).toEqual([255, 0, 255, 255, 255]);
    expect(at(5, 5)).toBe(0);
    expect(at(6, 5)).toBe(255);
    const version = ocean.mask.version;
    move(5, 5);
    expect(ocean.mask.version).toBe(version);
    move(6, 5);
    expect(at(7, 5)).toBe(128);
    pin(7, 5, new Uint8Array([1]));
    move(6, 5);
    expect(at(7, 5)).toBe(255);
    move(5, 5);
    expect(at(4, 5, 1)).toBe(0);
    expect(ocean.mask.image.data.byteLength).toBe(9 * 512 * 512);
    ocean.dispose();
});

it('keeps buffers fixed across jumps, respects the shared clock, and releases both textures', () => {
    const { move, pin, ocean, budget, time } = setup();
    const mask = vi.spyOn(ocean.mask, 'dispose'),
        swell = vi.spyOn(ocean.swell, 'dispose');
    const before = budget.stats().streamBytes;
    expect(before).toBe(256 * 256 * 4 + 9 * 512 * 512);
    pin(1, 1, new Uint8Array([1]));
    move(1, 1);
    time.value = 7;
    move(100, 91, 1, 1);
    expect(ocean.weather.x).toBe(1);
    expect(ocean.time.value).toBe(7);
    expect(budget.stats().streamBytes).toBe(before);
    ocean.dispose();
    expect(budget.stats().streamBytes).toBe(0);
    expect(mask).toHaveBeenCalledOnce();
    expect(swell).toHaveBeenCalledOnce();
});

it('leaves inland charts and memory-constrained scenery on their existing paths', () => {
    const stream = { grid: { shore: false } };
    const budget = sceneryBudget(true, 1024);
    expect(createOcean(stream, budget, { value: 0 })).toBeUndefined();
    expect(budget.stats().streamDeferrals).toBe(0);
    stream.grid.shore = true;
    expect(createOcean(stream, budget, { value: 0 })).toBeUndefined();
    expect(budget.stats().streamBytes).toBe(0);
});
