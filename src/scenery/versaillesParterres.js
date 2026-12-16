import { CanvasTexture, SRGBColorSpace } from 'three';

// Walks through the bosquets. These lines also keep the planted trees clear
// of the radial avenues. Coordinates are in the shared garden frame.
export const walks = [
    [194, 0, 400, 0, 16],
    [390, -192, 390, 192, 12],
    [396, 0, 590, 192, 6],
    [396, 0, 590, -192, 6],
    [390, -192, 580, 0, 5],
    [390, 192, 580, 0, 5],
    [590, -192, 590, 192, 9],
    [590, -192, 790, 0, 6],
    [590, 192, 790, 0, 6],
    [590, 0, 810, -192, 5],
    [590, 0, 810, 192, 5],
    [806, -192, 806, 192, 8],
    [270, -140, 195, -190, 5],
    [270, 140, 195, 190, 5],
    [270, 140, 390, 190, 5],
    [270, -140, 390, -190, 5],
    [204, -192, 204, 192, 9],
    [420, 0, 758, 0, 53]
];

/** Bake the gravel, broderie and planting patterns once. Mipmaps keep the
 * fine boxwood scrolls stable at altitude without thousands of tiny meshes.
 * @param {number} start @param {number} end @param {number} half
 * @param {import('./versaillesGardens.js').Versailles['basins']} basins */
