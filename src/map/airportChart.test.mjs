import { createCanvas } from '@napi-rs/canvas';
import { afterEach, expect, it, vi } from 'vitest';
import {
    createDetailIndex,
    createDetailMap,
    detailRegion,
    paintFeature
} from './detailMap.js';

const area = (kind, x, z, w, h) => ({
    kind,
    line: false,
    holes: [],
    points: [
        [x, z],
        [x + w, z],
        [x + w, z + h],
        [x, z + h],
        [x, z]
    ]
});
const runway = {
    kind: 'runway',
    surface: 'asphalt',
    width: 46,
    line: true,
    holes: [],
    points: [
        [200, 300],
        [1300, 300]
    ]
};
const apron = { ...area('taxiway', 400, 700, 600, 400), aeroway: 'apron' };
const site = area('airfield', 100, 100, 1300, 1200);
const world = {
    minX: 0,
    minZ: 0,
    width: 422400,
    depth: 380800,
    data: {
        landscape: 'arid',
        features: [runway, apron, site],
        mapLevels: [8, 16, 32]
    }
};
// A streamed page contains buffered shapes without material metadata.
const page = [
    area('runway', 200, 277, 1100, 46),
    area('taxiway', 300, 600, 800, 600),
    area('building', 500, 800, 200, 200)
];
const pixel = (ctx, x, z) => [...ctx.getImageData(x, z, 1, 1).data].slice(0, 3);
afterEach(() => vi.unstubAllGlobals());

it('keeps the runway stripe, apron and building above late airport footprints at 132×', async () => {
    const city = {
        index: {
            mapWidth: 135168,
            tile: () => ({ ready: true, present: true, labels: [] }),
            releaseMap() {}
        },
        canRead: () => true,
        read: vi.fn(async () => page)
    };
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
    let time = 0;
    vi.stubGlobal('performance', { now: () => time });
    const detail = createDetailMap(
        { ...world, data: { ...world.data, city } },
        'rich'
    );
    const ctx = createCanvas(480, 480).getContext('2d');
    for (let i = 0; i < 5; i++) {
        time += 16;
        detail.draw(ctx, 480, 480, { left: 0, top: 0, scale: 0.32 }, 132);
        await Promise.resolve();
        if (!detail.metrics.pending) break;
    }
    expect(detail.metrics).toMatchObject({
        pending: 0,
        style: 'rich',
        resolution: 135168
    });
    expect(city.read).toHaveBeenCalledOnce();
    expect(pixel(ctx, 100, 93)).toEqual([71, 91, 103]); // runway
    expect(pixel(ctx, 66, 96)[0]).toBeGreaterThan(pixel(ctx, 72, 96)[0]); // stripe
    expect(pixel(ctx, 110, 210)).toEqual([120, 135, 139]); // taxiway
    expect(pixel(ctx, 150, 240)).toEqual([151, 157, 156]); // apron
    expect(pixel(ctx, 190, 290)).toEqual([229, 217, 199]); // building
    detail.release();
});

it('uses the same layer order in the 16,384 px offline navigation bake', () => {
    const index = createDetailIndex(world, 16384);
    for (const f of [...world.data.features, ...page]) index.add(f);
    const ctx = createCanvas(80, 80).getContext('2d');
    const scale = 16384 / world.width;
    for (const f of index.buckets[0].flat())
        paintFeature(ctx, f, scale, 0, 0, undefined, detailRegion(world));
    const sample = (x, z) => pixel(ctx, 2 + x * scale, 2 + z * scale);
    expect(sample(300, 300)[0]).toBeLessThan(160);
    expect(sample(460, 900)).toEqual([151, 157, 156]);
    expect(sample(600, 900)).toEqual([221, 209, 181]);
    expect(sample(1200, 900)).toEqual([194, 175, 144]);
});

it.each([1, 3, 9])(
    'keeps tagged pavement under the fading meshes at %i m per ground texel',
    (meters) => {
        const index = createDetailIndex(world, 16384, false, true);
        for (const f of world.data.features) index.add(f);
        for (const f of page) index.add(f, 0);
        const scale = 1 / meters;
        const ctx = createCanvas(1400, 1300).getContext('2d');
        for (const f of index.buckets[0].flat())
            paintFeature(ctx, f, scale, 0, 0, detailRegion(world));
        const sample = (x, z) => pixel(ctx, 2 + x * scale, 2 + z * scale);
        expect(sample(300, 290)).toEqual([100, 112, 120]); // runway
        expect(sample(460, 900)).toEqual([100, 112, 120]); // apron
        expect(sample(300, 350)).toEqual([182, 164, 130]); // shoulder
    }
);
