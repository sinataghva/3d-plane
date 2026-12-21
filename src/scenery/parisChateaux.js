/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const stone = 0xdecdb0,
    cream = 0xf3e7d0,
    shadow = 0xae9e87,
    slate = 0x47566b,
    lead = 0x748391,
    brick = 0xb47c65,
    gold = 0xf2bd50,
    glass = 0x425160;
const sides = [-1, 1];
// Centre, width, depth, eaves and roof rise in metres. Leave open courts
// between the corps de logis, the return wings and the two long ranges.
const palace = [
    [-60, 0, 26, 101, 20, 3],
    [-45, 0, 8, 24, 19, 7],
    [19, -161, 20, 92, 18, 3],
    [21, -87, 20, 72, 18, 3],
    [40, -199, 62, 23, 20, 5],
    [61, -148, 16, 85, 18, 4],
    [42, -131, 35, 19, 17, 4],
    [51, -87, 17, 49, 26, 12],
    [22, 130, 21, 159, 18, 3],
    [63, 132, 18, 154, 18, 3],
    [42, 201, 60, 19, 20, 4],
    [45, 146, 34, 18, 18, 4],
    [46, 119, 35, 16, 18, 3],
    [44, 73, 55, 26, 19, 4]
];
for (const s of sides)
    palace.push(
        [-25, s * 41, 56, 17, 20, 3],
        [-48, s * 20, 24, 17, 19, 5],
        [-25, s * 21, 45, 18, 18, 7],
        [6, s * 31, 19, 37, 19, 7],
        [43, s * 40, 58, 17, 17, 6],
        [66, s * 40, 16, 21, 19, 8]
    );
