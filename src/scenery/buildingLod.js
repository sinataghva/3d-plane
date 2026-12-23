import { DISTRICT, PACK, HORIZONTAL_SCALE, HEIGHT_SCALE } from './spatial.js';
/** @param {import('./geography.js').GeoFeature} f */
export function footprint(f) {
    let x = 0,
        z = 0,
        area = 0;
    const n = f.points.length - 1;
    for (let i = 0; i < n; i++) {
        const [u, v] = f.points[i],
            [a, b] = f.points[i + 1];
        x += u;
        z += v;
        area += u * b - v * a;
    }
    return { x: x / n, z: z / n, area: Math.abs(area) / 2 };
}

/** Small groups are cheaper to keep in one representation. Larger groups
 * switch when a storey would be subpixel. Hysteresis covers a fast turn.
 * @param {number} count @param {number} pixels @param {number} distance @param {boolean} detailed */
export function needsFacades(count, pixels, distance, detailed) {
    const limit = Math.max(2340, (pixels * 3.2) / 1.1 + 760);
    return count <= 8 || distance < limit + (detailed ? 520 : 0);
}

/** @param {number} p @param {number} tile */
export function quantizeCentre(p, tile) {
    const start = tile * DISTRICT;
    if (Math.abs(Math.max(start - p, p - start - DISTRICT, 0)) > 0.1)
        throw Error('Mismatched building district');
    const local = start - Math.floor(start / PACK) * PACK;
    return (
        local * HORIZONTAL_SCALE +
        Math.min(
            DISTRICT * HORIZONTAL_SCALE - 1,
            Math.max(0, Math.round((p - start) * HORIZONTAL_SCALE))
        )
    );
}

/** Page layout: count, then 5 signed words per block (east, south, base,
 * first instance, length). Attribute arrays are contiguous views.
 * @param {ArrayBuffer} buffer */
export function skylineBlocks(buffer) {
    const count = new Int32Array(buffer, 0, 1)[0];
    const start = 4 + count * 20,
        n = (buffer.byteLength - start) / 12;
    if (count < 0 || !Number.isInteger(n) || n < 0)
        throw Error('Invalid skyline page');
    const directory = new Int32Array(buffer, 4, count * 5);
    const blocks = [];
    let next = 0;
    for (let i = 0; i < directory.length; i += 5) {
        const [x, z, y, offset, length] = directory.subarray(i, i + 5);
        if (
            offset !== next ||
            length <= 0 ||
            offset + length > n ||
            x % PACK ||
            z % PACK
        )
            throw Error('Invalid skyline block');
        const codes = new Uint16Array(buffer, start + offset * 8, length * 4);
        const tints = new Uint16Array(
            buffer,
            start + 8 * n + offset * 4,
            length * 2
        );
        let ceiling = 0;
        for (let j = 0; j < codes.length; j += 4) {
            if (
                codes[j] >= PACK * HORIZONTAL_SCALE ||
                codes[j + 1] >= PACK * HORIZONTAL_SCALE
            )
                throw Error('Invalid skyline centre');
            ceiling = Math.max(
                ceiling,
                codes[j + 2] / HEIGHT_SCALE + (codes[j + 3] & 255)
            );
        }
        next += length;
        blocks.push({ x, y, z, codes, tints, length, ceiling });
    }
    if (next !== n) throw Error('Incomplete skyline page');
    return blocks;
}
