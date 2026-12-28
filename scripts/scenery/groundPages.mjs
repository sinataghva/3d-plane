import { checksum } from '../../src/scenery/bundleFormat.js';
import { Buffer } from 'node:buffer';
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import {
    groundGrid,
    seaBytes,
    seaPage,
    OCEAN_COLOR,
    pageKey,
    PAGE_PIXELS as edge,
    PAGE_PADDING as pad
} from '../../src/scenery/groundGrid.js';

// Only fill water. Even-odd subtraction preserves every island and hole
// from the source polygons, including in the gutters of vector pages.
export function paintCoast(sheet, bounds, coast) {
    if (!coast) return;
    const { grid } = coast;
    const { minX, minZ, width, depth } = bounds;
    const dx = sheet.width / width,
        dz = sheet.height / depth;
    const col = (x) => (x - grid.minX) / 4096;
    const row = (z) => (z - grid.minZ) / 4096;
    const ctx = sheet.getContext('2d');
    ctx.save();
    ctx.fillStyle = OCEAN_COLOR;
    for (
        let j = Math.max(0, Math.floor(row(minZ)));
        j < Math.min(grid.rows, row(minZ + depth));
        j++
    )
        for (
            let i = Math.max(0, Math.floor(col(minX)));
            i < Math.min(grid.columns, col(minX + width));
            i++
        ) {
            const tile = coast.tile(i, j);
            if (tile.kind !== 'sea' && tile.kind !== 'coast') continue;
            const x = (grid.minX + i * 4096 - minX) * dx,
                z = (grid.minZ + j * 4096 - minZ) * dz;
            ctx.beginPath();
            ctx.rect(x, z, 4096 * dx, 4096 * dz);
            if (tile.kind === 'coast') {
                if (!tile.land?.length) throw Error('Missing land mask');
                for (const poly of tile.land)
                    for (const ring of poly) {
                        ctx.moveTo(
                            (ring[0][0] - minX) * dx,
                            (ring[0][1] - minZ) * dz
                        );
                        for (let k = 1; k < ring.length; k++)
                            ctx.lineTo(
                                (ring[k][0] - minX) * dx,
                                (ring[k][1] - minZ) * dz
                            );
                        ctx.closePath();
                    }
            }
            ctx.fill('evenodd');
        }
    ctx.restore();
}

function oceanBits(bounds, g, coast) {
    if (!coast || g.whole) return;
    const { grid } = coast;
    if (
        grid.step !== 64 ||
        g.cols !== grid.columns ||
        g.rows !== grid.rows ||
        Math.max(
            Math.abs(bounds.minX - grid.minX),
            Math.abs(bounds.minZ - grid.minZ),
            Math.abs(bounds.width - grid.columns * 4096),
            Math.abs(bounds.depth - grid.rows * 4096)
        ) > 0.01
    )
        throw Error('Ground and coast grids disagree');
    const bits = Buffer.alloc(seaBytes(g));
    for (let j = 0; j < g.rows; j++)
        for (let i = 0; i < g.cols; i++)
            if (coast.tile(i, j).kind === 'sea') {
                const index = j * g.cols + i;
                bits[index >> 3] |= 1 << (index & 7);
            }
    return bits.some(Boolean) ? bits : undefined;
}