const pavilions = [
    [-74, 108, 25, 92, 17, 8],
    [75, 108, 24, 92, 17, 8]
];
const towers = [
    [-87, -179],
    [88, -179],
    [-86, 158],
    [88, 158],
    [92, -94],
    [92, -9],
    [92, 74]
];
const keep = [-94, 8];
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number[]} wing @param {boolean} royal */
function mansion(base, mid, near, [x, z, w, d, h, r], royal) {
    const central = royal && Math.abs(z) < 48 && x > -49;
    const p = { x, z, w, d, angle: 0 },
        bottom = royal ? -13 : -5;
    base.block(p, bottom, h - bottom, central ? brick : stone);
    base.block(
        { ...p, w: w + 1, d: d + 1 },
        h,
        r,
        royal && r < 5 ? lead : slate,
        Math.max(3, w - 9),
        Math.max(3, d - 9)
    );
    mid.box(x, h - 0.95, z, w + 1.6, 1.1, d + 1.6, cream);
    mid.box(x, 6.1, z, w + 0.6, 0.63, d + 0.6, cream);
    if (royal)
        mid.box(
            x,
            h + r,
            z,
            Math.max(3, w - 9),
            0.48,
            Math.max(3, d - 9),
            lead
        );
    if (royal && r >= 5) {
        const a = Math.max(3, w - 9) / 2,
            b = Math.max(3, d - 9) / 2;
        for (const sign of sides) {
            mid.bar(
                [x - a, h + r + 0.55, z + sign * b],
                [x + a, h + r + 0.55, z + sign * b],
                0.53,
                gold
            );
            mid.bar(
                [x + sign * a, h + r + 0.55, z - b],
                [x + sign * a, h + r + 0.55, z + b],
                0.53,
                gold
            );
        }
    }
    for (const side of sides)
        for (const across of [false, true]) {
            const length = across ? w : d,
                offset = (across ? d : w) / 2;
            const pt = (
                /** @type {number} */ u,
                /** @type {number} */ v,
                depth = 0.12
            ) =>
                across
                    ? [x + u, v, z + side * (offset + depth)]
                    : [x + side * (offset + depth), v, z + u];
            const count = Math.floor(length / 4.15);
            for (let i = 0; i < count; i++) {
                const u = length * ((i + 0.5) / count - 0.5);
                for (const [low, high] of [
                    [0.5, 5.25],
                    [7.2, h - 5],
                    [h - 4, h - 2]
                ]) {
                    const a = low === 7.2 ? 1.18 : 0.91;
                    if (royal && low === 7.2) {
                        near.bar(
                            pt(u - a - 0.16, high + 0.23, 0.31),
                            pt(u + a + 0.16, high + 0.23, 0.31),
                            0.24,
                            cream
                        );
                        near.bar(
                            pt(u - a, high - 1.42, 0.19),
                            pt(u + a, high - 1.42, 0.19),
                            0.115,
                            central ? gold : cream
                        );
                    }
                    mid.quad(
                        pt(u - a, low),
                        pt(u + a, low),
                        pt(u + a, high),
                        pt(u - a, high),
                        glass
                    );
                    if (low === 7.2)
                        near.quad(
                            pt(u - 0.09, low, 0.17),
                            pt(u + 0.09, low, 0.17),
                            pt(u + 0.09, high, 0.17),
                            pt(u - 0.09, high, 0.17),
                            cream
                        );
                }
                if (i > 0) {
                    const t = u - length / count / 2;
                    near.quad(
                        pt(t - 0.34, 6.5, 0.24),
                        pt(t + 0.34, 6.5, 0.24),
                        pt(t + 0.34, h - 0.8, 0.24),
                        pt(t - 0.34, h - 0.8, 0.24),
                        cream
                    );
                }
                if (i % 2 === 0 && r >= 5) {
                    const [a, , b] = pt(u, h, -1.15);
                    near.box(a, h + 0.2, b, 2.1, 2.6, 2.1, cream);
                    near.quad(
                        pt(u - 0.62, h + 0.6, -0.06),
                        pt(u + 0.62, h + 0.6, -0.06),
                        pt(u + 0.62, h + 2.55, -0.06),
                        pt(u - 0.62, h + 2.55, -0.06),
                        glass
                    );
                    near.block(
                        { x: a, z: b, w: 2.5, d: 2.5, angle: 0 },
                        h + 2.8,
                        1.32,
                        royal ? gold : slate,
                        0.24,
                        0.24
                    );
                } else if (royal && r < 5 && i % 3 === 0) {
                    const [a, , b] = pt(u, h, -0.5);
                    near.column(a, h, b, 0.56, 2, cream, 5);
                }
            }
        }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function versailles(base, mid, near) {
    for (const p of palace) mansion(base, mid, near, p, true);
    // Marble paving follows the recessed court, with a second step at the gate.
    base.box(-24, -6, 0, 44, 9, 24, cream);
    base.box(8, -6, 0, 22, 8.5, 38, stone);
    for (let i = 0; i < 17; i++)
        for (let j = 0; j < 9; j++) {
            const x = -44 + i * 2.5,
                z = (j - 4) * 2.5;
            mid.quad(
                [x - 1.17, 3.04, z],
                [x, 3.04, z - 1.17],
                [x + 1.17, 3.04, z],
                [x, 3.04, z + 1.17],
                slate
            );
        }
    // Clock pediment and balustrade on the east-facing central pavilion.
    base.box(-41.5, 3, 0, 2.6, 17, 15, stone);
    base.triangle([-40, 20, -8], [-40, 24.5, 0], [-40, 20, 8], cream);
    for (const s of sides) {
        mid.bar([-40, 20, s * 8], [-40, 24.5, 0], 0.72, gold);
        for (let i = 0; i < 3; i++)
            mid.column(-40, 3, s * (2.5 + 2 * i), 0.52, 17, cream);
        mid.bar([-40, 19, s * 7], [-40, 19, 0], 0.8, gold);
        for (let i = 0; i < 10; i++)
            near.column(-39.7, 18, s * i * 0.78, 0.15, 1.6, gold, 5);
        for (let i = 0; i < 6; i++)
            mid.column(52 + s * 6, 26, -105 + 7 * i, 0.39, 4.2, gold, 6);
    }
    for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12,
            b = a + Math.PI / 12;
        const dial = (/** @type {number} */ t, /** @type {number} */ r) => [
            -39.84,
            21 + r * Math.cos(t),
            r * Math.sin(t)
        ];
        mid.triangle([-39.84, 21, 0], dial(a, 1.4), dial(b, 1.4), slate);
        mid.bar(dial(a, 1.4), dial(b, 1.4), 0.27, gold);
    }
    near.bar([-39.71, 21, 0], [-39.71, 22, 0], 0.16, gold);
    near.bar([-39.71, 21, 0], [-39.71, 20.55, 0.7], 0.16, gold);
    for (let i = 0; i < 5; i++)
        base.box(19.5 + i, -5, 0, 1, 7.3 - i * 0.24, 37, cream);
    for (let i = -2; i <= 2; i++)
        mid.box(-40, 4, i * 2.7, 0.24, 12, 1.8, glass);
    for (let i = 0; i <= 10; i++)
        mid.column(-74, 6, i * 4.05 - 20, 0.64, 13, cream);
    for (const z of [-199, -151, -90, 84, 145, 201]) {
        const x = z < 0 ? 19 : 22;
        for (const s of sides) mid.box(x + s * 4, 20, z, 2.4, 4, 3.4, shadow);
    }
    mid.bar([51, 38, -110], [51, 43, -110], 0.5, gold);
    mid.bar([51, 41.5, -111.5], [51, 41.5, -108.5], 0.42, gold);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function vincennes(base, mid, near) {
    const wall = (
        /** @type {number} */ x,
        /** @type {number} */ z,
        /** @type {number} */ w,
        /** @type {number} */ d,
        h = 9
    ) => {
        base.box(x, -5, z, w, h + 5, d, stone);
        mid.box(x, h - 0.72, z, w + 0.6, 0.8, d + 0.6, cream);
        const n = Math.floor(Math.max(w, d) / 3.35);
        for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n - 0.5;
            near.box(
                x + (w > d ? w * t : 0),
                h,
                z + (d > w ? d * t : 0),
                w > d ? 1.7 : w,
                1.17,
                d > w ? 1.7 : d,
                stone
            );
        }
    };
    for (const s of sides) {
        wall(s * 89, -92, 5, 173);
        wall(s * 89, 98, 5, 120);
        for (const z of [-179, 158]) wall(s * 47, z, 83, 5);
        wall(-94 + s * 28, 9, 4, 55, 11);
        wall(-94, 9 + s * 27, 56, 4, 11);
    }
    wall(89, 17, 5, 48);
    for (const [x, z] of towers) {
        wall(x, z, 16, 16, 12);
        mid.box(x, 12, z, 13, 1, 13, shadow);
    }
    for (const p of pavilions) mansion(base, mid, near, p, false);
    for (const [z, h] of [
        [-179, 34],
        [158, 16]
    ]) {
        for (const s of sides) {
            base.box(s * 8, -5, z, 9, h + 5, 16, stone);
            mid.column(s * 10, -4, z - 6, 3, h + 4, cream, 10);
            for (let v = 5; v < h - 3; v += 5)
                near.box(s * 8, v, z - 8.1, 1.25, 2.6, 0.24, glass);
        }
        base.box(0, 7, z, 9, h - 7, 16, stone);
        mid.box(0, h - 2, z, 27, 2, 18, cream);
        base.block({ x: 0, z, w: 25, d: 16, angle: 0 }, h, 3, slate, 19, 9);
    }
    const [kx, kz] = keep;
    base.box(kx, -5, kz, 21, 55, 21, stone);
    for (const s of sides)
        for (const t of sides) {
            const x = kx + s * 10,
                z = kz + t * 10;
            base.column(x, -5, z, 4.35, 55, stone, 14);
            base.column(x, 48, z, 4.9, 4, cream, 14);
            for (let i = 0; i < 10; i++) {
                const a = (i * Math.PI) / 5;
                near.column(
                    x + 4 * Math.cos(a),
                    52,
                    z + 4 * Math.sin(a),
                    0.73,
                    1,
                    stone,
                    5
                );
            }
            for (let y = 9; y < 48; y += 7) {
                mid.column(x, y, z, 4.52, 0.46, shadow, 14);
                near.box(x + s * 4.34, y + 1, z, 0.16, 2.9, 0.72, glass);
                near.box(x, y + 1, z + t * 4.34, 0.72, 2.9, 0.16, glass);
                mid.box(
                    kx + s * 10.6,
                    y + 1,
                    kz + t * 3,
                    0.28,
                    3.3,
                    1.5,
                    glass
                );
                mid.box(
                    kx + s * 3,
                    y + 1,
                    kz + t * 10.6,
                    1.5,
                    3.3,
                    0.28,
                    glass
                );
            }
        }
    mid.box(kx, 48, kz, 23, 1.4, 23, cream);
    base.block({ x: kx, z: kz, w: 19, d: 19, angle: 0 }, 49, 3, slate, 11, 11);
    // Sainte-Chapelle and its slender buttresses east of the donjon.
    base.box(38, -5, 28, 40, 25, 16, stone);
    base.block(
        { x: 38, z: 28, w: 42, d: 18, angle: 0 },
        20,
        11,
        slate,
        34,
        0.5
    );
    base.column(58, -5, 28, 8, 25, stone, 10);
    base.revolve(
        58,
        28,
        [
            [8.3, 20],
            [0, 30]
        ],
        slate,
        10
    );
    for (const s of sides)
        for (let i = 0; i < 7; i++) {
            const x = 19 + i * 5.7;
            mid.box(x, 0, 28 + s * 9, 1.06, 22, 3.3, cream);
            mid.box(x + 2.8, 6, 28 + s * 8.15, 3.7, 10, 0.36, glass);
            near.triangle(
                [x + 0.95, 16, 28 + s * 8.3],
                [x + 4.65, 16, 28 + s * 8.3],
                [x + 2.8, 19, 28 + s * 8.3],
                glass
            );
        }
}
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function chateauContains(id, x, y, z) {
    if (
        (id === 'versailles' ? palace : pavilions).some(
            ([a, b, w, d, h, r]) =>
                Math.abs(x - a) <= w / 2 &&
                Math.abs(z - b) <= d / 2 &&
                y <= h + r + 0.5
        )
    )
        return true;
    if (id === 'versailles')
        return (
            (y <= 3 && x >= -46 && x <= 19 && Math.abs(z) < 12) ||
            (Math.abs(x - 51) < 0.5 && Math.abs(z + 110) < 1.5 && y <= 43)
        );
    const u = Math.abs(x + 94),
        v = Math.abs(z - 8),
        a = Math.abs(x);
    if (u <= 14 && v <= 14 && y <= 52) return true;
    if (Math.abs(x - 40) < 25 && Math.abs(z - 28) < 10 && y <= 31) return true;
    if (
        a <= 13 &&
        (a >= 3.5 || y >= 7) &&
        ((Math.abs(z + 179) < 8 && y <= 37) ||
            (Math.abs(z - 158) < 8 && y <= 19))
    )
        return true;
    if (
        y <= 13 &&
        towers.some(([i, j]) => Math.abs(x - i) <= 8 && Math.abs(z - j) <= 8)
    )
        return true;
    if (y <= 12 && Math.abs(Math.max(u, v) - 28) < 2.5) return true;
    return (
        y <= 10 &&
        ((Math.abs(a - 89) < 2.5 && z >= -179 && z <= 158) ||
            (a <= 89 &&
                a > 5 &&
                (Math.abs(z - 158) < 2.5 || Math.abs(z + 179) < 2.5)))
    );
}
