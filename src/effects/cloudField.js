import { MathUtils } from 'three';

/** @typedef {{base:number,depth:number,cover:number,rain:number,dusk:number,night:number}} CloudWeather */
export const CLOUD_SIZE = 64;
// Tileable seeded noise. Single channel, filtered on the GPU. 256 KiB.
export function createCloudField() {
    const n = CLOUD_SIZE,
        data = new Uint8Array(n ** 3);
    let seed = 381;
    const rand = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const grid = [4, 8, 16, 32, 64].map((k) => {
        const a = Float32Array.from({ length: k ** 3 }, rand);
        const f = new Float32Array(n),
            b = new Int32Array(n),
            c = new Int32Array(n);
        for (let j = 0; j < n; j++) {
            const u = (j * k) / n,
                x = u % 1;
            b[j] = u | 0;
            c[j] = (b[j] + 1) % k;
            f[j] = x * x * (3 - 2 * x);
        }
        return { a, b, c, f, k };
    });
    for (let z = 0, j = 0; z < n; z++)
        for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++, j++) {
                let sum = 0,
                    amp = 0.48;
                for (const { a, b, c, f, k } of grid) {
                    const u = b[x],
                        v = c[x],
                        fx = f[x],
                        fy = f[y],
                        fz = f[z];
                    const p = k * (b[y] + k * b[z]),
                        q = k * (c[y] + k * b[z]),
                        r = k * (b[y] + k * c[z]),
                        s = k * (c[y] + k * c[z]);
                    const A =
                        (a[p + u] * (1 - fx) + a[p + v] * fx) * (1 - fy) +
                        (a[q + u] * (1 - fx) + a[q + v] * fx) * fy;
                    const B =
                        (a[r + u] * (1 - fx) + a[r + v] * fx) * (1 - fy) +
                        (a[s + u] * (1 - fx) + a[s + v] * fx) * fy;
                    sum += amp * (A * (1 - fz) + B * fz);
                    amp *= 0.54;
                }
                data[j] = Math.min(255, Math.max(0, 128 + 342 * (sum - 0.5)));
            }

    return data;
}

// Trilinear sampling with the same repeat wrapping and texel centres as WebGPU.
/** @param {Uint8Array} data @param {number} x @param {number} y @param {number} z */
function sample(data, x, y, z) {
    const n = CLOUD_SIZE,
        mask = n - 1;
    x = x * n - 0.5;
    y = y * n - 0.5;
    z = z * n - 0.5;
    const i = Math.floor(x),
        j = Math.floor(y),
        k = Math.floor(z),
        u = x - i,
        v = y - j,
        w = z - k;
    const left = i & mask,
        right = (i + 1) & mask;
    const top = (j & mask) * n,
        bottom = ((j + 1) & mask) * n;
    const near = (k & mask) * n * n,
        far = ((k + 1) & mask) * n * n;
    // Keep this hot path allocation-free for WebGL.
    const a = near + top,
        b = near + bottom,
        c = far + top,
        d = far + bottom;
    const front =
        (data[a + left] * (1 - u) + data[a + right] * u) * (1 - v) +
        (data[b + left] * (1 - u) + data[b + right] * u) * v;
    const back =
        (data[c + left] * (1 - u) + data[c + right] * u) * (1 - v) +
        (data[d + left] * (1 - u) + data[d + right] * u) * v;
    return (front * (1 - w) + back * w) / 255;
}

/** Match the coarse and mid-scale parts of the WebGPU density function.
 * @param {Uint8Array} data @param {CloudWeather} w
 * @param {number} x @param {number} y @param {number} z */
export function cloudDensity(data, w, x, y, z) {
    const h = (y - w.base) / Math.max(w.depth, 50);
    if (h <= 0 || h >= 1 || w.cover <= 0.001) return 0;
    const a = x / 3700,
        b = y / 1550,
        c = z / 3700;
    const bank =
        sample(data, a, b, c) * 0.73 +
        sample(data, 3.47 * c, 3.47 * a, 3.47 * b) * 0.185 +
        0.0425;
    const edge =
        0.813 -
        0.52 * w.cover +
        Math.max(0.19 - h, 0) * 0.61 +
        h ** 2.7 * 0.219;
    const ss = MathUtils.smoothstep;
    return (
        ss(bank, edge - 0.041, edge + 0.074) *
        ss(h, 0, 0.115) *
        (1 - ss(h, 0.76, 1)) *
        ss(w.cover, 0, 0.18)
    );
}
