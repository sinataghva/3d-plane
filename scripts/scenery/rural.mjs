import { Buffer } from 'node:buffer';
import { isSurfaceFeature } from '../../src/scenery/surfaceFeatures.js';
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { scatterTrees } from '../../src/scenery/forest.js';

export function bakeRural(api, path) {
    writeFileSync(path + 'grain.gz', gzipSync(grainTile()));
    for (const [id, airfield] of [
        ['luxeuil', 'LFSX'],
        ['saint-cyr', 'LFPZ']
    ]) {
        const read = (key) =>
            JSON.parse(readFileSync('data/' + id + '/' + key + '.json'));
        const data = read('map'),
            life = read('life');
        data.airfield = airfield;
        data.regionalSites = true;
        api.prepareRegion(data, life);
        const world = api.createGeography(data, read('elevation'));
        const save = (name, buffer) =>
            writeFileSync(path + id + '/' + name + '.gz', gzipSync(buffer));
        mkdirSync(path + id + '/', { recursive: true });
        save('forest', woodland(world, life.trees));
        save('cover', landCover(data));
    }
}

// One byte per texel doubles as a forest mask. Reserve 153 for open land.
function woodland(world, cells) {
    const u0 = world.minX,
        v0 = world.minZ,
        size = world.data.airfield === 'LFSX' ? 2560 : 1536;
    const step = Math.max(world.width, world.depth) / size;
    const shade = new Uint8Array(size * size).fill(153);
    const index = (u, v) =>
        Math.floor((u - u0) / step) + size * Math.floor((v - v0) / step);
    const c = createCanvas(size, size);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(1 / step, 1 / step);
    g.translate(-u0, -v0);
    g.lineJoin = g.lineCap = 'round';
    function path(f) {
        g.beginPath();
        for (const ring of [f.points, ...(f.holes || [])]) {
            if (!ring.length) continue;
            g.moveTo(...ring[0]);
            for (let i = 1; i < ring.length; i++) g.lineTo(...ring[i]);
            if (!f.line) g.closePath();
        }
    }
    g.fillStyle = 'white';
    for (const f of world.data.features)
        if (f.kind === 'forest') {
            path(f);
            g.fill('evenodd');
        }
    g.strokeStyle = g.fillStyle = 'black';
    const exclude = new Set([
        'road',
        'building',
        'runway',
        'taxiway',
        'rail',
        'water',
        'waterway',
        'airfield'
    ]);
    for (const f of world.data.features)
        if (exclude.has(f.kind)) {
            path(f);
            g.lineWidth = (f.line ? f.width || 4 : 0) + 12;
            if (!f.line) g.fill('evenodd');
            g.stroke();
        }
    const area = g.getImageData(0, 0, size, size).data;
    const inside = (x, z) => area[index(x, z) * 4] > 195;
    let s = 755213;
    const rand = () =>
        (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const shadow = new Float32Array(size * size),
        top = new Float32Array(size * size);
    const stamp = (x, z, w, h, bright) => {
        const cx = (x - u0) / step - 0.5,
            cy = (z - v0) / step - 0.5;
        const r = (w * 0.72 + 3.5) / step,
            dx = (h * 0.25) / step;
        for (let iy = Math.floor(cy - r - dx); iy <= cy + r; iy++)
            for (let ix = Math.floor(cx - r); ix <= cx + r + dx; ix++) {
                if (ix < 0 || ix >= size || iy < 0 || iy >= size) continue;
                const k = ix + iy * size;
                if (area[k * 4] < 90) continue;
                const q = Math.max(
                    0,
                    1 - ((ix - cx - dx) ** 2 + (iy - cy + dx) ** 2) / (r * r)
                );
                const l = Math.max(
                    0,
                    1 - ((ix - cx) ** 2 + (iy - cy) ** 2) / (r * r * 0.8)
                );
                shadow[k] = Math.max(shadow[k], q * q);
                top[k] = Math.max(top[k], l * l * bright);
            }
    };

    for (const [id, cell] of Object.entries(cells)) {
        const [i, j] = id.split(',').map(Number);
        scatterTrees(
            world,
            cell,
            i,
            j,
            inside,
            (x, y, z, h, w, a, key, kind, tint, shade, bright) =>
                stamp(x, z, w, h, bright)
        );
    }
    for (let q = 0; q < shade.length; q++) {
        if (area[q * 4] <= 195) continue;
        const tone = Math.max(
            18,
            Math.min(
                252,
                Math.round(
                    123 - 68 * shadow[q] + 68 * top[q] + (rand() - 0.5) * 16
                )
            )
        );
        shade[q] = tone === 153 ? 152 : tone;
    }
    return shade;
}

// R encodes the dominant field axis, G isolates grass. Buffer paved
// surfaces so bilinear filtering doesn't spill rows across the runway.
function landCover(d) {
    const [s, w, n, e] = d.bounds,
        mx = 111320 * Math.cos((d.origin[0] * Math.PI) / 180),
        x0 = (w - d.origin[1]) * mx,
        z0 = (d.origin[0] - n) * 111320,
        W = (e - w) * mx,
        H = (n - s) * 111320;
    const a = 1536,
        b = 1344,
        scale = a / W;
    const img = createCanvas(a, b),
        c = img.getContext('2d');
    c.scale(scale, b / H);
    c.translate(-x0, -z0);
    const neutral = '#800000';
    c.fillStyle = neutral;
    c.fillRect(x0, z0, W, H);
    c.lineJoin = c.lineCap = 'round';
    for (const k of [
        'grass',
        'field',
        'urban',
        'forest',
        'airfield',
        'water',
        'road',
        'rail',
        'waterway',
        'taxiway',
        'runway',
        'building'
    ]) {
        for (const f of d.features)
            if (f.kind === k && isSurfaceFeature(f)) {
                c.beginPath();
                let max = 0,
                    axis = 0;
                for (const a of [f.points, ...f.holes]) {
                    a.forEach(([x, z], i) => {
                        if (i === 0) {
                            c.moveTo(x, z);
                            return;
                        }
                        c.lineTo(x, z);
                        const u = x - a[i - 1][0],
                            v = z - a[i - 1][1];
                        if (u * u + v * v > max) {
                            max = u * u + v * v;
                            axis =
                                Math.abs(u * 0.83 + v * 0.558) >
                                Math.abs(u * 0.558 - v * 0.83)
                                    ? 1
                                    : 0;
                        }
                    });
                    if (!f.line) c.closePath();
                }
                c.strokeStyle = neutral;
                if (f.line) {
                    c.lineWidth = (f.width || 5) + 24;
                    c.stroke();
                } else {
                    c.fillStyle =
                        k === 'grass'
                            ? '#80ff00'
                            : k === 'field'
                              ? axis
                                  ? '#ff0000'
                                  : '#000000'
                              : neutral;
                    c.fill('evenodd');
                    if (k !== 'grass' && k !== 'field') {
                        c.lineWidth = 16;
                        c.stroke();
                    }
                }
            }
    }
    const mask = Buffer.alloc(a * b * 2),
        data = c.getImageData(0, 0, a, b).data;
    for (let i = 0; i < mask.length / 2; i++) {
        mask[2 * i] = data[4 * i];
        mask[2 * i + 1] = data[4 * i + 1];
    }

    return mask;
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