// Include the real neighbouring texels when encoding, then crop them on decode.
// The outer rows clamp at the source edge, including partial final tiles.
function encodePage(image, x, z, w, h) {
    const canvas = createCanvas(w + 2 * pad, h + 2 * pad);
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    for (let j = 0; j < canvas.height; j++) {
        const row =
            Math.min(image.height - 1, Math.max(0, z + j - pad)) * image.width;
        for (let i = 0; i < canvas.width; i++) {
            const a =
                    4 *
                    (row + Math.min(image.width - 1, Math.max(0, x + i - pad))),
                b = 4 * (j * canvas.width + i);
            for (let k = 0; k < 4; k++) pixels.data[b + k] = image.data[a + k];
        }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toBuffer('image/webp', 97);
}
// Keep compilation bounded beyond the legacy sheet's scale. Each page
// gets the same geographic painter and a crop of each native raster. An
// ordered spatial tree stores every source reference once, even when a
// long road or woodland spans hundreds of pages.
export function vectorPageSource(world, api, tint, coast) {
    const relief = api.createReliefCanvas(world);
    const rows = [];
    for (const f of world.data.features) {
        if (!f.points.length || f.kind === 'building') continue;
        let x0 = Infinity,
            z0 = Infinity,
            x1 = -Infinity,
            z1 = -Infinity;
        for (const [x, z] of f.points) {
            x0 = Math.min(x, x0);
            x1 = Math.max(x, x1);
            z0 = Math.min(z, z0);
            z1 = Math.max(z, z1);
        }
        const margin = Math.max(150, f.width || 0);
        rows.push({
            f,
            id: rows.length,
            x0: x0 - margin,
            z0: z0 - margin,
            x1: x1 + margin,
            z1: z1 + margin
        });
    }
    function tree(a, b) {
        let x0 = Infinity,
            z0 = Infinity,
            x1 = -Infinity,
            z1 = -Infinity;
        for (let i = a; i < b; i++) {
            const row = rows[i];
            x0 = Math.min(x0, row.x0);
            x1 = Math.max(x1, row.x1);
            z0 = Math.min(z0, row.z0);
            z1 = Math.max(z1, row.z1);
        }
        const node = { a, b, x0, z0, x1, z1 };
        if (b - a > 96) {
            const axis =
                x1 - x0 > z1 - z0 ? (r) => r.x0 + r.x1 : (r) => r.z0 + r.z1;
            const sorted = rows.slice(a, b).sort((u, v) => axis(u) - axis(v));
            for (let i = a; i < b; i++) rows[i] = sorted[i - a];
            const mid = Math.floor((a + b) / 2);
            node.left = tree(a, mid);
            node.right = tree(mid, b);
        }
        return node;
    }
    const root = tree(0, rows.length);
    return (g, x, z, w, h) => {
        const minX = world.minX + (x - pad) * g.dx,
            minZ = world.minZ + (z - pad) * g.dz;
        const width = (w + 2 * pad) * g.dx,
            depth = (h + 2 * pad) * g.dz;
        const subset = [];
        function overlaps(r) {
            return (
                r.x1 >= minX &&
                r.z1 >= minZ &&
                r.x0 <= minX + width &&
                r.z0 <= minZ + depth
            );
        }
        function visit(node) {
            if (!overlaps(node)) return;
            if (node.left) {
                visit(node.left);
                visit(node.right);
                return;
            }
            for (let i = node.a; i < node.b; i++)
                if (overlaps(rows[i])) subset.push(rows[i]);
        }
        visit(root);
        function crop(image) {
            if (!image) return;
            const canvas = createCanvas(w + 2 * pad, h + 2 * pad);
            canvas
                .getContext('2d')
                .drawImage(
                    image,
                    pad - x,
                    pad - z,
                    world.width / g.dx,
                    world.depth / g.dz
                );
            return canvas;
        }
        const data = {
            ...world.data,
            features: subset.sort((a, b) => a.id - b.id).map((r) => r.f),
            fabric: crop(world.data.fabric)
        };
        const page = api.createGeographicCanvas(
            { data, minX, minZ, width, depth },
            w + 2 * pad,
            false,
            crop(relief),
            crop(tint)
        );
        paintCoast(page, { minX, minZ, width, depth }, coast);
        return page.toBuffer('image/webp', 97);
    };
}
export function bakeGroundPages(
    root,
    world,
    sheet,
    api,
    tint,
    coast,
    renderPage
) {
    const {
        minX,
        minZ,
        width,
        depth,
        spawn: { x, z }
    } = world;
    const bounds = { minX, minZ, width, depth, spawn: { x, z } };
    const grid = groundGrid(bounds, 0),
        pages = [],
        images = [];
    const sea = oceanBits(bounds, grid, coast);
    let seaPages = 0;
    function append(key, bytes) {
        pages.push([key, bytes.length]);
        images.push(bytes);
    }
    const render =
        renderPage ??
        (Math.max(grid.width, grid.height) > 4096
            ? vectorPageSource(world, api, tint, coast)
            : undefined);
    for (const level of grid.whole ? [0] : renderPage ? [0, 1] : [1, 0]) {
        const g = groundGrid(bounds, level),
            start = g.target(bounds.spawn);
        let source;
        if (!render) {
            const raster = createCanvas(g.width, g.height),
                ctx = raster.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(
                sheet,
                0,
                0,
                grid.width / (level ? 4 : 1),
                grid.height / (level ? 4 : 1)
            );
            paintCoast(raster, bounds, coast);
            if (g.whole) append('whole', raster.toBuffer('image/webp', 97));
            else source = ctx.getImageData(0, 0, g.width, g.height);
            raster.width = raster.height = 1;
        }
        if (!g.whole) {
            for (let j = 0; j < g.rows; j++)
                for (let i = 0; i < g.cols; i++) {
                    if (seaPage(sea, grid, level, i, j)) {
                        seaPages++;
                        continue;
                    }
                    const x = i * edge,
                        z = j * edge,
                        w = Math.min(edge, g.width - x),
                        h = Math.min(edge, g.height - z);
                    const bytes = render
                        ? render(g, x, z, w, h)
                        : encodePage(source, x, z, w, h);
                    const key = pageKey(level, i, j);
                    if (
                        i >= start.x &&
                        j >= start.z &&
                        i < start.x + g.count &&
                        j < start.z + g.count
                    )
                        append(key, bytes);
                    writeFileSync(root + key + '.webp', bytes);
                }
        }
    }
    // One startup fetch regardless of the total area. No national page manifest.
    const header = Buffer.from(
        JSON.stringify(
            sea
                ? { version: 2, bounds, pages, seaHash: checksum(sea) }
                : { version: 1, bounds, pages }
        ) + '\n'
    );
    if (sea) images.unshift(sea);
    writeFileSync(
        root + 'ground-meta.gz',
        gzipSync(Buffer.concat([header, ...images]), { level: 1 })
    );
    return { seaPages };
}
