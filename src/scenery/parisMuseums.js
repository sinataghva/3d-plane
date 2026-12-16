// The former station and Beaubourg use the same local metres and three
// distance layers as the palace models. The Seine faces -z at Orsay.
// At Beaubourg the escalator faces the piazza on the -x side.
/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const stone = 0xdecdb4,
    trim = 0xf5ebd6,
    shade = 0xb6a48b,
    slate = 0x526372,
    iron = 0x35434a,
    glass = 0x729298,
    gold = 0xf1c36d,
    white = 0xe0e5df;
const sides = [-1, 1],
    tau = 2 * Math.PI;

/** An inset opening with a semicircular fanlight on the Seine façade.
 * @param {Batch} mid @param {Batch} near @param {number} x */
function arcade(mid, near, x) {
    const z = -37.66,
        r = 3.45;
    mid.quad(
        [x - r, 5, z],
        [x + r, 5, z],
        [x + r, 18, z],
        [x - r, 18, z],
        iron
    );
    const rim = (/** @type {number} */ i, /** @type {number} */ radius) => [
        x + radius * Math.cos((i * Math.PI) / 10),
        18 + radius * Math.sin((i * Math.PI) / 10),
        z
    ];
    for (let i = 0; i < 10; i++) {
        mid.triangle([x, 18, z], rim(i, r), rim(i + 1, r), glass);
        near.quad(
            rim(i, r),
            rim(i + 1, r),
            rim(i + 1, r + 0.46),
            rim(i, r + 0.46),
            trim
        );
    }
    for (const s of sides) {
        near.box(x + s * 1.22, 5, z, 0.2, 15.95, 0.32, shade);
        mid.box(x + s * 3.94, 3, z, 0.77, 19.5, 1.1, trim);
    }
    for (const y of [10, 17.8]) near.box(x, y, z, 6.9, 0.34, 0.36, stone);
}

