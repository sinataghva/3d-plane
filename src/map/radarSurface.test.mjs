import { afterEach, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { groundPages } from '../scenery/groundPages.js';
import { drawRadar } from './geographicMap.js';

vi.mock('../scenery/groundPages.js', () => ({ groundPages: vi.fn() }));
afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
});

function layer(color, size, x, z, step) {
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    return { canvas, rect: { x, y: z, z: size * step, w: size * step } };
}
function fixture() {
    const near = layer('lime', 896, 10000, -30000, 32);
    const parent = layer('blue', 512, -10000, -50000, 128);
    const stream = {
        overview: layer('red', 128, 0, 0, 1).canvas,
        surface: near.canvas,
        index: { mapWidth: 135168 }
    };
    const state = {
        aircraft: 'rafale',
        position: { x: 22000, z: -14000 },
        yawAngle: Math.PI / 2
    };
    const world = {
        data: { city: stream },
        runways: [],
        minX: -200000,
        minZ: -200000,
        maxX: 200000,
        maxZ: 200000,
        width: 400000,
        depth: 400000
    };
    const ctx = createCanvas(170, 170).getContext('2d');
    const update = vi.fn();
    groundPages.mockReturnValue({ near, parent, update });
    const draw = () => drawRadar(ctx, 170, state, world);
    const pixel = (x = 85, y = 40) =>
        [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
    return { near, parent, state, world, stream, draw, pixel, update };
}

it.each([
    ['rafale', 8000],
    ['cessna', 1800]
])(
    'keeps %s radar heading, scale and runway aligned on the resident window',
    (aircraft, range) => {
        const { near, state, world, draw, pixel, update } = fixture();
        vi.stubGlobal('fetch', vi.fn());
        state.aircraft = aircraft;
        const { x, z } = state.position;
        // A landmark a quarter of the radar span due east.
        const ctx = near.canvas.getContext('2d');
        ctx.fillStyle = 'blue';
        ctx.fillRect(
            (x + range / 4 - near.rect.x) / 32 - 3,
            (z - near.rect.y) / 32 - 3,
            6,
            6
        );
        draw();
        expect(pixel(127, 85)).toEqual([0, 0, 255]);
        state.yawAngle = 0;
        draw();
        expect(pixel(85, 42)).toEqual([0, 0, 255]);
        expect(pixel(127, 85)).toEqual([0, 255, 0]);
        world.runways.push({
            width: 45,
            points: [
                [x, z - 1000],
                [x + 2000, z - 1000]
            ]
        });
        state.aircraft = 'rafale';
        draw();
        expect(pixel(63, 55)[1]).toBeLessThan(160);
        expect(update).not.toHaveBeenCalled();
        expect(globalThis.fetch).not.toHaveBeenCalled();
    }
);

it('blends to the parent before an edge enters the rotated radar and ignores stale windows', () => {
    const { near, parent, state, draw, pixel } = fixture();
    state.yawAngle = Math.PI / 4;
    draw();
    expect(pixel()).toEqual([0, 255, 0]);
    near.rect.x = state.position.x - 8000 * Math.SQRT1_2 - 1000;
    draw();
    expect(pixel()[1]).toBeCloseTo(128, -1);
    expect(pixel()[2]).toBeCloseTo(128, -1);
    near.rect.x = state.position.x - 5000;
    draw();
    expect(pixel()).toEqual([0, 0, 255]);
    parent.rect.x = state.position.x + 10000;
    draw();
    expect(pixel()).toEqual([255, 0, 0]);
});

it('retains the local overview and uses the sharper full sheet for a large WebGL chart', () => {
    const { stream, draw, pixel } = fixture();
    groundPages.mockReturnValue(undefined);
    stream.index.mapWidth = 16384;
    draw();
    expect(groundPages).not.toHaveBeenCalled();
    expect(pixel()).toEqual([255, 0, 0]);
    stream.index.mapWidth *= 8;
    draw();
    expect(pixel()).toEqual([0, 255, 0]);
});
