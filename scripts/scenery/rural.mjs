import { Buffer } from 'node:buffer';
import { isSurfaceFeature } from '../../src/scenery/surfaceFeatures.js';
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { scatterTrees } from '../../src/scenery/forest.js';
import {
    CELL,
    CELLS,
    PAGE,
    SECTOR,
    WOOD,
    TEXELS,
    GUTTER,
    EDGE,
    slot
} from '../../src/scenery/landGrid.js';

export function bakeGrain(path) {
    writeFileSync(path + 'grain.gz', gzipSync(grainTile()));
}
const order = [
    'urban',
    'grass',
    'field',
    'forest',
    'airfield',
    'water',
    'road',
    'rail',
    'waterway',
    'taxiway',
    'runway',
    'building'
];
const hash = (x, z) => (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
const metres = PAGE / TEXELS;

// Bucket the complete feature set before buildings and roads move to other
// packages. Padding includes the neighbours that cast shade into a gutter.
function groupSurfaces(world) {
    const pages = new Map();
    for (const f of world.data.features) {
        if (!order.includes(f.kind) || !isSurfaceFeature(f) || !f.points.length)
            continue;
        let x0 = Infinity,
            z0 = Infinity,
            x1 = -Infinity,
            z1 = -Infinity;
        for (const [x, z] of f.points) {
            x0 = Math.min(x0, x);
            z0 = Math.min(z0, z);
            x1 = Math.max(x1, x);
            z1 = Math.max(z1, z);
        }
        const margin = 64 + (f.width || 0);
        const first = (lo, n) => Math.floor(Math.max(lo - margin, n) / PAGE);
        const last = (hi, n) => Math.floor(Math.min(hi + margin, n) / PAGE);
        for (let i = first(x0, world.minX); i <= last(x1, world.maxX); i++)
            for (
                let j = first(z0, world.minZ);
                j <= last(z1, world.maxZ);
                j++
            ) {
                const key = i + ',' + j;
                if (!pages.has(key)) pages.set(key, {});
                const group = pages.get(key);
                (group[f.kind] ??= []).push(f);
            }
    }
    return pages;
}

// Red is woodland, green is turf and blue encodes field orientation.
// A separate two-metre exclusion mask protects individual root positions.
function rasterizer(size, step, pad) {
    const canvas = createCanvas(size, size),
        g = canvas.getContext('2d', { willReadFrequently: true });
    g.lineJoin = g.lineCap = 'round';
    return (features, x0, z0, roots) => {
        const neutral = roots ? '#ffffff' : '#000080';
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = neutral;
        g.fillRect(0, 0, size, size);
        g.setTransform(
            1 / step,
            0,
            0,
            1 / step,
            pad - x0 / step,
            pad - z0 / step
        );
        for (const kind of order) {
            if (roots && ['forest', 'field', 'grass', 'urban'].includes(kind))
                continue;
            for (const f of features[kind] ?? []) {
                g.beginPath();
                let longest = 0,
                    axis = 0;
                for (const ring of [f.points, ...(f.holes ?? [])]) {
                    for (let n = 0; n < ring.length; n++) {
                        const [x, z] = ring[n];
                        if (!n) {
                            g.moveTo(x, z);
                            continue;
                        }
                        g.lineTo(x, z);
                        if (kind !== 'field') continue;
                        const u = x - ring[n - 1][0],
                            v = z - ring[n - 1][1];
                        if (u * u + v * v > longest) {
                            longest = u * u + v * v;
                            axis =
                                Math.abs(u * 0.83 + v * 0.558) >
                                Math.abs(u * 0.558 - v * 0.83);
                        }
                    }
                    if (!f.line) g.closePath();
                }
                const paint = roots
                    ? '#000000'
                    : kind === 'forest'
                      ? '#ff0080'
                      : kind === 'grass'
                        ? '#00ff80'
                        : kind === 'field'
                          ? axis
                              ? '#0000ff'
                              : '#000000'
                          : neutral;
                if (!f.line) {
                    g.fillStyle = paint;
                    g.fill('evenodd');
                }
                if (f.line || roots || paint === neutral) {
                    g.strokeStyle = roots ? '#000000' : neutral;
                    g.lineWidth =
                        (f.line ? f.width || 5 : 0) + (roots ? 2 : 16);
                    g.stroke();
                }
            }
        }
        return g.getImageData(0, 0, size, size).data;
    };
}

// Fill gaps on a world-anchored lattice. Surveyed points take precedence
// within each square, independently of page and cell order.
function rootsFor(i, j, sources, inside, clear) {
    const list = [],
        known = new Set(),
        occupied = new Set();
    function occupy(x, z) {
        known.add(x + ',' + z);
        occupied.add(Math.floor(x / 40) + ',' + Math.floor(z / 40));
    }
    for (const code of sources) {
        const p = code % (CELL * CELL),
            x = i * CELL + (p % CELL),
            z = j * CELL + Math.floor(p / CELL);
        if (known.has(x + ',' + z) || !clear(x, z)) continue;
        occupy(x, z);
        list.push(code);
    }
    // Each 40 m square belongs to exactly one cell, including west of zero.
    for (let x = i * CELL; x < (i + 1) * CELL; x += 40)
        for (let z = j * CELL; z < (j + 1) * CELL; z += 40) {
            const seed = hash(x + 13, z + 23),
                u = x + 7 + (seed % 26),
                v = z + 7 + ((seed >>> 11) % 26);
            if (
                !inside(u, v) ||
                occupied.has(Math.floor(u / 40) + ',' + Math.floor(v / 40))
            )
                continue;
            list.push(u - i * CELL + CELL * (v - j * CELL));
        }
    return list;
}

export function bakeLand(world, sources, root) {
    const pages = groupSurfaces(world);
    const startX = Math.floor(world.minX / PAGE),
        startZ = Math.floor(world.minZ / PAGE);
    const cols = Math.ceil(world.maxX / PAGE) - startX,
        rows = Math.ceil(world.maxZ / PAGE) - startZ;
    const coarse = Math.max(
        1,
        Math.min(32, Math.floor(768 / Math.max(cols, rows)))
    );
    const width = cols * coarse,
        height = rows * coarse;
    const overview = Buffer.alloc(width * height, 153);
    const sectors = new Map();
    const margin = 6,
        side = TEXELS + 2 * margin;
    const surface = rasterizer(side, metres, margin);
    const rootSide = PAGE / 2 + 16;
    const clearance = rasterizer(rootSide, 2, 8);
    const save = (name, bytes) =>
        writeFileSync(root + name + '.gz', gzipSync(bytes, { level: 4 }));
    let count = 0,
        wood = false,
        cover = false;
    for (let tx = startX; tx < startX + cols; tx++)
        for (let tz = startZ; tz < startZ + rows; tz++) {
            const key = tx + ',' + tz,
                group = pages.get(key) ?? {};
            const x0 = tx * PAGE,
                z0 = tz * PAGE;
            const mask = surface(group, x0, z0, false);
            const trees =
                group.forest ||
                Array.from(
                    { length: CELLS ** 2 },
                    (_, n) =>
                        sources[
                            tx * CELLS +
                                (n % CELLS) +
                                ',' +
                                (tz * CELLS + Math.floor(n / CELLS))
                        ]
                ).some(Boolean);
            const allowed = trees ? clearance(group, x0, z0, true) : null;
            const clear = (x, z) =>
                x >= world.minX &&
                z >= world.minZ &&
                x < world.maxX &&
                z < world.maxZ &&
                allowed[
                    4 *
                        (8 +
                            Math.floor((x - x0) / 2) +
                            rootSide * (8 + Math.floor((z - z0) / 2)))
                ] > 245;
            const inside = (x, z) =>
                mask[
                    4 *
                        (margin +
                            Math.floor((x - x0) / metres) +
                            side * (margin + Math.floor((z - z0) / metres)))
                ] > 195 && clear(x, z);
            const cells = [];
            let words = CELLS ** 2;
            if (trees)
                for (let k = 0; k < CELLS ** 2; k++) {
                    const i = tx * CELLS + (k % CELLS),
                        j = tz * CELLS + Math.floor(k / CELLS);
                    const cell = rootsFor(
                        i,
                        j,
                        sources[i + ',' + j] ?? [],
                        inside,
                        clear
                    );
                    cells.push(cell);
                    count += cell.length;
                    words += cell.length;
                }
            // A 36-word count table followed by packed cell-local tree codes.
            const packed = new Uint32Array(words);
            let cursor = CELLS ** 2;
            const shadow = new Float32Array(EDGE ** 2),
                top = new Float32Array(EDGE ** 2);
            const stamp = (x, y, z, h, w, a, b, c, d, e, light) => {
                const cx = (x - x0) / metres + GUTTER - 0.5,
                    cz = (z - z0) / metres + GUTTER - 0.5;
                const r = (w * 0.72 + 3.5) / metres,
                    dx = (h * 0.25) / metres;
                for (
                    let j = Math.max(0, Math.floor(cz - r - dx));
                    j <= Math.min(EDGE - 1, cz + r);
                    j++
                )
                    for (
                        let i = Math.max(0, Math.floor(cx - r));
                        i <= Math.min(EDGE - 1, cx + r + dx);
                        i++
                    ) {
                        const k = i + j * EDGE;
                        const q = Math.max(
                            0,
                            1 -
                                ((i - cx - dx) ** 2 + (j - cz + dx) ** 2) /
                                    (r * r)
                        );
                        const l = Math.max(
                            0,
                            1 - ((i - cx) ** 2 + (j - cz) ** 2) / (r * r * 0.8)
                        );
                        shadow[k] = Math.max(shadow[k], q * q);
                        top[k] = Math.max(top[k], l * l * light);
                    }
            };
            for (const [k, cell] of cells.entries()) {
                packed[k] = cell.length;
                packed.set(cell, cursor);
                if (group.forest)
                    scatterTrees(
                        world,
                        cell,
                        tx * CELLS + (k % CELLS),
                        tz * CELLS + Math.floor(k / CELLS),
                        (x, z, n, branch) => {
                            if (!inside(x, z)) return false;
                            packed[cursor + n] |= WOOD << branch;
                            return true;
                        },
                        stamp
                    );
                cursor += cell.length;
            }
            const hasTrees = words > CELLS ** 2;
            if (hasTrees) save('trees' + key, Buffer.from(packed.buffer));
            const pixels = Buffer.alloc(EDGE * EDGE * 4);
            let painted = false;
            for (let j = 0; j < EDGE; j++)
                for (let i = 0; i < EDGE; i++) {
                    const m =
                            4 *
                            (i +
                                margin -
                                GUTTER +
                                side * (j + margin - GUTTER)),
                        k = i + EDGE * j;
                    const forest = mask[m] > 195;
                    const noise =
                        (hash(i + tx * TEXELS, j + tz * TEXELS) % 17) - 8;
                    pixels[4 * k] = forest
                        ? Math.max(
                              18,
                              Math.min(
                                  252,
                                  Math.round(
                                      123 - 68 * shadow[k] + 68 * top[k] + noise
                                  )
                              )
                          )
                        : 153;
                    pixels[4 * k + 1] = mask[m + 2];
                    pixels[4 * k + 2] = mask[m + 1];
                    pixels[4 * k + 3] = 255;
                    if (forest) wood = true;
                    if (mask[m + 2] !== 128 || mask[m + 1]) cover = true;
                    if (forest || mask[m + 2] !== 128 || mask[m + 1])
                        painted = true;
                }
            if (painted) {
                save('land' + key, pixels);
                for (let y = 0; y < coarse; y++)
                    for (let x = 0; x < coarse; x++) {
                        let sum = 0,
                            n = 0;
                        for (
                            let j = Math.floor((y * TEXELS) / coarse);
                            j < Math.floor(((y + 1) * TEXELS) / coarse);
                            j++
                        )
                            for (
                                let i = Math.floor((x * TEXELS) / coarse);
                                i < Math.floor(((x + 1) * TEXELS) / coarse);
                                i++
                            ) {
                                sum +=
                                    pixels[
                                        4 * (i + GUTTER + EDGE * (j + GUTTER))
                                    ];
                                n++;
                            }
                        overview[
                            (tz - startZ) * coarse * width +
                                y * width +
                                (tx - startX) * coarse +
                                x
                        ] = Math.round(sum / n);
                    }
            }
            const sector =
                Math.floor(tx / SECTOR) + ',' + Math.floor(tz / SECTOR);
            if (!sectors.has(sector))
                sectors.set(sector, new Uint32Array(SECTOR ** 2));
            sectors.get(sector)[slot(tx, tz, SECTOR)] =
                (hasTrees ? words * 4 : 0) + (painted ? 1 : 0);
        }
    // Copy final interior texels (including crown shadows) across all four
    // edges and corners. Only the linear filter's halo is duplicated.
    const cache = new Map();
    function read(x, z) {
        const id = x + ',' + z;
        const entry = sectors.get(
            Math.floor(x / SECTOR) + ',' + Math.floor(z / SECTOR)
        )?.[slot(x, z, SECTOR)];
        if (!(entry & 1)) return null;
        if (!cache.has(id)) {
            if (cache.size >= 12) cache.delete(cache.keys().next().value);
            cache.set(id, gunzipSync(readFileSync(root + 'land' + id + '.gz')));
        }
        return cache.get(id);
    }
    for (let x = startX; x < startX + cols; x++)
        for (let z = startZ; z < startZ + rows; z++) {
            const buf = read(x, z);
            if (!buf) continue;
            for (let dx = -1; dx <= 1; dx++)
                for (let dz = -1; dz <= 1; dz++) {
                    if (!dx && !dz) continue;
                    const adjacent = read(x + dx, z + dz);
                    const first = (d) =>
                        d < 0 ? 0 : d > 0 ? EDGE - GUTTER : GUTTER;
                    const len = dx ? GUTTER : TEXELS;
                    for (
                        let j = first(dz);
                        j < first(dz) + (dz ? GUTTER : TEXELS);
                        j++
                    ) {
                        const k = 4 * (first(dx) + j * EDGE),
                            src = k - 4 * TEXELS * (dx + dz * EDGE);
                        if (adjacent) adjacent.copy(buf, k, src, src + 4 * len);
                        else
                            buf.fill(
                                Buffer.from([153, 128, 0, 255]),
                                k,
                                k + 4 * len
                            );
                    }
                }
            save('land' + x + ',' + z, buf);
        }
    for (const [key, directory] of sectors)
        save('index' + key, Buffer.from(directory.buffer));
    if (wood) save('canopy', overview);
    const manifest = {
        startX,
        startZ,
        cols,
        rows,
        width,
        height,
        count,
        wood,
        cover,
        page: PAGE,
        texels: TEXELS,
        gutter: GUTTER
    };
    save('landscape', JSON.stringify(manifest));
    return manifest;
}

// Periodic, mipmapped channels for canopy variation, tracks, rows and grain.
function grainTile() {
    let seed = 71;
    const rand = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 -
        0.5;
    function grid(w, h) {
        const v = Array.from({ length: w * h }, rand);
        const get = (x, y) => v[(y % h) * w + (x % w)],
            mix = (x, y, a) => x + (y - x) * a * a * (3 - 2 * a);
        return (u, v) => {
            const x = u * w,
                y = v * h,
                i = Math.floor(x),
                j = Math.floor(y);
            return mix(
                mix(get(i, j), get(i + 1, j), x - i),
                mix(get(i, j + 1), get(i + 1, j + 1), x - i),
                y - j
            );
        };
    }
    const [clump, grain, macro, stem, streak, patch, warp, band] = [
        [32, 32],
        [130, 130],
        [8, 8],
        [42, 200],
        [6, 112],
        [18, 18],
        [4, 6],
        [3, 12]
    ].map((p) => grid(...p));
    const size = 512,
        tile = Buffer.alloc(size ** 2 * 4);
    let at = 0;
    for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
            const u = i / size,
                v = j / size,
                x = v + 0.005 * warp(u, v) + 0.00085 * patch(u, v),
                r = x * 6,
                track = Math.abs(r - Math.round(r));
            const tire = Math.exp(-Math.pow((track - 0.047) / 0.019, 2));
            const row = Math.cos(x * 2 * Math.PI * 96),
                rough = grain(u, v) * 0.38 + rand() * 0.32;
            const canopy =
                0.44 * clump(u, v) +
                0.31 * patch(u, v) +
                0.65 * rough +
                0.18 * macro(u, v);
            const lanes =
                0.43 * band(u, v) +
                0.36 * streak(u, v) +
                0.1 * Math.cos(x * 2 * Math.PI * 12);
            const crop =
                0.165 * row +
                0.45 * stem(u, v) +
                rough * 0.52 -
                tire * (0.48 + 0.38 * clump(u, v));
            for (const val of [
                canopy,
                lanes,
                crop,
                0.5 * rand() + 0.48 * grain(u, v) + 0.35 * clump(u, v)
            ])
                tile[at++] = Math.min(
                    255,
                    Math.max(0, Math.round((val + 0.5) * 255))
                );
        }

    return tile;
}
