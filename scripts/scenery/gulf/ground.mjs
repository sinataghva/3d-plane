import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { bakeGroundPages } from '../groundPages.mjs';
import {
    OCEAN_COLOR,
    PAGE_PADDING as pad,
    PAGE_PIXELS as edge
} from '../../../src/scenery/groundGrid.js';

// Paint the 32 m layer a tile at a time, carrying neighbours through the
// four-pixel gutters. Downsample each interior into the exact parent grid.
export function surface(api, world, source, root) {
    const size = edge / 4;
    const overview = createCanvas(source.columns * size, source.rows * size);
    const ctx = overview.getContext('2d');
    ctx.fillStyle = OCEAN_COLOR;
    ctx.fillRect(0, 0, overview.width, overview.height);
    ctx.imageSmoothingQuality = 'high';
    const blank = createCanvas(1, 1);
    const coast = {
        grid: source.grid,
        tile: (i, j) => ({ kind: source.state(i, j) === 'S' ? 'sea' : 'land' })
    };
    const rows = new Map();
    function cell(i, j) {
        if (!rows.has(j)) rows.set(j, new Map());
        const row = rows.get(j);
        if (!row.has(i))
            row.set(
                i,
                source.readCell(i, j, false).map((f) => {
                    let a = Infinity,
                        b = Infinity,
                        c = -Infinity,
                        d = -Infinity;
                    for (const [x, z] of f.points) {
                        a = Math.min(a, x);
                        b = Math.min(b, z);
                        c = Math.max(c, x);
                        d = Math.max(d, z);
                    }
                    return { f, a, b, c, d };
                })
            );
        return row.get(i);
    }
    function render(g, x, z, w, h) {
        const width = w + 2 * pad,
            height = h + 2 * pad;
        let tile;
        if (g.dx === 32) {
            const i = x / edge,
                j = z / edge;
            for (const key of rows.keys()) if (key < j - 1) rows.delete(key);
            const minX = world.minX + (x - pad) * 32,
                minZ = world.minZ + (z - pad) * 32;
            const features = [];
            for (
                let b = Math.max(0, j - 1);
                b <= Math.min(source.rows - 1, j + 1);
                b++
            )
                for (
                    let a = Math.max(0, i - 1);
                    a <= Math.min(source.columns - 1, i + 1);
                    a++
                )
                    for (const f of cell(a, b)) {
                        if (
                            f.a <= minX + width * 32 + 16 &&
                            f.b <= minZ + height * 32 + 16 &&
                            f.c >= minX - 16 &&
                            f.d >= minZ - 16
                        )
                            features.push(f.f);
                    }
            if (Math.hypot(minX - world.spawn.x, minZ - world.spawn.z) < 20000)
                features.push(...world.data.features);
            const data = { ...world.data, features };
            tile = api.createGeographicCanvas(
                { data, minX, minZ, width: width * 32, depth: height * 32 },
                width,
                false,
                blank
            );
            ctx.drawImage(
                tile,
                pad,
                pad,
                edge,
                edge,
                i * size,
                j * size,
                size,
                size
            );
        } else {
            tile = createCanvas(width, height);
            const c = tile.getContext('2d');
            c.fillStyle = OCEAN_COLOR;
            c.fillRect(0, 0, width, height);
            c.drawImage(overview, pad - x, pad - z);
        }
        const result = tile.toBuffer('image/webp', 97);
        tile.width = tile.height = 1;
        return result;
    }
    const result = bakeGroundPages(
        root,
        world,
        overview,
        api,
        undefined,
        coast,
        render
    );
    for (const width of [2048, 3072, 4096]) {
        const canvas = createCanvas(
            width,
            Math.round((width * world.depth) / world.width)
        );
        const c = canvas.getContext('2d');
        c.imageSmoothingQuality = 'high';
        c.drawImage(overview, 0, 0, canvas.width, canvas.height);
        writeFileSync(
            root + width + '.webp',
            canvas.toBuffer('image/webp', 95)
        );
    }
    return result;
}
