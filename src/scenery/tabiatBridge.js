import { Batch } from './parisArchitecture.js';
import { regionalGeometry } from './regionalGeometry.js';

// Stations along OSM relation 6695059. Coordinates are relative to its bounds.
// Interpolate the spine and half-width together so railings, trusses and
// collision all follow the same bends and the flared entrances to the parks.
const plan = [
    [-140, 14, 21],
    [-112, 11, 12],
    [-76, 5, 7],
    [-48, 0, 7],
    [-18, -14, 10.6],
    [14, -25, 6.4],
    [46, -32, 6.6],
    [70, -33, 11.6],
    [98, -29, 7],
    [122, -23, 8],
    [140, -17, 12]
];
const piers = [-76, -18, 70];
const sides = [-1, 1];
export function tabiatSection(x = 0) {
    let i = 0;
    while (i < plan.length - 2 && x > plan[i + 1][0]) i++;
    const a = plan[Math.max(0, i - 1)],
        b = plan[i],
        c = plan[i + 1],
        d = plan[Math.min(i + 2, plan.length - 1)];
    const dx = c[0] - b[0],
        t = Math.max(0, Math.min(1, (x - b[0]) / dx));
    const curve = (j = 0) =>
        b[j] +
        (c[j] - b[j]) * t * t * (3 - 2 * t) +
        dx *
            t *
            (1 - t) *
            (((1 - t) * (c[j] - a[j])) / (c[0] - a[0]) -
                (t * (d[j] - b[j])) / (d[0] - b[0]));
    return {
        z: curve(1),
        w: curve(2),
        y: 34.87 + 1.05 * Math.cos((x * Math.PI) / 280)
    };
}

// Height of the third-level terraces, including the shallow ramps at each end.
function overlook(x = 0) {
    const dist = Math.min(Math.abs(x + 18), Math.abs(x - 70));
    return Math.max(0, Math.min(4.1, (29 - dist) * 0.26));
}
export function tabiatContains(x = 0, y = 0, z = 0) {
    if (Math.abs(x) > 140 || y > 42 || y < -16) return false;
    const q = tabiatSection(x);
    if (
        y >= q.y - 8.5 &&
        y <= q.y + overlook(x) + 1.4 &&
        Math.abs(z - q.z) < q.w + 0.6
    )
        return true;
    for (const p of piers) {
        const dz = z - tabiatSection(p).z;
        const spread = Math.max(0, (y - 4) / 24);
        if (
            y < 29 &&
            Math.abs(x - p) < 2.6 + spread * 17 &&
            Math.abs(dz) < 2.6 + spread * 8
        )
            return true;
    }
    return false;
}

export function createTabiatGeometry() {
    const b = new Batch(),
        steel = 0x789888,
        light = 0xaac0a6,
        dark = 0x435f5b,
        wood = 0xb68152;
    const point = (x = 0, k = 0, h = 0) => {
        const { y, z, w } = tabiatSection(x);
        return [x, y + h, z + k * w];
    };
    for (let i = 0; i < 80; i++) {
        const x = i * 3.5 - 140,
            u = x + 3.5;
        const deck = (lo = 0, hi = 0, h = 0, end = h, color = wood) => {
            b.quad(
                point(x, lo, h),
                point(u, lo, end),
                point(u, hi, end),
                point(x, hi, h),
                color
            );
        };
        deck(-0.87, 0.87, -7, -7, 0x966742);
        deck(-1, 1, 0, 0, i % 2 ? 0xc69762 : 0xcfa371);
        const h = overlook(x),
            k = overlook(u);
        if (h + k > 0) {
            deck(-0.53, 0.53, h, k, 0xe3b47a);
            for (const s of sides) {
                b.bar(
                    point(x, s * 0.53, h),
                    point(u, s * 0.53, k),
                    0.52,
                    steel
                );
                b.bar(
                    point(x, s * 0.53, h + 1.1),
                    point(u, s * 0.53, k + 1.1),
                    0.14,
                    light
                );
                b.bar(
                    point(x, s * 0.53, h + 1.1),
                    point(x, s * 0.53, 0),
                    0.16,
                    dark
                );
                if (i % 2 && h > 2)
                    b.bar(
                        point(x, s * 0.53, h),
                        point(u, s * 0.53, 0),
                        0.3,
                        steel
                    );
            }
        }
        for (const s of sides) {
            const top = (v = 0) => point(v, s, -0.18),
                bottom = (v = 0) => point(v, s * 0.87, -7.35);
            b.bar(top(x), top(u), 0.88, steel);
            b.bar(bottom(x), bottom(u), 1.04, dark);
            b.bar(point(x, s, 1.18), point(u, s, 1.18), 0.18, light);
            b.bar(point(x, s, 0.51), point(u, s, 0.51), 0.09, dark);
            b.bar(top(x), point(x, s, 1.18), 0.15, dark);
            b.bar(
                point(x, s * 0.87, -5.9),
                point(u, s * 0.87, -5.9),
                0.17,
                light
            );
            if (i % 2 === 0) {
                b.bar(bottom(x), top(x + 7), 0.61, steel);
                b.bar(top(x), bottom(x + 7), 0.46, light);
                if (s === 1)
                    b.bar(bottom(x), point(x, -0.87, -7.35), 0.36, steel);
            }
            // Alternating planting pockets and benches keep the centre path open.
            if (i % 4 === 1 && Math.abs(x) < 127) {
                const [px, y, pz] = point(x, 0.76 * s);
                b.box(px, y, pz, 2.7, 0.58, 1.1, 0x805939);
                b.box(px, y + 0.58, pz, 2.49, 0.34, 0.96, 0x597c3e);
                if (i % 12 === 1) {
                    b.column(px, y + 0.88, pz, 0.1, 1.8, 0x655240, 6);
                    b.revolve(
                        px,
                        pz,
                        [
                            [0.28, y + 1.8],
                            [1.22, y + 2.6],
                            [0.76, y + 3.65],
                            [0, y + 4.1]
                        ],
                        0x557438,
                        7
                    );
                }
            }
        }
    }
    for (const p of piers) {
        const { z } = tabiatSection(p);
        b.column(p, -16, z, 2.65, 18, 0xa69e8c, 12);
        for (const s of sides)
            for (const k of sides) {
                const root = [p + s * 0.93, 1, z + k * 0.95],
                    fork = [p + s * 4.8, 13, z + k * 3.1];
                b.bar(root, fork, 2.32, steel);
                b.bar(fork, point(p + s * 17, k * 0.87, -7.32), 1.75, steel);
                b.bar(fork, point(p + s * 5, k * 0.87, -7.32), 1.32, light);
                b.bar(root, point(p + s * 1.6, k * 0.56, -7.32), 1.16, dark);
                b.bar(fork, point(p - s * 5, k * 0.87, -7.32), 0.62, steel);
            }
    }
    return regionalGeometry(b);
}
