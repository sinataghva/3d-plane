import { gardens } from './parisCivicGardens.js';

/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */
const stone = 0xd6c6ab,
    trim = 0xf0e3c9,
    ashlar = 0xb6a78f,
    slate = 0x465366,
    zinc = 0x78838a,
    dark = 0x35404a,
    gold = 0xe6b657,
    glass = 0x7897a4,
    white = 0xe4e5db;
const sides = [-1, 1];

// The plan is also the contact surface. Heights are relative to the site's
// terrain sample. A positive sill leaves real clearance under elevated spans.
function wing(
    x = 0,
    z = 0,
    w = 0,
    d = 0,
    h = 0,
    rise = 5,
    angle = 0,
    sill = -10
) {
    return { x, z, w, d, h, rise, angle, sill };
}
/** @typedef {ReturnType<typeof wing>} Wing */
const assemblyPortico = wing(-1, -45, 42, 12, 19, 6);
const plans = {
    bourbon: [
        wing(0, -29, 40, 22, 18, 3),
        assemblyPortico,
        wing(-34, -12, 24, 26, 15),
        wing(35, -7, 34, 32, 16),
        wing(0, 9, 83, 17, 15, 4, -0.23),
        wing(48, 57, 12, 108, 14, 4),
        wing(-30, 61, 14, 101, 15, 4, -0.26),
        wing(-61, 86, 13, 64, 14, 4, -0.26),
        ...[49, 94, 130].map((z) => wing(-44, z, 42, 10, 14, 4, -0.26)),
        wing(-80, 10, 94, 19, 14, 5, -0.23)
    ],
    'quai-orsay': [
        wing(5, -73, 91, 23, 16, 5),
        wing(6, -75, 26, 26, 18, 6),
        ...sides.map((s) => wing(6 + s * 38, -70, 18, 32, 17, 6)),
        wing(-38, 1, 16, 123, 14, 4),
        wing(-18, -12, 9, 75, 11, 3),
        wing(-22, 43, 30, 27, 13),
        wing(0, 61, 91, 12, 13),
        wing(41, 44, 12, 34, 13)
    ],
    luxembourg: [
        wing(14, -64, 71, 10, 12, 5),
        wing(14, -64, 17, 16, 17.32, 6),
        wing(-44, -67, 32, 13, 14),
        wing(14, 14, 63, 18, 20, 7),
        wing(14, 56, 62, 18, 20, 7),
        wing(14, 58, 25, 18, 23, 7),
        wing(14, 33, 45, 24, 16, 5),
        ...sides.flatMap((s) => [
            wing(14 + s * 35, -30, 14, 68, 16),
            wing(14 + s * 35, -66, 17, 16, 18, 8),
            wing(14 + s * 35, 34, 15, 67, 19, 6),
            ...[4, 34, 64].map((z) => wing(14 + s * 35, z, 20, 20, 21, 10))
        ])
    ],
    elysee: [
        wing(-4, 19, 50, 17, 12, 5),
        wing(-3, 19, 17, 21, 14, 5),
        wing(-39, 31, 22, 54, 10, 4),
        wing(34, 7, 32, 14, 11, 4),
        wing(46, 8, 11, 49, 10, 4),
        ...sides.flatMap((s) => [
            wing(21 * s, -13, 8, 52, 9, 3),
            wing(46 * s, -19, 9, 43, 10, 3),
            wing(s * 28, -46 + s * 6, 44, 9, 9, 3, 0.22)
        ])
    ],
    matignon: [
        wing(4, 26, 40, 18, 11, 5),
        wing(4, 29, 14, 16, 13, 5),
        wing(-10, -5, 12, 52, 9, 4),
        wing(-25, -4, 9, 57, 9, 4),
        wing(-14, -26, 31, 11, 9, 3, 0.19),
        wing(26, -2, 8, 47, 9, 4),
        wing(14, -23, 27, 8, 7, 3)
    ],
    ville: [
        wing(-33, 0, 18, 120, 21, 8),
        wing(26, 0, 31, 120, 22, 8),
        wing(0, 0, 66, 34, 23, 9),
        wing(-33, 0, 23, 34, 27, 10),
        wing(-35, 0, 12, 12, 40, 12),
        ...sides.flatMap((s) => [
            wing(0, 55 * s, 68, 23, 22, 9),
            ...sides.map((t) => wing(33 * t, 58 * s, 21, 27, 26, 13)),
            wing(-34, 20 * s, 21, 9, 25, 11)
        ])
    ],
    'palais-royal': [
        wing(-52, 21, 43, 46, 19, 7),
        wing(10, 26, 102, 22, 17, 6),
        wing(-3, 49, 22, 36, 19, 7),
        wing(57, 49, 22, 39, 19, 7),
        wing(11, -57, 94, 8, 9, 3),
        wing(11, -35, 94, 5, 7, 1),
        wing(11, -296, 121, 20, 18, 5),
        ...sides.flatMap((s) => [
            wing(11 + s * 52, -175, 14, 224, 17, 5),
            wing(11 + s * 52, -20, 15, 91, 19, 6)
        ])
    ],
    justice: [
        wing(-34, -86, 107, 14, 17, 6, -0.18),
        wing(43, -95, 106, 20, 17, 7, -0.07),
        wing(92, -95, 12, 21, 34, 10),
        wing(58, -69, 81, 20, 18, 6),
        wing(96, -62, 12, 43, 19),
        wing(-80, -21, 17, 118, 18, 7),
        wing(-91, -21, 12, 53, 17, 6),
        wing(-37, -20, 69, 46, 18, 7),
        wing(-34, -50, 89, 12, 18),
        wing(-50, -68, 12, 38, 19),
        wing(-12, -70, 14, 43, 18.32),
        wing(1, -25, 30, 55, 18, 7),
        wing(42, -50, 62, 15, 20, 6),
        wing(44, -5, 68, 11, 18, 5),
        wing(48, -23, 23, 34, 19, 6),
        wing(-44, 26, 66, 12, 18),
        wing(-10, 36, 18, 74, 18),
        wing(-66, 43, 17, 58, 17),
        wing(-36, 70, 78, 13, 18, 6, 0.16),
        wing(48, 57, 95, 13, 19),
        wing(96, 51, 14, 105, 19),
        wing(55, 94, 79, 20, 18, 7, 0.1),
        wing(22, 76, 11, 38, 17)
    ],
    finance: [
        wing(5, -11, 22, 236, 40, 0),
        wing(5, 133, 22, 52, 40, 0, 0, 20),
        wing(5, 170, 22, 22, 40, 0, 0, -22),
        wing(5, -151, 22, 44, 40, 0, 0, 20),
        wing(5, -177.5, 22, 9, 40, 0),
        wing(-9, 65, 11, 25, 30, 0),
        wing(-89, -24, 16, 120, 17, 0),
        wing(-55, -24, 21, 119, 29, 0),
        ...[-79, -42, -6, 30].map((z) => wing(-48, z, 81, 11, 29, 0))
    ],
    tribunal: [
        wing(20, -42, 56, 170, 30, 0),
        wing(-63, 20, 113, 26, 25, 0, -0.045),
        wing(3, -68, 22, 110, 76, 0, 0, 30),
        wing(3, -83, 22, 74, 115, 0, 0, 76),
        wing(3, -93, 22, 50, 160, 0, 0, 115)
    ]
};
const turrets = [
    [-8, -96, 8, 26, 14],
    [25, -103, 6, 23, 12],
    [39, -104, 6, 23, 12]
];
/** @param {string} id */
export function isCivic(id) {
    return Object.hasOwn(plans, id);
}
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function civicContains(id, x, y, z) {
    if (
        id === 'justice' &&
        y >= -12 &&
        turrets.some(
            ([a, b, r, h, t]) =>
                Math.hypot(x - a, z - b) <= r * (1 - Math.max(0, y - h) / t)
        )
    )
        return true;
    if (id === 'bourbon' && y >= -6 && y <= 25 && Math.hypot(x, z + 11) < 21)
        return true;
    if (
        id === 'luxembourg' &&
        Math.hypot(x - 14, z - 59) < 10 &&
        y > 20 &&
        y < 36
    )
        return true;
    return plans[/** @type {keyof typeof plans} */ (id)].some((p) => {
        if (y < p.sill || y > p.h + p.rise) return false;
        const a = x - p.x,
            b = z - p.z,
            c = Math.cos(p.angle),
            s = Math.sin(p.angle);
        const inset = p.rise
            ? Math.max(0, (y - p.h) / p.rise) * roofInset(p)
            : 0;
        return (
            Math.abs(a * c + b * s) <= p.w / 2 - inset &&
            Math.abs(b * c - a * s) <= p.d / 2 - inset
        );
    });
}
/** @param {Wing} p */
function roofInset(p) {
    return Math.min(p.w * 0.39, p.d * 0.39, p.rise * 0.72);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Wing} p */
