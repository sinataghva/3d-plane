/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */

// Local metres along the Chaillot axis. OSM w79738429 and w79738439
// describe the long basin and its semicircular apron. A single level for
// the pool avoids inheriting the coarse terrain's slope towards the Seine.
const water = -25.6;
const edges = [
    93, 103, 116, 124, 134, 144, 150, 158, 174, 192, 212, 230, 247, 261, 268
];
const levels = [
    -4.7, -6, -8, -10, -12, -14, -15.6, -17.8, -19.8, -22, -24, -25, -25.3,
    -27.9, -30
];
const sides = [-1, 1];
const stone = 0xe6d7b8,
    trim = 0xf5ebd2,
    wall = 0xc4b49b,
    rose = 0xac7774,
    grass = 0x809253,
    hedge = 0x4c6038,
    basin = 0x52847a,
    foam = 0xd4eae2;

/** @param {number} z */
function avenue(z) {
    for (let i = 1; i < edges.length; i++) {
        if (z <= edges[i])
            return (
                levels[i - 1] +
                ((levels[i] - levels[i - 1]) * (z - edges[i - 1])) /
                    (edges[i] - edges[i - 1])
            );
    }
    return levels[levels.length - 1];
}

/** @param {number} x @param {number} z */
function grade(x, z) {
    const y = avenue(z);
    if (z < 150 || x >= 31) return y;
    const r = Math.hypot(x, Math.max(0, z - 247));
    const pool = water + Math.max(0, Math.min(1, (r - 12.5) / 1.5)) * 0.35;
    const lawn = pool + (y - pool) * Math.min(1, Math.max(0, (r - 14) / 17));
    const blend = Math.min(1, (z - 150) / 8, (268 - z) / 7);
    return y + (lawn - y) * blend;
}

// Keep the sloping infill below the stepped head and the radial lip.
/** @param {number} x @param {number} z */
function apron(x, z) {
    if (z >= 247 && Math.hypot(x, z - 247) < 16.5) return water - 0.45;
    if (z >= 124 && z < 158 && x <= 5)
        return Math.min(avenue(z), -10 - (z - 124) * 0.5);
    return grade(x, z);
}

/** @param {{x:number,z:number,yaw:number}} site @param {number} base */
export function createTrocadero(site, base) {
    const c = Math.cos(site.yaw),
        s = Math.sin(site.yaw);
    const mask = [
        [-44, 93],
        [44, 93],
        [44, 268],
        [-44, 268]
    ].map(([x, z]) => [site.x + c * x + s * z, site.z - s * x + c * z]);
    // Use the identical frame for the cut, ground contact and baked paths.
    return {
        mask,
        pools: new Set([
            'w79738425-0',
            'w79738429-0',
            'w79738437-0',
            'w79738438-0',
            'w79738439-0',
            'w79738442-0'
        ]),
        /** @param {number} x @param {number} z */
        height(x, z) {
            const dx = x - site.x,
                dz = z - site.z;
            if (Math.abs(dx) > 260 || Math.abs(dz) > 260) return undefined;
            const u = Math.abs(dx * c - dz * s),
                v = dx * s + dz * c;
            if (u > 44 || v < 93 || v > 268) return undefined;
            // The head of the fountain is built as a series of level pools.
            if (u <= 5 && v >= 125.8 && v < 156.6)
                return base - 10 - 2.21 * Math.floor((v - 125.8) / 4.4);
            if (u <= 27 && v >= 126 && v < 144) return base - 9.38;
            if (u <= 27.5 && v >= 144 && v < 157.15)
                return base - 10.7 - 1.56 * Math.floor((v - 143.65) / 2.7);
            if (v >= 247 && Math.hypot(u, v - 247) <= 20)
                return (
                    base + water + (Math.hypot(u, v - 247) > 12.5 ? 0.45 : 0)
                );
            return base + grade(u, v);
        }
    };
}

