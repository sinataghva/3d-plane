/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */
const bronze = 0x456d64,
    patina = 0x568b7d,
    dark = 0x273f3f,
    stone = 0xcbbba4,
    trim = 0xe6dac0,
    pink = 0xb08873,
    gold = 0xffc448,
    water = 0x699e99,
    foam = 0xd2e9dc;
const tau = Math.PI * 2;
const sides = [-1, 1];

// The obelisk and both fountains share an axis, with the northern fountain
// higher on the terrain. Offsets in metres from OSM way 72937686.
const fountains = [-63.7, 63.7];
// Local positions of the eight city statues and heights sampled from
// the Paris elevation grid, relative to the centre of the square.
const cities = [
    [85.28, 87.62, 0.4],
    [67.84, 120.99, -1.03],
    [-85.34, 87.13, -2.64],
    [-67.94, 120.93, -3.91],
    [-85.45, -88.2, 5.03],
    [85.39, -87.26, 3.32],
    [67.54, -120.84, 4.17],
    [-67.98, -121.04, 6.78]
];

/** @param {Batch} base @param {Batch} mid @param {Batch} near
 * @param {number} z @param {number} h */
function fountain(base, mid, near, z, h) {
    base.column(0, h - 1.6, z, 9.3, 1.96, stone, 32);
    base.revolve(
        0,
        z,
        [
            [8.35, h + 0.35],
            [8.65, h + 1.1],
            [7.81, h + 1.1],
            [7.72, h + 0.71]
        ],
        trim,
        32
    );
    base.column(0, h + 0.5, z, 7.86, 0.28, water, 32);
    base.revolve(
        0,
        z,
        [
            [3, h + 0.73],
            [2.5, h + 1.65],
            [1.55, h + 2.1],
            [1.4, h + 4.3],
            [3.65, h + 5.25],
            [3.75, h + 5.64],
            [0.83, h + 5.64],
            [0.67, h + 7.28],
            [2, h + 7.93],
            [2, h + 8.23],
            [0.5, h + 8.23],
            [0.23, h + 9.3],
            [0, h + 9.48]
        ],
        bronze,
        20
    );
    for (const [r, y] of [
        [2.55, 1.61],
        [3.81, 5.51],
        [2.09, 8.1]
    ])
        mid.revolve(
            0,
            z,
            [
                [r, h + y],
                [r, h + y + 0.16]
            ],
            gold,
            20
        );
    for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6,
            c = Math.cos(a),
            s = Math.sin(a);
        mid.column(c * 2.08, h + 1.27, z + s * 2.08, 0.67, 2.44, patina);
        mid.column(c * 2.08, h + 3.7, z + s * 2.08, 0.39, 0.57, gold);
        mid.column(c * 5.7, h + 0.75, z + s * 5.7, 0.58, 1.26, bronze);
        const jet = (/** @type {number} */ t) => [
            c * (5.7 - 2.9 * t),
            h + 2 + 3.65 * t + 6 * t * (1 - t),
            z + s * (5.7 - 2.9 * t)
        ];
        for (let j = 0; j < 6; j++)
            near.bar(jet(j / 6), jet((j + 1) / 6), 0.105, foam);
        near.bar(
            [c * 3.58, h + 5.52, z + s * 3.58],
            [c * 4.25, h + 0.76, z + s * 4.25],
            0.14,
            foam
        );
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
export function concorde(base, mid, near, ground) {
    for (const [x, z] of cities) {
        const h = ground(x, z);
        base.column(x, h - 0.9, z, 3.71, 1.56, stone, 8);
        base.box(x, h + 0.66, z, 4.8, 3.95, 4.8, stone);
        mid.box(x, h + 4.61, z, 5.17, 0.54, 5.17, trim);
        mid.block(
            { x, z, w: 3.1, d: 2.9, angle: 0 },
            h + 5.15,
            2.77,
            trim,
            1.65,
            1.75
        );
        mid.column(x, h + 7.92, z, 0.62, 1.13, stone);
        near.box(x, h + 9, z, 1.43, 0.34, 1.34, trim);
    }
    // Paving follows the ground under the central axis, clear of the roads.
    for (let j = -15; j < 15; j++) {
        const a = j * 5,
            b = a + 5;
        for (const s of sides) {
            const p = (/** @type {number} */ x, /** @type {number} */ z) => [
                s * x,
                ground(s * x, z) + 0.16,
                z
            ];
            const edge = (/** @type {number} */ z) =>
                Math.abs(z) > 65 ? 13 - (Math.abs(z) - 65) * 0.54 : 13;
            base.quad(p(0, a), p(edge(a), a), p(edge(b), b), p(0, b), 0xb5ab96);
            mid.quad(
                p(edge(a), a),
                p(edge(a) + 0.72, a),
                p(edge(b) + 0.72, b),
                p(edge(b), b),
                trim
            );
        }
    }
    for (const z of fountains) fountain(base, mid, near, z, ground(0, z));
    base.column(0, -0.8, 0, 10.6, 1.15, trim, 32);
    for (let j = 0; j < 24; j++) {
        const angle = (j * tau) / 24;
        near.bar(
            [6.7 * Math.cos(angle), 0.37, 6.7 * Math.sin(angle)],
            [10.3 * Math.cos(angle), 0.37, 10.3 * Math.sin(angle)],
            0.12,
            0xa18b72
        );
    }
    for (let i = 0; i < 4; i++)
        base.box(0, 0.35 + i * 0.32, 0, 9 - i, 0.32, 9 - i, stone);
    base.box(0, 1.63, 0, 5.7, 4.52, 5.7, pink);
    base.box(0, 6.15, 0, 6.1, 0.56, 6.1, stone);
    for (const s of sides) {
        mid.box(s * 2.87, 2.3, 0, 0.1, 3.2, 3.65, bronze);
        mid.box(0, 2.3, s * 2.87, 3.65, 3.2, 0.1, bronze);
    }
    base.block(
        { x: 0, z: 0, w: 2.86, d: 2.86, angle: 0 },
        6.71,
        21.42,
        0xd7ac89,
        1.94,
        1.94
    );
    base.block(
        { x: 0, z: 0, w: 1.97, d: 1.97, angle: 0 },
        28.13,
        1.75,
        gold,
        0.04,
        0.04
    );
    for (const s of sides)
        for (let i = 0; i < 26; i++) {
            const y = 7.6 + i * 0.77,
                r = s * (1.46 - 0.0215 * (y - 6.7));
            const w = i % 3 === 0 ? 0.56 : 0.31;
            near.box(0, y, r, w, 0.3, 0.06, 0x896854);
            near.box(r, y, 0, 0.06, 0.3, w, 0x896854);
        }
    for (const s of sides)
        for (let j = -3; j <= 3; j++) {
            const z = 21 * j,
                x = 11.77 * s,
                h = ground(x, z);
            mid.column(x, h, z, 0.48, 1.34, dark);
            mid.column(x, h + 1.34, z, 0.22, 5.4, bronze);
            mid.column(x, h + 6.74, z, 0.56, 0.67, gold);
            near.column(x, h + 7.41, z, 0.43, 0.72, trim);
        }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function bastille(base, mid, near) {
    base.column(0, -1, 0, 14.4, 1.55, stone, 48);
    for (let i = 0; i < 5; i++)
        base.column(0, 0.55 + i * 0.23, 0, 12.7 - i * 0.59, 0.23, trim, 40);
    base.revolve(
        0,
        0,
        [
            [9.25, 1.7],
            [9.25, 2.6],
            [8.55, 2.9],
            [8.55, 5.8],
            [9, 6.2],
            [9, 6.85],
            [0, 6.85]
        ],
        stone,
        40
    );
    base.box(0, 6.85, 0, 11.8, 6.46, 11.8, bronze);
    base.box(0, 13.31, 0, 12.5, 0.66, 12.5, dark);
    for (const s of sides) {
        mid.box(s * 5.98, 7.9, 0, 0.16, 4.2, 8.4, dark);
        mid.box(0, 7.9, s * 5.98, 8.4, 4.2, 0.16, dark);
        for (let j = 0; j < 5; j++) {
            near.box(0, 9 + j * 0.42, s * 6.09, 5.1, 0.12, 0.08, gold);
            near.box(s * 6.09, 9 + j * 0.42, 0, 0.08, 0.12, 5.1, gold);
        }
    }
    base.revolve(
        0,
        0,
        [
            [5.2, 13.97],
            [5.2, 14.9],
            [3.55, 15.44],
            [3.55, 16.9],
            [2.48, 17.4],
            [2.28, 41.25],
            [3.25, 42],
            [3.72, 44.08],
            [4.12, 44.4],
            [4.12, 45.1],
            [1.92, 45.1],
            [1.73, 46.6],
            [1.18, 47.55],
            [0, 47.55]
        ],
        patina,
        32
    );
    for (const [y, r] of [
        [15.8, 3.63],
        [17.1, 3.15],
        [25.2, 2.59],
        [33.4, 2.51],
        [41.4, 2.69],
        [44.34, 4.14],
        [46.13, 4.05]
    ])
        mid.revolve(
            0,
            0,
            [
                [r - 0.28, y - 0.23],
                [r, y],
                [r, y + 0.25],
                [r - 0.28, y + 0.36]
            ],
            dark,
            28
        );
    for (let i = 0; i < 24; i++) {
        const a = (i * tau) / 24,
            c = Math.cos(a),
            s = Math.sin(a);
        mid.column(3.92 * c, 45.12, 3.92 * s, 0.084, 1.21, dark, 5);
        mid.column(3.15 * c, 42.23, 3.15 * s, 0.35, 1.84, bronze, 6);
        for (let j = 0; j < 3; j++) {
            const r = 2.49 - j * 0.066;
            for (let k = 0; k < 6; k++) {
                const y = 19.26 + j * 8 + k * 0.68;
                near.quad(
                    [c * r, y, s * r],
                    [c * r - 0.39 * s, y, s * r + 0.39 * c],
                    [c * r - 0.39 * s, y + 0.12, s * r + 0.39 * c],
                    [c * r, y + 0.12, s * r],
                    0xc2aa66
                );
            }
        }
    }
    // The gilded Génie balances on a globe, one foot lifted, torch aloft.
    base.revolve(
        0,
        0,
        [
            [0.41, 47.5],
            [1, 48.12],
            [0.78, 48.8],
            [0, 49.12]
        ],
        gold,
        12
    );
    base.bar([0, 49, 0], [0.26, 50.43, 0], 0.46, gold);
    base.bar([0.26, 50.3, 0], [-0.83, 50.1, 0.64], 0.45, gold);
    base.bar([-0.83, 50.1, 0.64], [-1.32, 50.76, 0.86], 0.31, gold);
    base.bar([0.26, 50.35, 0], [0.3, 51.57, 0], 0.87, gold);
    base.column(0.3, 51.55, 0, 0.36, 0.61, gold);
    for (const s of sides) {
        base.triangle(
            [0, 51.4, 0],
            [s * 1.93, 52.8, 1.02],
            [s * 1.4, 51.3, 0.77],
            gold
        );
        base.triangle(
            [0, 51.4, 0],
            [s * 1.4, 51.3, 0.77],
            [s * 0.78, 50.6, 0.89],
            0xe8a629
        );
        base.bar(
            [0.3, 51.42, 0],
            [s * 1.55, 51.5 + s * 0.87, -0.57],
            0.31,
            gold
        );
    }
    mid.column(1.55, 52.2, -0.57, 0.14, 0.95, gold);
    mid.column(1.55, 53.15, -0.57, 0.29, 0.45, 0xffdb72);
}

/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function squareContains(id, x, y, z) {
    const r = Math.hypot(x, z),
        side = Math.max(Math.abs(x), Math.abs(z));
    if (id === 'bastille') {
        if (y < 1.7) return r < 14.4;
        if (y < 6.85) return r < 9.25;
        if (y < 14) return side < 6.25;
        return r < (y < 17.5 ? 5.2 : y < 41.4 ? 2.49 : y < 46.5 ? 4.13 : 2);
    }
    if (
        y >= 0 &&
        side < (y <= 1.65 ? 4.6 : y < 6.71 ? 3.1 : 1.44 - 0.0215 * (y - 6.71))
    )
        return true;
    if (side > 75)
        return cities.some(
            ([u, v, h]) =>
                Math.abs(x - u) <= 3 && Math.abs(z - v) <= 3 && y <= h + 9.34
        );
    for (const t of fountains) {
        const d = Math.hypot(x, z - t),
            h = y - (t < 0 ? 2.22 : -1.26);
        if (h >= 0 && h < 9.49 && d < (h < 1.1 ? 9.3 : h < 5.7 ? 3.8 : 2.1))
            return true;
    }
    return (
        Math.abs(Math.abs(x) - 11.77) < 0.5 &&
        Math.abs(z) <= 64 &&
        Math.abs(z - 21 * Math.round(z / 21)) < 0.5 &&
        y < 8.13 - 0.027 * z
    );
}