/** @param {Batch} mid @param {Batch} near @param {number} x */
function clock(mid, near, x) {
    const p = (
        /** @type {number} */ a,
        /** @type {number} */ r,
        /** @type {number} */ d = 0
    ) => [x + r * Math.sin(a), 23 + r * Math.cos(a), -39.55 - d];
    for (let i = 0; i < 32; i++) {
        const a = (i * tau) / 32,
            b = ((i + 1) * tau) / 32;
        mid.triangle(p(0, 0), p(a, 3.8), p(b, 3.8), 0xe2dfc9);
        mid.quad(p(a, 3.8), p(b, 3.8), p(b, 4.52), p(a, 4.52), iron);
        near.quad(p(a, 4.52), p(b, 4.52), p(b, 4.76), p(a, 4.76), gold);
    }
    for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        mid.bar(p(a, 2.88, 0.12), p(a, 3.71, 0.12), 0.34, iron);
    }
    for (const [a, r] of [
        [-1.08, 2.14],
        [1.04, 3.08]
    ])
        mid.bar(p(a, -0.42, 0.22), p(a, r, 0.22), 0.45, iron);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function orsay(base, mid, near) {
    // Musée d’Orsay gives 138 × 40 × 32 m for the former train hall.
    base.box(0, -6, 0, 173, 27, 75, stone);
    base.box(-93.5, -5, 8, 14.5, 25, 36, stone);
    base.box(-93.5, 20, 8, 15.5, 1, 37, trim);
    base.block({ x: -93.5, z: 8, w: 15, d: 36, angle: 0 }, 21, 5, slate, 8, 30);
    for (const z of [-6, 0, 6, 12, 18, 24]) {
        for (const y of [5, 11, 16])
            mid.box(-100.86, y, z, 0.29, 3.8, 3.35, iron);
    }
    for (const side of sides) {
        const z = side * 29;
        base.box(0, 21, z, 173, 3.2, 17, stone);
        base.box(0, 23.5, z, 174, 0.85, 18.3, trim);
        base.block(
            { x: 0, z, w: 172, d: 16, angle: 0 },
            24.35,
            4.3,
            slate,
            169,
            10
        );
        mid.box(0, 28.65, z, 166, 0.31, 9.8, 0x82919b);
        for (let i = -9; i <= 9; i++) {
            mid.box(i * 8.6, 25, z + side * 7.1, 2.7, 2.1, 1.2, stone);
            near.box(i * 8.6, 25.15, z + side * 7.77, 1.8, 1.54, 0.18, iron);
        }
        for (const y of [3.7, 22.4])
            mid.box(0, y, side * 37.67, 173, 0.61, 0.8, trim);
        for (const x of [-76, 76]) {
            base.box(x, 19, z, 21, 8.6, 18.3, stone);
            base.block(
                { x, z, w: 21.5, d: 19, angle: 0 },
                27.6,
                5.1,
                slate,
                16,
                12
            );
            mid.box(x, 26.8, z, 22, 0.86, 19.5, trim);
            for (const dx of [-7, 7])
                mid.box(x + dx, 30, z, 1.7, 4.7, 1.3, shade);
        }
    }
    for (let i = 0; i < 26; i++) {
        const x = -81 + i * 6.45;
        for (const y of [10, 16]) mid.box(x, y, 37.56, 2.85, 4.6, 0.25, iron);
    }

    for (const x of [-47, 68]) {
        base.box(x, -5, -34, 15.6, 34.4, 11, stone);
        base.box(x, 28.8, -34, 16.3, 1, 11.8, trim);
        base.block(
            { x, z: -34, w: 16.2, d: 11.5, angle: 0 },
            29.8,
            4,
            slate,
            11,
            7
        );
        clock(mid, near, x);
        for (const s of sides) {
            mid.box(x + s * 6.25, 3, -39.62, 1.34, 25.7, 0.93, trim);
            mid.box(x + s * 2.7, 4, -39.58, 4.21, 12.6, 0.3, iron);
        }
    }
    for (const x of [
        -80,
        -70.5,
        -61,
        ...Array.from({ length: 11 }, (_, i) => -34 + i * 8.86),
        78
    ])
        arcade(mid, near, x);
    const arch = (
        /** @type {number} */ x,
        /** @type {number} */ i,
        /** @type {number} */ lift = 0
    ) => [
        x,
        21 + 11 * Math.sin((i * Math.PI) / 16) + lift,
        20 * Math.cos((i * Math.PI) / 16)
    ];
    for (let i = 0; i < 16; i++) {
        base.quad(
            arch(-57, i),
            arch(-57, i + 1),
            arch(81, i + 1),
            arch(81, i),
            i < 3 || i >= 13 ? slate : glass
        );
        for (const x of [-57, 81])
            base.triangle([x, 21, 0], arch(x, i), arch(x, i + 1), glass);
        for (let j = 0; j <= 23; j++) {
            const x = -57 + j * 6;
            mid.quad(
                arch(x - 0.24, i, 0.14),
                arch(x + 0.24, i, 0.14),
                arch(x + 0.24, i + 1, 0.14),
                arch(x - 0.24, i + 1, 0.14),
                iron
            );
        }
        if (i > 2 && i < 14)
            near.bar(arch(-57, i, 0.16), arch(81, i, 0.16), 0.23, iron);
    }
    base.box(-72, 21, 0, 29, 5.8, 42, stone);
    base.block(
        { x: -72, z: 0, w: 30, d: 43, angle: 0 },
        26.8,
        5.4,
        slate,
        20,
        34
    );
    base.box(83.5, 21, 0, 6, 6, 41, stone);
    for (const s of sides) {
        for (let i = -5; i <= 5; i++)
            for (const y of [9, 16])
                mid.box(s * 86.54, y, i * 6.25, 0.25, 4, 3.1, iron);
    }
}

/** @param {Batch} batch @param {number} x @param {number} z @param {number} y
 * @param {number} endZ @param {number} endY @param {number} tint */