/** @param {Batch} base @param {Batch} mid @param {Ground} ground */
function promenades(base, mid, ground) {
    for (const s of sides) {
        // The level pool is inset between two sloping lawns. The aprons
        // narrow towards the curved lip at the Pont d'Iéna end.
        const xs = [0, 5, 10, 12.5, 14, 16, 19, 23, 27, 31, 31.65, 43.2, 44];
        const zs = [
            ...edges.slice(0, -2),
            249,
            251,
            253,
            255,
            257,
            259,
            260,
            261,
            263,
            266,
            268
        ];
        for (let i = 1; i < zs.length; i++) {
            const a = zs[i - 1],
                b = zs[i];
            for (let j = 1; j < xs.length; j++) {
                const x = xs[j - 1],
                    u = xs[j];
                if (a >= 158 && b <= 247 && u <= 12.5) continue;
                const c =
                    x >= 43.2 || x === 31
                        ? stone
                        : x > 31 || (a >= 103 && b <= 116)
                          ? rose
                          : a < 124
                            ? 0xc1ac9c
                            : a < 158
                              ? wall
                              : grass;
                base.quad(
                    [s * x, apron(x, a), a],
                    [s * u, apron(u, a), a],
                    [s * u, apron(u, b), b],
                    [s * x, apron(x, b), b],
                    c
                );
            }
        }
        // Retaining walls, high paths and clipped hedges follow the hill
        // along either flank and meet the pavement at the far end.
        const rows = Array.from({ length: 36 }, (_, i) => {
            const z = 93 + i * 5,
                y = avenue(z),
                outside = ground(s * 54, z);
            const h =
                Math.max(y + 0.45, outside + 0.65) *
                    (1 - Math.max(0, (z - 248) / 20)) +
                y * Math.max(0, (z - 248) / 20);
            const edge = ground(s * 44.1, z);
            return [
                [s * 43.85, y - 0.16, z],
                [s * 43.85, h, z],
                [s * 45, h, z],
                [s * 45, h + 0.85, z],
                [s * 46.3, h + 0.85, z],
                [s * 46.3, h, z],
                [s * 52, h, z],
                [s * 52, h + 0.96, z],
                [s * 54, h + 0.96, z],
                [s * 54, outside - 2, z],
                [s * 44, Math.min(edge, y) - 2, z]
            ];
        });
        for (let i = 1; i < rows.length; i++) {
            const a = rows[i - 1],
                b = rows[i];
            const colors = [
                wall,
                trim,
                hedge,
                hedge,
                hedge,
                stone,
                hedge,
                hedge,
                hedge,
                wall
            ];
            for (let j = 0; j < colors.length; j++)
                base.quad(a[j], a[j + 1], b[j + 1], b[j], colors[j]);
            base.quad(a[0], b[0], b[10], a[10], wall);
            mid.bar(a[1], b[1], 0.38, trim);
        }
        for (const row of [rows[0], rows[rows.length - 1]])
            base.quad(row[0], row[1], row[8], row[9], wall);
        for (let i = 0; i < 17; i++) {
            const z = 122 + 8 * i,
                h = avenue(z);
            mid.box(s * 31.15, h - 0.5, z, 0.36, 0.91, 0.36, 0x676455);
        }
    }
    base.box(0, -36, 267.95, 88, 6, 0.1, wall);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function pools(base, mid, near) {
    // A flat sheet and a half-disc share the same waterline. The rim
    // returns around the end of the fountain as a second concentric arc.
    base.quad(
        [-12.55, water, 157.9],
        [12.55, water, 157.9],
        [12.55, water, 247],
        [-12.55, water, 247],
        basin
    );
    const lip = (/** @type {number} */ angle) =>
        [
            [0, 0],
            [12.5, 0],
            [12.5, 0.72],
            [13.7, 0.72],
            [13.7, 0.38],
            [17, 0.38],
            [17, 0.52],
            [20, 0.52],
            [20, -5.2]
        ].map(([r, h]) => [
            r * Math.cos(angle),
            water + h,
            247 + r * Math.sin(angle)
        ]);
    let row = lip(0);
    for (let i = 1; i <= 32; i++) {
        const next = lip((i * Math.PI) / 32);
        base.triangle(row[0], row[1], next[1], basin);
        for (let j = 1; j < row.length - 1; j++)
            base.quad(
                row[j],
                row[j + 1],
                next[j + 1],
                next[j],
                j === 4 ? grass : j === 6 ? 0x83b1a1 : stone
            );
        row = next;
    }
    for (const s of sides) {
        base.box(s * 13.1, water - 1, 202.5, 1.2, 1.72, 89, stone);
        base.box(s * 22.2, water - 0.7, 245.5, 17.4, 0.99, 3, stone);
        mid.box(s * 26, water + 0.29, 245.5, 3.8, 0.85, 3.4, wall);
        mid.box(s * 26, water + 1.14, 245.5, 3, 0.65, 2.6, trim);
        mid.box(s * 12.62, water + 0.72, 202.5, 0.33, 0.13, 89, trim);
        // The fountain head steps down from the two small square basins.
        base.box(s * 16, -19, 135, 22, 9, 18, wall);
        base.box(s * 16, -10, 135, 22, 0.55, 18, trim);
        base.box(s * 16, -9.45, 135, 19, 0.07, 15, 0x87a58b);
        base.box(s * 16, -9.38, 135, 6, 0.65, 6, stone);
        mid.column(s * 16, -8.73, 135, 1.2, 1.5, trim);
        for (let i = 0; i < 5; i++) {
            const z = 145 + i * 2.7,
                h = -10.7 - i * 1.56;
            base.box(s * 16, h - 5, z, 23, 5, 2.7, stone);
            mid.box(s * 16, h, z, 20, 0.06, 2.1, 0x719380);
        }
        // Nozzles line each coping. Each stream describes a gravity arc.
        for (let i = 0; i < 12; i++) {
            const z = 165 + i * 7;
            mid.box(s * 12.17, water - 0.1, z, 1.7, 1.55, 1.45, 0x6a695d);
            mid.column(s * 11.7, water + 1.45, z, 0.34, 0.44, 0x8b826c, 6);
            const height = 3.8 + 4.1 * Math.sin((i * Math.PI) / 11);
            let prev = [s * 11.7, water + 1.8, z];
            for (let k = 1; k <= 8; k++) {
                const t = k / 8,
                    next = [
                        s * (11.7 - 8 * t),
                        water + 1.8 * (1 - t) + height * 4 * t * (1 - t),
                        z + 0.6 * t
                    ];
                mid.bar(prev, next, 0.18 + 0.19 * t, foam);
                prev = next;
            }
            near.revolve(
                s * 3.7,
                z + 0.6,
                [
                    [1.55, water + 0.04, 0.81],
                    [0.5, water + 0.23],
                    [0, water + 0.55]
                ],
                0x8db7aa,
                7
            );
        }
    }
    // Broad waterfall at the head of the central pool.
    for (let i = 0; i < 7; i++) {
        const h = -10 - i * 2.21,
            z = 128 + i * 4.4;
        base.box(0, -28, z, 10, h + 28, 4.4, stone);
        mid.box(0, h, z, 8, 0.08, 4.4, 0x76a89d);
        mid.box(0, h - 2.22, z + 2.21, 8, 2.3, 0.14, 0xbadad0);
    }
    for (let i = 0; i < 5; i++) {
        const z = 169 + i * 16,
            h = 8 + (i % 2) * 2.5;
        mid.revolve(
            0,
            z,
            [
                [1.65, water + 0.08],
                [0.47, water + 1.5],
                [0.35, water + h * 0.7],
                [0.68, water + h],
                [0, water + h + 0.7]
            ],
            foam,
            6
        );
        // Broken jets catch the light above the continuous column.
        for (let k = 0; k < 8; k++) {
            const angle = k * 2.4 + i;
            const r = 1 + (k % 3) * 0.48;
            const dx = r * Math.cos(angle),
                dz = r * Math.sin(angle);
            near.bar(
                [dx * 0.44, water + h * 0.8, z + dz * 0.44],
                [dx, water + h * (0.89 + 0.06 * (k % 4)), z + dz],
                0.12,
                0xc0ded9
            );
        }
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
export function warsawFountain(base, mid, near, ground) {
    promenades(base, mid, ground);
    pools(base, mid, near);
}