function mansion(base, mid, near, p) {
    const { w, d, h, rise, angle, x, z } = p,
        c = Math.cos(angle),
        s = Math.sin(angle),
        cut = roofInset(p);
    base.block(p, p.sill, h - p.sill, stone);
    base.block(
        { ...p, w: w + 0.7, d: d + 0.7 },
        h,
        rise,
        rise > 5 ? slate : zinc,
        w - 2 * cut,
        d - 2 * cut
    );
    mid.block({ ...p, w: w + 0.9, d: d + 0.9 }, h - 0.65, 0.65, trim);
    // Recesses, string courses and dormers are flat on the four facade planes.
    for (const side of sides)
        for (const end of [false, true]) {
            const width = end ? d : w,
                depth = end ? w : d,
                count = Math.max(1, Math.floor(width / 4.15)),
                floors = Math.max(2, Math.round(h / 5));
            const pt = (u = 0, y = 0, offset = 0) => {
                const edge = side * (depth / 2 + offset),
                    a = end ? edge : u,
                    b = end ? u : edge;
                return [x + a * c - b * s, y, z + a * s + b * c];
            };
            for (let j = 0; j < floors; j++) {
                const y = 1.1 + (j * (h - 1.6)) / floors,
                    t = y + (0.62 * (h - 1.6)) / floors;
                for (let i = 0; i < count; i++) {
                    const a = width * ((i + 0.5) / count - 0.5);
                    mid.quad(
                        pt(a - 1, y, 0.14),
                        pt(a + 1, y, 0.14),
                        pt(a + 1, t, 0.14),
                        pt(a - 1, t, 0.14),
                        dark
                    );
                    if (j === 0)
                        near.quad(
                            pt(a - 1.4, t, 0.2),
                            pt(a + 1.4, t, 0.2),
                            pt(a + 1.4, t + 0.45, 0.2),
                            pt(a - 1.4, t + 0.45, 0.2),
                            trim
                        );
                    if (j === 0 && i % 2 === 0 && rise >= 4) {
                        const l = pt(a - 1, h + 0.1, 0.44),
                            r = pt(a + 1, h + 0.1, 0.44),
                            v = pt(a, h + 2.7, 0.35);
                        near.triangle(l, r, v, trim);
                        near.quad(
                            pt(a - 0.52, h + 0.16, 0.5),
                            pt(a + 0.52, h + 0.16, 0.5),
                            pt(a + 0.52, h + 1.48, 0.5),
                            pt(a - 0.52, h + 1.48, 0.5),
                            dark
                        );
                    }
                }
                near.quad(
                    pt(-width / 2, t + 0.45, 0.16),
                    pt(width / 2, t + 0.45, 0.16),
                    pt(width / 2, t + 0.77, 0.16),
                    pt(-width / 2, t + 0.77, 0.16),
                    trim
                );
            }
        }
    if (rise >= 5)
        for (const side of sides) {
            const u = side * (w / 2 - cut - 0.8),
                v = side * (d / 2 - cut - 0.8);
            near.box(
                x + u * c - v * s,
                h + rise - 1,
                z + u * s + v * c,
                1.35,
                2.4,
                1.1,
                ashlar
            );
        }
}

