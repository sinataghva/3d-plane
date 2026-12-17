/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const stone = 0xd6c6ab,
    trim = 0xf0dfbb,
    slate = 0x46576a,
    lead = 0x617383,
    glass = 0x293f5d,
    gold = 0xe6b351;
const sides = [-1, 1],
    tau = 2 * Math.PI;
const buttresses = [-10, -4, 2, 8, 14];

/** @param {Batch} mid @param {Batch} near @param {number[]} a @param {number[]} b */
function lancet(mid, near, a, b) {
    const p = (/** @type {number} */ u, /** @type {number} */ h) => [
        a[0] + u * (b[0] - a[0]),
        h,
        a[1] + u * (b[1] - a[1])
    ];
    mid.quad(p(0.1, 9), p(0.9, 9), p(0.9, 21), p(0.1, 21), glass);
    mid.triangle(p(0.1, 21), p(0.9, 21), p(0.5, 24.8), glass);
    for (const k of [0.1, 0.9]) near.bar(p(k, 21), p(0.5, 24.8), 0.25, trim);
    for (const k of [0.3, 0.5, 0.7])
        near.bar(p(k, 9), p(k, k === 0.5 ? 24.55 : 22.64), 0.23, stone);
    for (const h of [11, 14, 17, 20])
        near.bar(p(0.1, h), p(0.9, h), 0.12, lead);
    mid.quad(p(0.22, 2), p(0.78, 2), p(0.78, 5), p(0.22, 5), glass);
    mid.triangle(p(0.22, 5), p(0.78, 5), p(0.5, 7), glass);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function chapelle(base, mid, near) {
    // Four bays on each side and a seven-sided sanctuary. The west portal
    // and rose window are at the negative end of the long axis.
    base.box(2, -3, 1, 24, 29, 12.6, stone);
    base.block(
        { x: 2, z: 1, w: 24, d: 13.6, angle: 0 },
        26,
        9.3,
        slate,
        24,
        0.24
    );
    const apse = Array.from({ length: 8 }, (_, i) => [
        14 + 7.86 * Math.sin((i * Math.PI) / 7),
        1 + 6.32 * Math.cos((i * Math.PI) / 7)
    ]);
    for (let i = 1; i < apse.length; i++) {
        const a = apse[i - 1],
            b = apse[i];
        base.quad(
            [a[0], -3, a[1]],
            [b[0], -3, b[1]],
            [b[0], 26, b[1]],
            [a[0], 26, a[1]],
            stone
        );
        base.triangle([a[0], 26, a[1]], [b[0], 26, b[1]], [14, 35.3, 1], slate);
        const outer = (/** @type {number[]} */ p) => [
            14 + 1.027 * (p[0] - 14),
            1 + 1.027 * (p[1] - 1)
        ];
        lancet(mid, near, outer(a), outer(b));
        if (i < 7) mid.column(b[0], -2, b[1], 0.72, 29, trim, 6);
        near.bar([a[0], 26, a[1]], [14, 35.3, 1], 0.33, lead);
    }
    for (const s of sides) {
        const z = 1 + 6.46 * s;
        for (const x of buttresses) {
            base.box(x, -2, z + s * 0.55, 1.35, 27.7, 2.44, stone);
            mid.block(
                { x, z: z + s * 0.55, w: 1.55, d: 2.6, angle: 0 },
                25.7,
                3.8,
                trim,
                0.18,
                0.16
            );
            mid.box(x, 8, z + s * 0.55, 1.55, 0.55, 2.85, trim);
            if (x < 14) lancet(mid, near, [x, z], [x + 6, z]);
        }
        mid.box(2, 25.6, z, 25, 0.61, 0.8, trim);
        mid.box(2, 8, z, 25, 0.53, 0.8, trim);
        for (let i = -9; i < 14; i += 2)
            near.box(i, 26.1, z, 0.28, 0.84, 0.35, trim);
    }
    base.box(-13.5, -3, 1, 7, 29, 12.65, stone);
    base.block(
        { x: -13.5, z: 1, w: 7, d: 13.6, angle: 0 },
        26,
        9.3,
        slate,
        7,
        0.2
    );
    base.triangle(
        [-17.08, 26, -5.7],
        [-17.08, 26, 7.7],
        [-17.08, 35.3, 1],
        stone
    );
    for (const s of sides) {
        base.column(-15.6, -2, 1 + s * 6.43, 1.61, 30, stone, 8);
        base.revolve(
            -15.6,
            1 + s * 6.43,
            [
                [1.83, 28],
                [0.98, 31],
                [0.05, 35.9]
            ],
            slate,
            8
        );
        mid.bar([-17.1, 26, 1 + s * 6.8], [-17.1, 35.6, 1], 0.58, trim);
        mid.box(-17.09, 1, 1 + s * 2.15, 0.22, 6, 3.5, 0x4a3830);
    }
    const rose = (/** @type {number} */ a, /** @type {number} */ r) => [
        -17.16,
        18.3 + r * Math.cos(a),
        1 + r * Math.sin(a)
    ];
    for (let i = 0; i < 16; i++) {
        const a = (i * tau) / 16,
            b = ((i + 1) * tau) / 16;
        mid.triangle(
            rose(0, 0),
            rose(a, 4.87),
            rose(b, 4.87),
            i % 2 ? glass : 0x455375
        );
        mid.quad(
            rose(a, 4.87),
            rose(b, 4.87),
            rose(b, 5.25),
            rose(a, 5.25),
            trim
        );
        near.bar(rose(a, 0.68), rose(a, 4.87), 0.16, trim);
        near.bar(rose(a, 3.69), rose(b, 3.69), 0.18, trim);
    }
    mid.box(-17.37, 8.2, 1, 2.1, 1, 12.65, trim);
    // Octagonal belfry and crocketed lead spire.
    base.revolve(
        0,
        1,
        [
            [3.47, 30],
            [2.4, 38],
            [2.8, 39],
            [2.09, 40],
            [1.98, 46],
            [2.42, 47],
            [1.71, 49],
            [0.15, 73]
        ],
        slate,
        8
    );
    for (let i = 0; i < 8; i++) {
        const c = Math.cos((tau * i) / 8),
            s = Math.sin((tau * i) / 8);
        mid.column(2.26 * c, 38.8, 1 + 2.26 * s, 0.25, 8.25, lead, 6);
        mid.revolve(
            2.26 * c,
            1 + 2.26 * s,
            [
                [0.39, 47],
                [0.04, 52.4]
            ],
            lead,
            6
        );
        near.bar(
            [1.74 * c, 49, 1 + 1.74 * s],
            [0.14 * c, 73, 1 + 0.14 * s],
            0.18,
            0x8e999b
        );
    }
    mid.bar([-16.9, 35.42, 1], [14, 35.42, 1], 0.36, gold);
    for (let y = 51; y <= 69; y += 3)
        near.column(0, y, 1, 1.81 - 0.065 * (y - 49), 0.22, lead, 8);
    base.column(0, 72.7, 1, 0.13, 2.3, gold);
    mid.box(0, 74.1, 1, 1.45, 0.21, 0.21, gold);
}

/** @param {number} x @param {number} y @param {number} z */
export function chapelContains(x, y, z) {
    const r = Math.hypot(x, z - 1);
    if (
        y > 30 &&
        r < (y <= 49 ? 2.82 : Math.max(0.18, 1.76 - 0.066 * (y - 49)))
    )
        return true;
    if (Math.hypot(x + 15.6, Math.abs(z - 1) - 6.43) < 1.65 && y < 35.9)
        return true;
    const d = Math.hypot(Math.max(0, x - 14) * 0.82, z - 1);
    return x >= -17.5 && d <= (y < 26 ? 8.2 : (6.8 * (35.4 - y)) / 9.4);
}