function tube(batch, x, z, y, endZ, endY, tint) {
    const ring = (/** @type {number} */ t, /** @type {number} */ h) =>
        Array.from({ length: 13 }, (_, i) => [
            x + 2.42 * Math.cos((tau * i) / 12),
            h + 2.42 * Math.sin((tau * i) / 12),
            t
        ]);
    batch.strip(ring(z, y), ring(endZ, endY), tint);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function pompidou(base, mid, near) {
    const red = 0xc94431,
        blue = 0x227ab0,
        green = 0x459477,
        yellow = 0xe8b73c;
    base.box(0, -4, 0, 45, 43.5, 166, 0x526f7c);
    base.box(0, 39.5, 0, 47, 1.2, 166, 0x9ca6a6);
    for (const s of sides) {
        for (let level = 0; level <= 6; level++) {
            const y = level * 6.45 + 0.35;
            base.box(25 * s, y, 0, 6.6, 0.55, 166, white);
            mid.box(0, y, 83 * s, 47, 0.52, 0.76, white);
            for (const d of [1.6, 3.2, 4.8])
                near.box(22.64 * s, y + d, 0, 0.24, 0.14, 166, 0x96aab0);
        }
        for (let i = 0; i <= 13; i++) {
            const z = -83 + (i * 166) / 13;
            base.column(s * 25, -3, z, 0.58, 45, white);
            for (let j = 0; j < 7; j++) {
                const y = 0.38 + j * 6.45;
                mid.box(s * 26, y, z, 8.1, 0.85, 1.04, white);
                near.bar([s * 22, y - 1.9, z], [s * 29.7, y, z], 0.55, white);
            }
            if (i < 13) {
                for (const y of [1, 20.35])
                    for (const direction of sides) {
                        mid.bar(
                            [s * 28.62, y, z + (direction < 0 ? 166 / 13 : 0)],
                            [
                                s * 28.62,
                                y + 18.9,
                                z + (direction > 0 ? 166 / 13 : 0)
                            ],
                            0.43,
                            white
                        );
                    }
            }
        }
        for (let i = -3; i <= 3; i++)
            mid.box(6.6 * i, -2, 83 * s, 0.4, 42, 0.61, white);
    }
    // A series of sloping glazed tubes with level landings on the piazza side.
    for (let i = 0; i < 6; i++) {
        const z = 78 - i * 25.6,
            y = 3.15 + i * 6.15;
        tube(base, -31.25, z, y, z - 19, y + 6.15, 0x8baab4);
        tube(base, -31.25, z - 19, y + 6.15, z - 25.6, y + 6.15, 0x9fb7ba);
        for (const x of [-33.43, -29.07]) {
            mid.bar([x, y - 1, z], [x, y + 5.15, z - 19], 1.16, red);
            mid.box(x, y + 4.8, z - 22.3, 0.57, 0.78, 6.7, red);
        }
        for (let j = 0; j <= 5; j++) {
            const t = j / 5;
            tube(
                near,
                -31.25,
                z - t * 19,
                y + 6.15 * t,
                z - t * 19 - 0.29,
                y + 6.15 * t + 0.09,
                white
            );
        }
    }
    for (const [z, y] of [
        [78, 3.15],
        [-75.6, 40.05]
    ])
        base.box(-30, y - 2.6, z, 7, 5.2, 1.3, red);
    // Services on Rue Beaubourg, grouped by colour and offset from the trusses.
    for (let i = 0; i < 12; i++) {
        const z = -76 + i * 13.4,
            c = [blue, green, blue, yellow, red, blue][i % 6];
        const high = 41.9 - (i % 3) * 2.1;
        base.column(29.6, -2, z, 1.19, high + 2, c);
        mid.column(30.1, -2, z + 2.12, 0.54, high + 2, green);
        mid.bar([29.6, high, z], [19, high, z], 2.65, c);
        mid.box(17.6, 40.7, z, 5.4, 2.65, 5.3, white);
        for (let j = 0; j < 6; j++)
            near.column(29.6, j * 6.45 + 1, z, 1.32, 0.37, white);
    }
    for (let i = -3; i <= 3; i++) {
        const z = i * 22;
        base.box(-3, 40.7, z, 19, 1.25, 16, 0x627780);
        for (const s of sides)
            mid.box(-3 + s * 8, 41.95, z, 1.3, 0.67, 16, white);
        for (let j = -2; j <= 2; j++)
            near.box(-3, 41.97, z + j * 3, 17, 0.29, 0.28, white);
    }
    for (const z of [-78, -65, 65, 78])
        for (const x of [-17, 10]) {
            base.column(x, 40, z, 2.6, 4.1, white, 12);
            mid.column(x, 44.1, z, 2.22, 0.13, iron, 12);
        }
}

/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function museumContains(id, x, y, z) {
    if (id === 'orsay') {
        if (
            z < -28 &&
            z >= -39.7 &&
            (Math.abs(x + 47) < 8 || Math.abs(x - 68) < 8)
        )
            return y <= 34;

        if (x < -86.5) return x >= -101 && Math.abs(z - 8) < 18 && y <= 26;
        if (Math.abs(x) > 87 || Math.abs(z) > 38.9) return false;

        if (Math.abs(z) > 20) return y <= (Math.abs(x) > 65 ? 34 : 28.9);
        return (
            y <=
            (x < -57
                ? 32.2
                : x > 81
                  ? 27
                  : 21 + 11 * Math.sqrt(1 - (z / 20) ** 2))
        );
    }
    if (Math.abs(z) > 84) return false;
    if (Math.abs(x) <= 23.5)
        return (
            y <= 40.7 ||
            (y <= 44.3 && Math.abs(z) > 62) ||
            (y <= 42.5 && Math.abs(x + 3) < 10)
        );
    if (x >= 23.5) return x <= 31 && y <= 42;
    if (x >= -29) return y <= 41;
    const run = 78 - z,
        stage = Math.floor(run / 25.6);
    return (
        x >= -34 &&
        run >= 0 &&
        run <= 154 &&
        Math.abs(y - (3.15 + 6.15 * (stage + Math.min(1, (run % 25.6) / 19)))) <
            2.6
    );
}
