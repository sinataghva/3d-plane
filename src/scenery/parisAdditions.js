/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const stone = 0xdecdb4,
    ivory = 0xf5ebd7,
    glass = 0x394e61,
    zinc = 0x646e7a,
    steel = 0xadb8ba,
    tau = 2 * Math.PI;
const sides = [-1, 1];
/** @param {number} radius @param {number} h @param {number} n @param {number} [phase] */
function ring(radius, h, n, phase = 0) {
    return Array.from({ length: n + 1 }, (_, i) => [
        radius * Math.cos(phase + (i * tau) / n),
        h,
        radius * Math.sin(phase + (i * tau) / n)
    ]);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function accor(base, mid, near) {
    const lower = ring(99, 1, 8, Math.PI / 8),
        upper = ring(75, 26, 8, Math.PI / 8);
    base.strip(ring(99, -5, 8, Math.PI / 8), lower, glass);
    base.strip(lower, upper, 0x537238);
    base.strip(upper, ring(75, 33, 8, Math.PI / 8), 0x46607a);

    base.box(0, -4, -106, 99, 15, 51, 0xb9b6a8);
    base.box(0, 11, -108, 101, 1, 50, steel);
    mid.box(0, 2, -131.6, 96, 7.8, 0.4, glass);
    for (let i = 0; i < 8; i++) {
        const a = upper[i],
            b = upper[i + 1];
        mid.bar(a, b, 1.4, ivory);
        mid.bar([a[0], 33, a[2]], [b[0], 33, b[2]], 2.3, steel);
        mid.bar(lower[i], a, 3.8, ivory);
        for (let j = 0; j < 14; j++) {
            const t = j / 14,
                x = a[0] + t * (b[0] - a[0]),
                z = a[2] + t * (b[2] - a[2]);
            near.box(x, 26, z, 0.45, 7, 0.45, steel);
        }
        // Triangular roof sectors fill the corners of the octagon.
        base.triangle(
            [0, 33.3, 0],
            [a[0], 33.3, a[2]],
            [b[0], 33.3, b[2]],
            0x747676
        );
    }
    for (let j = 0; j < 8; j++) {
        const angle = ((j + 0.5) * tau) / 8 + Math.PI / 8;
        const p = (r = 0, h = 0) => [
            Math.cos(angle) * r,
            h,
            Math.sin(angle) * r
        ];
        mid.bar(p(92, 1), p(69.7, 26), 3.7, steel);
        for (let k = 0; k < 14; k++)
            near.bar(
                p(92 - k * 1.6, 1.3 + k * 1.78),
                p(90.4 - k * 1.6, 3.08 + k * 1.78),
                1.6,
                0x596572
            );
    }
    for (let i = -5; i <= 5; i++) {
        const x = i * 10;
        near.box(x, 1, -132, 1.1, 10, 1.4, ivory);
        if (i % 2) continue;
        for (let j = -3; j <= 3; j++) {
            if (Math.abs(x) + Math.abs(18 * j) > 78) continue;
            mid.box(x, 33.3, j * 18, 6, 0.8, 4, 0x485968);
            near.box(x, 34.1, j * 18, 5, 0.24, 3.4, 0x9caeb7);
        }
    }
    for (const s of sides) {
        base.box(s * 39, -3, -69, 14, 39, 14, 0x465b6b);
        mid.box(s * 39, 36, -69, 15, 1, 15, steel);
        for (let i = 0; i < 4; i++)
            near.box(s * 39, 12 + i * 5, -69, 14.4, 0.34, 14.4, steel);
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function radio(base, mid, near) {
    const n = 96;
    for (const radius of [58, 75]) {
        base.strip(ring(radius, -4, n), ring(radius, 25, n), glass);
        for (let j = 0; j <= 7; j++) {
            const r = radius === 75 ? 75.4 : 57.6;
            mid.strip(
                ring(r, 3.48 * j, n),
                ring(r, 3.48 * j + 1.23, n),
                0xcad3d5
            );
        }
        for (const [x, , z] of ring(radius, 0, 192).slice(1))
            near.box(x, 0, z, 0.35, 25, 0.35, steel);
    }
    base.strip(ring(58, 25, n), ring(75, 25, n), steel);
    mid.strip(ring(61, 25.14, n), ring(72, 25.14, n), 0x747979);
    for (const [x, , z] of ring(66, 0, 32).slice(1))
        near.box(x, 25.16, z, 3.3, 1.1, 3.3, 0xc0c4bd);
    base.revolve(
        0,
        0,
        [
            [25, -4],
            [25, 26],
            [0, 26]
        ],
        0xbeb9ac,
        48
    );
    mid.revolve(
        0,
        0,
        [
            [22, 26],
            [22, 27],
            [0, 27]
        ],
        0x78909a,
        48
    );
    for (const angle of [-1.34, -0.32, 1.62, 2.77, -2.36]) {
        base.block(
            {
                x: 41 * Math.cos(angle),
                z: 41 * Math.sin(angle),
                angle,
                w: 36,
                d: 8
            },
            -3,
            24,
            0xb0a595
        );
    }
    const slab = { x: -19, z: -17, angle: 0.76, w: 42, d: 17 };
    base.block(slab, 0, 67, glass);
    for (let y = 25; y < 67; y += 3.5)
        mid.block({ ...slab, w: 42.6, d: 17.65 }, y, 1.35, 0xd1dad9);
    for (const x of [-20, 20])
        mid.block(
            { ...slab, x: -19 + 0.725 * x, z: -17 + 0.689 * x, w: 2.4, d: 18 },
            19,
            48.6,
            ivory
        );
    base.block({ ...slab, w: 43, d: 18 }, 67, 1, steel);
    near.block({ ...slab, w: 34, d: 12 }, 68, 0.8, zinc);
    for (const i of [-1, 0, 1])
        near.box(-19 + 8 * i, 68.8, -17 + 8 * i, 5, 1.7, 5, steel);
    base.revolve(
        47,
        15,
        [
            [22, -3, 20],
            [22, 19, 20],
            [17, 24, 17],
            [2, 28, 2],
            [0, 28]
        ],
        0xd7dbe0,
        12
    );
    base.block({ x: 27, z: 47, w: 40, d: 30, angle: -0.52 }, -3, 18, 0x88816e);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function tokyo(base, mid, near) {
    base.box(0, -5, -38, 55, 18, 14, stone);
    mid.box(0, 13, -38, 53, 0.54, 12, zinc);
    for (const s of sides) {
        const x = s * 52;
        base.box(x, -6, -23, 46, 21, 55, stone);
        base.box(x, -6, 16, 46, 20, 30, stone);
        base.revolve(
            x,
            29,
            [
                [23, -5, 17],
                [23, 14, 17],
                [0, 14]
            ],
            stone,
            32
        );
        base.box(s * 64, -6, 37, 24, 20.1, 18, stone);
        base.box(s * 24, -5, -17, 10, 19, 32, stone);
        mid.box(x, 15, -23, 44, 0.53, 52, 0xa49e90);
        for (const u of [-12, 9]) {
            const a = x + u;
            mid.box(a, 14, -4, 15, 2, 76, ivory);
            for (const sign of sides) {
                const edge = a + sign * 6.5;
                mid.quad(
                    [edge, 16, -41],
                    [edge, 16, 33],
                    [a, 19, 33],
                    [a, 19, -41],
                    0x92a6ae
                );
                for (let z = -41; z <= 33; z += 4.1)
                    near.bar([edge, 16, z], [a, 19, z], 0.28, ivory);
            }
            mid.bar([a, 19, -41], [a, 19, 33], 0.6, ivory);
        }
        base.box(s * 25, 1, 15, 9, 1, 34, ivory);
        base.box(s * 25, 12.5, 15, 9, 1.4, 34, stone);
        for (let j = 0; j < 8; j++) {
            mid.column(22 * s, 2, 1 + 4.2 * j, 0.94, 10.5, ivory, 10);
            near.box(28.96 * s, 3, 1 + 4.2 * j, 0.2, 8.4, 2.7, glass);
        }
        for (let i = 0; i < 10; i++)
            mid.box(
                s * (13 + 0.76 * i),
                -1,
                15,
                0.78,
                1.14 + i * 0.2,
                31,
                stone
            );
        for (let i = 0; i < 15; i++) {
            const t = (i * Math.PI) / 14;
            const a = x + 23.1 * Math.cos(t),
                b = 29 + 17.1 * Math.sin(t);
            mid.block(
                {
                    x: a,
                    z: b,
                    w: 0.56,
                    d: 2.55,
                    angle: Math.atan2(23 * Math.sin(t), 17 * Math.cos(t))
                },
                3,
                8.5,
                glass
            );
            near.column(a, 11.5, b, 0.69, 0.27, ivory);
        }
        for (const h of [2.4, 12.3, 14])
            mid.revolve(
                x,
                29,
                [
                    [23.35, h, 17.35],
                    [23.35, h + 0.41, 17.35]
                ],
                ivory,
                32
            );
        mid.box(s * 75, 3, -15, 0.3, 9, 57, glass);
        for (let j = 0; j <= 16; j++)
            near.box(s * 75, 1, -44 + 3.65 * j, 0.88, 12, 0.66, ivory);
    }
    for (let j = 0; j < 12; j++)
        mid.column(-17.6 + j * 3.2, 0, -29, 0.82, 11.8, ivory, 10);
    base.box(0, 11.8, -29, 39, 1.1, 5, ivory);
    for (let j = 0; j < 10; j++)
        mid.box(0, -3, -17 - j, 36, 3.4 + 0.22 * j, 1.04, stone);
}

const wings = [
    [-0.1, -40, 62, 12],
    [-20, -9, 16, 50],
    [15, -9, 20, 50],
    [-0.5, 26, 49, 20],
    [-6, 41, 36, 10]
];
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function chappe(base, mid, near) {
    for (const [x, z, w, d] of wings) {
        base.box(x, -4, z, w, 22, d, stone);
        base.block(
            { x, z, w: w + 0.6, d: d + 0.6, angle: 0 },
            18,
            4,
            zinc,
            w - 4,
            d - 4
        );
        mid.box(x, 17.4, z, w + 0.74, 0.65, d + 0.74, ivory);
        const horizontal = w > d,
            l = horizontal ? w : d;
        for (let u = -l / 2 + 2; u < l / 2; u += 3.5)
            for (const s of sides) {
                const a = horizontal ? x + u : x + (s * w) / 2,
                    b = horizontal ? z + (s * d) / 2 : z + u;
                for (let j = 0; j < 5; j++)
                    mid.box(
                        a,
                        1 + 3.45 * j,
                        b,
                        horizontal ? 1.56 : 0.22,
                        2.14,
                        horizontal ? 0.22 : 1.56,
                        glass
                    );
                near.box(
                    horizontal ? a : a - s * 0.8,
                    18,
                    horizontal ? b - s * 0.8 : b,
                    1.9,
                    2.5,
                    1.9,
                    ivory
                );
                near.box(
                    horizontal ? a : a + s * 0.18,
                    18.3,
                    horizontal ? b + s * 0.18 : b,
                    horizontal ? 1.2 : 0.12,
                    1.7,
                    horizontal ? 0.12 : 1.2,
                    glass
                );
            }
    }
    base.box(0, 0, 20, 10.18, 31, 10, 0xcdb393);
    for (const y of [17, 22, 28.6, 30.4])
        mid.box(0, y, 20, 10.8, 0.58, 10.8, ivory);
    for (const s of sides) {
        mid.box(s * 4.4, 0, 14.98, 0.91, 29, 0.54, stone);
        for (const h of [23, 26]) {
            mid.box(s * 1.6, h, 14.95, 0.76, 1.7, 0.18, glass);
            mid.box(s * 5.1, h, 20, 0.17, 1.7, 1.4, glass);
        }
        for (let i = -5; i <= 5; i++)
            near.box(i * 0.92, 31, 20 + s * 4.8, 0.18, 1.18, 0.18, ivory);
        near.box(0, 32.18, 20 + s * 4.8, 10, 0.21, 0.38, ivory);
    }
    for (let y = 6; y < 22; y += 4)
        for (const x of [-1.7, 0, 1.7])
            mid.box(x, y, 14.94, 1.18, 2.6, 0.2, glass);
    mid.box(0, 0, 14.89, 3.9, 5, 0.32, 0x433833);
    base.revolve(
        0,
        20,
        [
            [3.7, 31],
            [3.7, 34],
            [4, 34],
            [2.5, 35],
            [0, 35]
        ],
        stone,
        8
    );
    mid.revolve(
        0,
        20,
        [
            [3.77, 32],
            [3.77, 33.5]
        ],
        glass,
        8
    );
    for (const [x, , z] of ring(3.76, 0, 8).slice(1))
        near.column(x, 31.8, 20 + z, 0.22, 2.2, ivory, 6);
    mid.column(0, 35, 20, 0.105, 6, steel, 6);
}

/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function additionContains(id, x, y, z) {
    const u = Math.abs(x),
        v = Math.abs(z);
    if (y < -6) return undefined;
    switch (id) {
        case 'chappe':
            return (
                (u < 5.3 && Math.abs(z - 20) < 5.3 && y <= 35) ||
                (y <= 22 &&
                    wings.some(
                        ([a, b, w, d]) =>
                            Math.abs(x - a) <= w / 2 && Math.abs(z - b) <= d / 2
                    ))
            );
        case 'tokyo':
            return (
                (u >= 29 && u <= 76 && z >= -51 && z <= 46 && y <= 19) ||
                (y <= 14 &&
                    ((u < 29 && Math.abs(z + 38) <= 7) ||
                        (u >= 19 && u < 29 && z >= -33 && z < 32)))
            );
        case 'accor':
            return (
                (y <= 12 && u < 51 && Math.abs(z + 106) < 26) ||
                (y <= 37 && Math.abs(u - 39) < 7 && Math.abs(z + 69) < 7) ||
                (y <= 34 &&
                    Math.max(u, v, (u + v) * Math.SQRT1_2) <
                        92 - 0.88 * Math.min(26, Math.max(0, y)))
            );
        case 'radio': {
            const r = Math.hypot(x, z);
            return (
                (y <= 26 && ((r >= 58 && r <= 75) || r <= 25)) ||
                (y <= 69 &&
                    Math.abs(0.725 * (x + 19) + 0.689 * (z + 17)) < 21.5 &&
                    Math.abs(0.725 * (z + 17) - 0.689 * (x + 19)) < 9) ||
                (y <= 26 && Math.hypot(x - 47, z - 15) < 22) ||
                (y <= 15 && Math.hypot(x - 27, z - 47) < 18)
            );
        }
    }
}