export function gardenMap(start, end, half, basins) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas'),
        scale = 2.5;
    canvas.width = (end - start) * scale;
    canvas.height = 2 * half * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const c = ctx;
    const sand = '#b9ac92',
        path = '#c8bda2',
        lawn = '#7e924f',
        yew = '#364e2a',
        dark = '#4d6436',
        bloom = '#c78764';
    c.setTransform(-scale, 0, 0, scale, end * scale, half * scale);
    /** @param {number} x @param {number} z @param {number} w @param {number} d @param {string} color */
    function rect(x, z, w, d, color) {
        c.fillStyle = color;
        c.fillRect(x, z, w, d);
    }
    /** @param {number} x @param {number} z @param {number} r @param {string} color */
    function round(x, z, r, color, rz = r) {
        c.fillStyle = color;
        c.beginPath();
        c.ellipse(x, z, r, rz, 0, 0, Math.PI * 2);
        c.fill();
    }
    /** @param {string} shape @param {string} fill */
    function bed(shape, fill, edge = yew, width = 1.6) {
        const p = new Path2D(shape);
        c.fillStyle = fill;
        c.fill(p);
        c.lineWidth = width;
        c.strokeStyle = edge;
        c.stroke(p);
    }
    rect(start, -half, end - start, half * 2, sand);
    rect(190, -half, 615, 2 * half, '#475e39');
    rect(805, -half, 110, half * 2, '#687c48');
    for (const [x, z, u, v, width] of walks) {
        c.beginPath();
        c.moveTo(x, z);
        c.lineTo(u, v);
        c.lineWidth = width;
        c.strokeStyle = sand;
        c.stroke();
    }
    // The cross avenues continue to the north and south parterres.
    for (const s of [-1, 1]) {
        c.save();
        c.scale(1, s);
        rect(15, 86, 153, 100, lawn);
        rect(80, 84, 12, 108, path);
        for (const x of [41, 131]) {
            const z = s === 1 ? 136 : 166;
            for (const a of [-1, 1]) {
                c.beginPath();
                c.moveTo(x + 31 * a, 86);
                c.lineTo(x, z);
                c.lineTo(x + 31 * a, 188);
                c.strokeStyle = path;
                c.lineWidth = 4;
                c.stroke();
            }
            round(x, z, s === 1 ? 17 : 13, path);
            c.save();
            c.translate(x, z);
            for (const sign of [-1, 1]) {
                c.save();
                c.scale(sign, 1);
                bed('M 2 -19 Q 13 -25 16 -40 L 2 -40 Z', '#617c3d', dark, 1);
                if (s === 1)
                    bed('M 3 19 Q 13 25 16 40 L 3 40 Z', '#637e47', dark, 1);
                c.restore();
            }
            c.restore();
        }
        // Two pairs of axial groves with central clearings.
        for (const [x, z, r] of [
            [490, 98, 15],
            [s < 0 ? 270 : 251, 140, s < 0 ? 26 : 19],
            [646, 91, 19],
            [735, 139, 25]
        ]) {
            round(x, z, r + 3, '#324727');
            round(x, z, r, path);
            round(x, z, r - 5, lawn);
        }
        c.restore();
    }
    // Latona's horseshoe, two scrollwork parterres and the Royal Walk.
    bed(
        'M 181 -25 L 256 -102 L 377 -102 L 422 -45 L 422 45 L 377 102 L 256 102 L 181 25 Z',
        lawn,
        dark,
        3
    );
    bed(
        'M 197 -20 L 262 -88 L 387 -88 L 421 -36 L 421 36 L 387 88 L 262 88 L 197 20 Z',
        sand,
        dark,
        2
    );
    rect(83, -58, 121, 116, path);
    rect(183, -83, 9, 166, sand);
    rect(190, -58, 15, 116, path);
    for (const s of [-1, 1]) {
        c.save();
        c.scale(1, s);
        rect(9, 65, 181, 13, path);
        rect(101, 58, 87, 7, lawn);
        rect(105, 60, 78, 2, dark);
        rect(110, 80, 54, 3, dark);
        c.restore();
    }
    rect(180, -18, 245, 36, path);
    round(274, 0, 34, path, 39);
    for (const s of [-1, 1]) {
        c.save();
        c.scale(1, s);
        bed(
            'M 286 36 Q 309 30 314 17 L 377 17 L 377 69 L 300 69 Q 283 64 286 36 Z',
            lawn,
            yew,
            4
        );
        bed(
            'M 291 39 Q 311 33 317 21 L 373 21 L 373 65 L 301 65 Q 290 62 291 39 Z',
            '#879952',
            path,
            1.4
        );
        for (const a of [-1, 1])
            for (const b of [-1, 1]) {
                c.save();
                c.translate(332, 42);
                c.scale(a, b);
                // The two corners nearest Latona curve in around the pool.
                if (a < 0 && b < 0) c.scale(0.53, 0.65);
                const scroll = new Path2D(
                    'M 0 11 C 8 11 9 2 17 2 C 31 2 27 16 20 15 C 13 14 17 6 21 9 M 28 1 Q 36 7 34 16 Q 29 17 26 14 M 2 18 Q 6 12 13 14'
                );
                for (const [color, w] of /** @type {[string,number][]} */ ([
                    [yew, 3.8],
                    ['#d8c895', 1.85]
                ])) {
                    c.strokeStyle = color;
                    c.lineWidth = w;
                    c.stroke(scroll);
                }
                round(10, 9, 2.1, bloom);
                c.restore();
            }
        round(332, 42, 10.3, path);
        c.restore();
    }
    rect(426, -15, 327, 30, dark);
    rect(427, -14, 325, 28, '#869c50');
    for (let i = 0; i < 32; i += 2) rect(427 + i * 10, -14, 10, 28, '#82974f');
    round(825, 0, 73, sand, 90);
    round(825, 0, 62, lawn, 79);
    round(825, 0, 54, path, 71);
    rect(864, -23, 48, 46, sand);
    rect(748, -22, 35, 44, sand);
    rect(895, -half, 17, half * 2, sand);
    // Match the water colour beneath the 3D surfaces when the depth
    // buffer can no longer resolve the narrow lip from high altitude.
    for (const { edge } of basins) {
        c.beginPath();
        for (const [x, z] of edge) c.lineTo(x, z);
        c.closePath();
        c.fillStyle = '#57807a';
        c.fill();
    }
    // Subtle variations at two scales break up uninterrupted lawns and gravel.
    let seed = 127;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 10000; i++) {
        const x = start + random() * (end - start),
            z = (random() * 2 - 1) * half;
        c.fillStyle =
            random() < 0.5 ? 'rgba(42,52,24,.035)' : 'rgba(255,235,191,.035)';
        const r = i < 2600 ? random() * 9 : random() * 2;
        c.beginPath();
        c.ellipse(x, z, r * 1.35, r, 0, 0, Math.PI * 2);
        c.fill();
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}