// Both ministries and the courts use long runs of bays. Keep their detail
// in the existing distance batches instead of instancing additional meshes.
/** @param {Batch} mid @param {Batch} near */
function portico(mid, near, x = 0, z = 0, w = 20, bottom = 0, top = 14, n = 6) {
    for (let i = 0; i < n; i++) {
        const a = x + w * (i / (n - 1) - 0.5),
            r = 0.045 * (top - bottom);
        mid.column(a, bottom, z, r, top - bottom, trim, 8);
        for (const y of [bottom, top - 0.7])
            near.box(a, y, z, 3 * r, 0.7, 3 * r, trim);
    }
    mid.box(x, top, z, w + 3, 1.3, 3, trim);
    mid.box(x, top + 1.3, z, w + 3.6, 0.45, 3.6, ashlar);
}
/** @param {Batch} mid @param {Batch} near */
function flag(mid, near, x = 0, y = 0, z = 0) {
    mid.box(x, y, z, 0.17, 7, 0.17, dark);
    for (const [i, tint] of [0x193e74, white, 0xb63b3b].entries()) {
        const a = x + i * 1.35;
        near.quad(
            [a, y + 4.4, z],
            [a + 1.35, y + 4.2, z + 0.32],
            [a + 1.35, y + 6.8, z + 0.32],
            [a, y + 7, z],
            tint
        );
    }
}
/** @param {Batch} mid @param {Batch} near */
function gate(mid, near, x = 0, z = 0, y = 0, width = 20) {
    for (const s of sides) {
        mid.box(x + (s * width) / 2, y - 2, z, 2.4, 8, 2.4, trim);
        mid.box(x + (s * width) / 2, y + 5.9, z, 3, 0.6, 3, ashlar);
        near.column(x + (s * width) / 2, y + 6.5, z, 0.55, 1.1, gold);
    }
    for (let i = 1; i < width * 2; i++) {
        const a = i / 2 - width / 2,
            h = 4 + 1.3 * Math.cos((a * Math.PI) / width);
        mid.box(x + a, y, z, 0.17, h, 0.19, dark);
        near.box(x + a, y + h, z, 0.23, 0.5, 0.25, gold);
    }
    for (const v of [0.6, 3.7]) mid.box(x, y + v, z, width, 0.22, 0.29, gold);
}
/** @param {Batch} mid @param {Batch} near */
function clock(mid, near, x = 0, y = 0, z = 0, r = 2, side = -1) {
    for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12,
            b = a + Math.PI / 12;
        for (const [scale, depth, tint] of [
            [1, 0, gold],
            [0.86, 0.09, dark]
        ]) {
            const u = r * scale;
            mid.triangle(
                [x + side * depth, y, z],
                [x + side * depth, y + u * Math.cos(a), z + u * Math.sin(a)],
                [x + side * depth, y + u * Math.cos(b), z + u * Math.sin(b)],
                tint
            );
        }
        if (i % 2 === 0)
            near.box(
                x + side * 0.18,
                y + 0.74 * r * Math.cos(a),
                z + 0.74 * r * Math.sin(a),
                0.12,
                0.22,
                0.22,
                trim
            );
    }
    for (const t of [-1, 0.92])
        mid.bar(
            [x + side * 0.25, y, z],
            [x + side * 0.25, y + r * 0.48, z + r * t * 0.56],
            0.19,
            gold
        );
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function assembly(base, mid, near) {
    // The portico faces the bridge, at an angle to the older palace behind.
    base.box(-1, -5, -47, 43, 8, 12, ashlar);
    for (let i = 0; i < 13; i++)
        mid.box(-1, -5, -53 - i * 0.74, 41, 8 - i * 0.44, 0.8, trim);
    portico(mid, near, -1, -50, 37, 3, 17, 12);
    base.box(-1, 17, -45, 43, 2.3, 12, stone);
    for (const z of [-51.2, -39])
        base.triangle([-22.5, 19, z], [20.5, 19, z], [-1, 25, z], stone);
    for (const s of sides) {
        const x = -1 + s * 21.5;
        base.quad(
            [x, 19, -51.3],
            [x, 19, -39],
            [-1, 25, -39],
            [-1, 25, -51.3],
            zinc
        );
        mid.bar([x, 19, -51.5], [-1, 25, -51.5], 0.72, trim);
        mid.box(-1 + 22 * s, -5, -54, 3.5, 10, 7, stone);
    }
    for (let i = -6; i <= 6; i++)
        near.column(
            -1 + 2.35 * i,
            19.4,
            -51.38,
            0.67,
            3.8 - 0.48 * Math.abs(i),
            trim
        );
    // Fan of glazing above the hemicycle.
    base.revolve(
        0,
        -11,
        [
            [21, -6],
            [21, 20],
            [14, 24],
            [0, 24]
        ],
        zinc
    );
    mid.revolve(
        0,
        -11,
        [
            [14, 24.1],
            [12, 25],
            [0, 25]
        ],
        glass
    );
    for (let i = 0; i <= 16; i++) {
        const a = (i * Math.PI) / 16;
        mid.bar(
            [0, 25.15, -11],
            [13 * Math.cos(a), 24.8, -11 + 13 * Math.sin(a)],
            0.36,
            trim
        );
    }
    flag(mid, near, -1, 25, -45);
    gate(mid, near, 14, 109, 4.6, 29);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function courts(base, mid, near) {
    for (const [x, z, r, h, t] of turrets) {
        base.revolve(
            x,
            z,
            [
                [r + 1, -12],
                [r + 1, -6],
                [r, h - 4],
                [r + 0.65, h - 3],
                [r + 0.65, h]
            ],
            stone,
            16
        );
        base.revolve(
            x,
            z,
            [
                [r + 1, h],
                [r * 0.83, h + 2],
                [0.3, h + t],
                [0, h + t]
            ],
            slate,
            16
        );
        mid.column(x, h + t, z, 0.19, 2, gold);
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6;
            for (const y of [5, 13, h - 3])
                mid.box(
                    x + r * Math.sin(a),
                    y,
                    z + r * Math.cos(a),
                    1.25,
                    2.5,
                    1.25,
                    dark
                );
        }
    }
    clock(mid, near, 98.6, 26, -95, 2.6, 1);
    // Cour du Mai staircase and gilded screen, east of the chamber.
    for (let i = 0; i < 10; i++)
        mid.box(60 + i, -2, -23, 1.1, 10 - i * 0.55, 30, trim);
    for (let i = -3; i <= 3; i++)
        mid.column(61, 7, -23 + 4 * i, 0.68, 11, trim);
    mid.box(61, 18, -23, 4, 2, 31, trim);
    for (let i = -18; i <= 18; i++)
        near.box(99, 2, -23 + i, 0.25, 5.5, 0.23, gold);
    for (const s of sides) mid.box(99, 0, -23 + s * 18, 3, 10, 3, trim);
    mid.box(99, 6.6, -23, 0.35, 0.32, 37, dark);
    for (const x of [-55, -35, -15])
        mid.block(wing(x, -19, 10, 35), 24, 2, glass, 6, 31);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function cityHall(base, mid, near) {
    clock(mid, near, -45.1, 24, 0, 3.7);
    for (const z of [-58, -20, 20, 58]) {
        for (const x of [-43, -24]) {
            mid.column(x, 25, z, 1.6, 5, trim);
            mid.revolve(
                x,
                z,
                [
                    [2, 30],
                    [1.2, 33],
                    [0.22, 38]
                ],
                slate,
                8
            );
        }
        for (const t of sides) mid.box(-44, -4, z + 3.6 * t, 1, 29, 0.91, trim);
    }
    for (const s of sides) {
        for (const z of [11, 45, 70]) {
            mid.column(-43, 25, s * z, 0.86, 9, stone);
            mid.revolve(
                -43,
                s * z,
                [
                    [1.6, 33],
                    [0.2, 39]
                ],
                slate,
                8
            );
        }
        for (const x of [-33, 33])
            mid.bar([x, 39, 50 * s], [x, 39, 66 * s], 0.55, gold);
    }
    for (let i = -6; i <= 6; i++) {
        const z = i * 2.35;
        mid.box(-45, -2, z, 0.65, 21, 0.79, trim);
        near.column(-45, 19, z, 0.52, 2.4, stone);
    }
    for (let i = -1; i <= 1; i++) mid.box(-45.3, -1, 6 * i, 1, 9, 4, dark);
    base.revolve(
        -35,
        0,
        [
            [2.6, 49],
            [2, 52],
            [0.35, 55],
            [0, 55]
        ],
        slate,
        8
    );
    flag(mid, near, -35, 53, 0);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Wing} p */
function office(base, mid, near, p, finance = false) {
    const { x, z, w, d, sill, h } = p;
    base.block(p, sill, h - sill, finance ? stone : glass);
    // The courthouse tiers rest on the preceding roof. Only the raised
    // spans at Bercy have an exposed underside.
    if (finance && sill > 0)
        base.quad(
            [x - w / 2, sill, z - d / 2],
            [x + w / 2, sill, z - d / 2],
            [x + w / 2, sill, z + d / 2],
            [x - w / 2, sill, z + d / 2],
            dark
        );
    mid.block({ ...p, w: w + 0.8, d: d + 0.8 }, h - 0.65, 0.7, white);
    for (const end of [false, true])
        for (const s of sides) {
            const span = (end ? d : w) / 2,
                offset = (end ? w : d) / 2;
            const face = (u = 0, y = 0, v = 0.14) => {
                const a = end ? s * (offset + v) : u,
                    b = end ? u : s * (offset + v);
                return [
                    x + a * Math.cos(p.angle) - b * Math.sin(p.angle),
                    y,
                    z + a * Math.sin(p.angle) + b * Math.cos(p.angle)
                ];
            };
            for (let y = h - 3.6; y >= Math.max(sill, 0); y -= 4) {
                mid.quad(
                    face(-span, y),
                    face(span, y),
                    face(span, y + 2.6),
                    face(-span, y + 2.6),
                    finance ? 0x49606a : 0x537586
                );
                near.quad(
                    face(-span, y + 2.6, 0.23),
                    face(span, y + 2.6, 0.23),
                    face(span, y + 3, 0.23),
                    face(-span, y + 3, 0.23),
                    white
                );
            }
            for (let u = -span; u < span - 0.3; u += finance ? 5 : 3) {
                const a = face(u, Math.max(0, sill), 0.29),
                    b = face(u, h, 0.29);
                near.bar(a, b, finance ? 0.48 : 0.23, finance ? trim : white);
            }
        }
}
/** @param {Batch} mid @param {Batch} near */
function bercy(mid, near) {
    for (const z of [-177, -121, 97, 170]) {
        const y = z === 170 ? -22 : -7;
        for (const s of sides) {
            const x = 5 + s * 11;
            mid.box(x, y, z, 3, 42 - y, 8, trim);
            mid.box(x, 40, z, 3.3, 2.2, 9, zinc);
        }
    }
    for (const side of sides) {
        mid.box(5 + 11.6 * side, 37, -0.5, 0.9, 1.6, 361, trim);
        for (const z of [-151, 133]) {
            mid.box(5 + 11.5 * side, 20, z, 1.2, 2, 48, ashlar);
        }
    }
    for (let i = 0; i < 8; i++)
        near.box(5, 40.1, -110 + 26 * i, 13, 1.2, 16, zinc);
    mid.column(5, 40, 169, 10, 0.5, zinc, 20);
    for (const s of sides) near.box(5 + s * 2, 40.6, 169, 1, 0.1, 8, white);
    near.box(5, 40.6, 169, 4, 0.1, 1, white);
}
/** @param {Batch} mid @param {Batch} near */
function tribunal(mid, near) {
    for (const [y, z, d, x, w] of [
        [30, -46, 151, 31, 25],
        [76, -30, 29, 3, 21],
        [115, -57, 20, 3, 21]
    ]) {
        mid.box(x, y + 0.1, z, w, 0.45, d, 0x617a51);
        for (let i = 0; i < d - 3; i += 7) {
            const a = z - d / 2 + i + 4;
            mid.revolve(
                x + 5,
                a,
                [
                    [0.8, y + 1],
                    [2.5, y + 3],
                    [2, y + 5],
                    [0, y + 6]
                ],
                0x557044,
                6
            );
            near.column(x + 5, y + 0.5, a, 0.3, 2, ashlar, 5);
        }
    }
    for (const [y, z, d] of [
        [30, -68, 110],
        [76, -83, 74],
        [115, -93, 50]
    ]) {
        for (const s of sides) mid.box(3 + 11.4 * s, y, z, 1.1, 3, d, dark);
    }
    for (const z of [-108, -98]) mid.box(-9, 0, z, 3, 158, 4, white);
    mid.box(49, 6, -75, 13, 1, 26, white);
    for (let i = 0; i < 6; i++)
        mid.box(3, 160.1, -111 + i * 7, 16, 0.22, 5, zinc);
    for (let i = 0; i < 8; i++)
        mid.box(-107 + i * 12, 25.1, 21, 9, 0.35, 17, zinc);
}
/** @param {keyof typeof plans} id */
export function civic(id) {
    /** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
    return (base, mid, near, ground) => {
        for (const p of plans[id]) {
            if (id === 'finance' || id === 'tribunal')
                office(base, mid, near, p, id === 'finance');
            else if (p !== assemblyPortico) mansion(base, mid, near, p);
        }
        switch (id) {
            case 'bourbon':
                assembly(base, mid, near);
                break;
            case 'quai-orsay':
                portico(mid, near, 6, -89, 22, 0, 14, 6);
                flag(mid, near, 6, 24, -75);
                break;
            case 'elysee':
                gate(mid, near, -2, -45, 0.4, 14);
                portico(mid, near, -3, 7, 14, 0.4, 11, 6);
                flag(mid, near, -3, 19, 19);
                break;
            case 'matignon':
                portico(mid, near, 4, 38, 12, 1, 10, 4);
                gate(mid, near, 10, -29, 0, 10);
                flag(mid, near, 4, 18, 29);
                break;
            case 'luxembourg':
                base.revolve(
                    14,
                    59,
                    [
                        [11, 26],
                        [10, 30],
                        [7, 33],
                        [3, 35],
                        [0, 35]
                    ],
                    slate,
                    16
                );
                portico(mid, near, 14, 68, 22, 1, 18, 8);
                clock(mid, near, -31, 17, 64, 2);
                flag(mid, near, 14, 34, 59);
                for (const s of sides)
                    for (const z of [4, 34, 64])
                        for (const dx of [-8, 8])
                            mid.box(
                                14 + s * 35 + dx,
                                0,
                                z + 10.2,
                                1.5,
                                21,
                                0.65,
                                trim
                            );
                break;
            case 'ville':
                cityHall(base, mid, near);
                break;
            case 'justice':
                courts(base, mid, near);
                break;
            case 'palais-royal':
                portico(mid, near, 11, 38, 57, 1, 13, 16);
                for (const s of sides) {
                    mid.box(11 + s * 44, 0, -175, 2, 6, 220, dark);
                    for (let z = -284; z < -64; z += 4.5)
                        mid.box(11 + s * 43, -3, z, 1, 10, 1, trim);
                    mid.box(11 + s * 43, 7, -175, 2, 0.8, 222, stone);
                }
                break;
            case 'finance':
                bercy(mid, near);
                break;
            case 'tribunal':
                tribunal(mid, near);
                break;
        }
        gardens(id, base, mid, near, ground);
    };
}
