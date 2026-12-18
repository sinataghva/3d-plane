import {
    limestone,
    marble,
    glass,
    lead,
    slate,
    gold,
    tile,
    sides,
    tau
} from './siteArchitecture.js';
/** @typedef {import('./siteArchitecture.js').SiteModel} Model */

// Brick piers, paired colonnettes and the upper pavilion are full geometry.
// Keep the intricate tiles and ironwork confined to the close facade batch.
/** @param {Model} m */
export function gardenGate(m) {
    const b = m.body,
        f = m.fine,
        brick = 0xd6a368,
        timber = 0x9b5932,
        iron = 0x382f2a,
        cobalt = 0x243b80,
        roof = 0xb3b9ba;
    for (const s of sides) {
        m.block(s * 4.44, 0, 2.28, 6, 11.02, brick);
        m.block(s * 10.86, 0, 3.28, 6, 10.05, brick);
        m.arch(s * 7.4, 0, 4.52, 1.82, 6, limestone);
        m.block(s * 7.4, 0, 3.64, 6, 10.05, brick, 6.59);
        b.box(s * 8.6, 10.05, 0, 7.86, 0.34, 6.45, limestone);
        b.box(s * 8.6, 10.39, 0, 7.9, 0.18, 6.56, lead);
        for (const z of sides) {
            for (const x of [3.89, 5, 9.82, 10.94]) {
                const u = s * x,
                    v = z * 3.13;
                b.box(u, -0.52, v, 1.07, 2.14, 1.05, 0xb7a286);
                b.revolve(
                    u,
                    v,
                    [
                        [0.54, 1.62],
                        [0.54, 1.8],
                        [0.43, 1.93],
                        [0.41, 7.58],
                        [0.45, 7.68],
                        [0.54, 7.85],
                        [0.54, 8.24]
                    ],
                    0xe7b975,
                    12
                );
                for (const y of [2, 7.17, 7.58, 8.17])
                    f.column(u, y, v, 0.486, 0.105, 0xb78452, 12);
            }
            b.box(s * 8.9, 8.32, z * 3.24, 7.15, 0.85, 0.66, cobalt);
            b.box(s * 8.9, 9.22, z * 3.22, 7.15, 0.85, 0.58, tile);
            b.box(s * 7.4, 6.64, z * 3.03, 3.6, 1.57, 0.14, 0x308794);
            for (let j = 0; j < 7; j++) {
                const x = s * (5.9 + j);
                const y = 9.64;
                for (let k = 0; k < 8; k++) {
                    const a = (k * tau) / 8;
                    f.triangle(
                        [x, y, z * 3.55],
                        [
                            x + 0.36 * Math.cos(a),
                            y + 0.36 * Math.sin(a),
                            z * 3.55
                        ],
                        [
                            x + 0.36 * Math.cos(a + tau / 8),
                            y + 0.36 * Math.sin(a + tau / 8),
                            z * 3.55
                        ],
                        k % 2 ? 0xf9cd73 : 0xe98d76
                    );
                }
            }
        }
    }
    m.arch(0, 0, 6.52, 3.3, 6, limestone);
    m.block(0, 0, 6.6, 6, 11.02, brick, 10.07);
    for (const [x, r, y] of [
        [0, 3.3, 6.52],
        [-7.4, 1.82, 4.52],
        [7.4, 1.82, 4.52]
    ]) {
        // Side doors and an arched fanlight over the open main passage.
        for (const z of sides) {
            const pt = (j = 0, radius = r) => [
                x + radius * Math.cos((j * Math.PI) / 28),
                y + radius * Math.sin((j * Math.PI) / 28),
                z * 3.12
            ];
            for (let j = 0; j < 28; j++) {
                f.bar(pt(j, r + 0.12), pt(j + 1, r + 0.12), 0.27, 0xdac6a0);
                f.bar(pt(j, r + 0.34), pt(j + 1, r + 0.34), 0.14, cobalt);
            }
        }
        for (let i = 0; i < 16; i++) {
            const a = (tau * i) / 32;
            f.bar(
                [x, y, 1.68],
                [x + r * Math.cos(a), y + r * Math.sin(a), 1.68],
                0.077,
                iron
            );
        }
        for (const radius of [r * 0.34, r * 0.7, r])
            for (let i = 0; i < 24; i++) {
                const point = (k = 0) => [
                    x + radius * Math.cos((k * Math.PI) / 24),
                    y + radius * Math.sin((k * Math.PI) / 24),
                    1.69
                ];
                f.bar(point(i), point(i + 1), 0.093, iron);
            }
        b.box(x, y - 0.18, 1.67, r * 2, 0.24, 0.21, iron);
        for (const s of sides) {
            const w = x === 0 ? 0.81 : r;
            const u = x + s * (r - w / 2);
            b.box(u, -0.24, 1.69, w, 1.22, 0.23, iron);
            for (const k of sides)
                b.box(
                    u + k * (w / 2 - 0.07),
                    0.88,
                    1.7,
                    0.14,
                    y - 0.87,
                    0.19,
                    iron
                );
            for (let j = 0; j < 5; j++) {
                const v = 0.9 + (j * (y - 0.93)) / 5;
                const H = (y - 0.93) / 5;
                for (const k of sides) {
                    f.bar(
                        [u, v, 1.69],
                        [u + k * w * 0.46, v + H * 0.5, 1.69],
                        0.085,
                        iron
                    );
                    f.bar(
                        [u, v + H, 1.69],
                        [u + k * w * 0.46, v + H * 0.5, 1.69],
                        0.085,
                        iron
                    );
                }
            }
        }
    }
    m.block(0, 0, 9.1, 6.3, 16.9, brick, 11.02);
    for (const s of sides) {
        b.box(0, 10.39, s * 3.16, 10.89, 0.63, 0.36, cobalt);
        b.box(0, 16.04, s * 3.23, 9.12, 0.84, 0.21, cobalt);
        for (const x of [-2.57, 0, 2.57]) {
            const w = x === 0 ? 2.36 : 1.55;
            b.box(x, 11.33, s * 3.24, w, 3.44, 0.22, timber);
            f.box(x, 11.57, s * 3.39, w - 0.25, 3.07, 0.1, glass);
            for (const k of [-1, 0, 1])
                f.box(
                    x + k * w * 0.28,
                    11.54,
                    s * 3.47,
                    0.075,
                    3.14,
                    0.085,
                    timber
                );
            for (let i = 0; i < 10; i++) {
                const p = (j = 0) => [
                    x + w * 0.5 * Math.cos((j * Math.PI) / 10),
                    14.77 + w * 0.5 * Math.sin((j * Math.PI) / 10),
                    s * 3.41
                ];
                f.triangle(
                    [x, 14.77, s * 3.41],
                    p(i),
                    p(i + 1),
                    [0xefb745, 0x198777, 0x902f44, 0x3e68ae][i % 4]
                );
                f.bar(p(i), p(i + 1), 0.12, timber);
            }
            f.box(x, 13.66, s * 3.46, w, 0.13, 0.14, timber);
        }
    }
    b.box(0, 16.9, 0, 9.72, 0.44, 6.97, tile);
    b.box(0, 17.34, 0, 10, 0.23, 7.2, lead);
    // Curved sheet-metal roof, lantern windows and three spires.
    for (let i = 0; i < 12; i++) {
        const edge = (j = 0, s = 1) => [
            s * 4.62,
            17.57 + 1.36 * Math.sin((Math.PI * j) / 12),
            3.49 * Math.cos((Math.PI * j) / 12)
        ];
        b.quad(edge(i), edge(i, -1), edge(i + 1, -1), edge(i + 1), roof);
        for (const s of sides)
            b.triangle([s * 4.62, 17.57, 0], edge(i, s), edge(i + 1, s), roof);
    }
    b.box(0, 18.48, 0, 5.97, 1.27, 3.84, glass);
    for (const s of sides)
        for (let i = -6; i <= 6; i++)
            f.box(i * 0.49, 18.59, s * 1.95, 0.088, 1.18, 0.12, timber);
    b.box(0, 19.75, 0, 6.54, 0.22, 4.39, lead);
    for (const x of [-4.3, 0, 4.3]) {
        const y = x === 0 ? 19.97 : 17.57,
            r = x === 0 ? 1.13 : 0.64;
        b.revolve(
            x,
            0,
            [
                [r, y],
                [r * 0.5, y + 0.46],
                [0.13, y + 1.37],
                [0.09, y + 1.72],
                [0, y + 2.35]
            ],
            roof,
            14
        );
        f.column(x, y + 1.43, 0, 0.19, 0.28, gold);
    }
}

// The west front of the former police headquarters faces Mashq Square.
// Keep the long perimeter wings and the intervening courts on their source rings.
/** @param {Model} m */
export function shahrbani(m) {
    const b = m.body,
        f = m.fine,
        ashlar = 0xd6cdb9,
        relief = 0xb6ab91,
        ochre = 0xc39c66;
    m.shell(14.55, 0xd4b383, 0xb7ac94, 0.85);
    const parapet = (x = 0, y = 0, z = 0, w = 1) => {
        const n = Math.floor(w / 1.63);
        b.box(x, y, z, w, 0.36, 1.08, marble);
        for (let i = 0; i < n; i++) {
            const u = x + w * ((i + 0.5) / n - 0.5);
            b.box(u, y + 0.36, z, 1.24, 0.51, 0.76, ashlar);
            b.box(u, y + 0.87, z, 0.76, 0.54, 0.76, ashlar);
            f.box(u, y + 0.62, z + 0.39, 0.21, 0.65, 0.06, relief);
        }
        for (let i = 0; i < n * 3; i++)
            f.box(
                x + w * ((i + 0.5) / (3 * n) - 0.5),
                y - 0.27,
                z + 0.42,
                0.24,
                0.31,
                0.34,
                marble
            );
    };
    if (m.site.id === 'ministry') {
        // Building No. 2 faces the square from the north.
        m.block(0, 21, 23, 5, 16.9, ashlar);
        for (let j = -2; j <= 2; j++) {
            b.box(j * 4, 2, 23.61, 2.52, 10, 0.26, glass);
            f.box(j * 4, 7.15, 23.82, 2.6, 0.33, 0.23, ochre);
            m.drum(j * 4 - 2, 24.3, 0.52, 14, marble, -3, 12);
        }
        m.drum(10, 24.3, 0.52, 14, marble, -3, 12);
        b.box(0, 13.8, 24.3, 22.64, 1.8, 3.54, ashlar);
        parapet(0, 16.9, 23, 23.4);
        for (const s of sides) parapet(s * 47, 15.4, 21.5, 34);
        return;
    }
    // Project the centre forward from the existing wall, with a deep shadow
    // between the colonnade and the tall wood-framed windows behind it.
    m.block(0, 0.65, 24, 5.3, 18.48, 0xd3b382);
    m.block(0, 6.45, 39, 12.9, 3.68, ashlar);
    m.block(0, 6.36, 20.6, 7.64, 19.36, ashlar, 16.54);
    b.box(0, 16.43, 6.6, 21.3, 0.25, 7.86, relief);
    parapet(0, 19.36, 9.78, 21.3);
    b.box(0, 19.62, 9.87, 7.8, 1.24, 1.18, marble);
    for (const s of sides) {
        const x = s * 15.3;
        m.block(x, 4.44, 10, 12.48, 21.17, ashlar);
        b.box(x, 3.74, 10.76, 5.83, 15.93, 0.27, ochre);
        for (let k = 0; k < 4; k++) {
            const w = 4.4 - k * 0.72;
            f.box(
                x,
                4,
                10.93 + 0.055 * k,
                w,
                14.4 - 0.54 * k,
                0.13,
                k === 3 ? glass : 0xb78d5a - k * 0x080704
            );
        }
        b.box(x, 19.34, 4.44, 10.38, 0.35, 12.86, relief);
        parapet(x, 21.17, 10.31, 10.45);
        for (let i = 0; i < 11; i++) {
            const u = x + i * 0.86 - 4.3;
            f.block(
                { x: u, z: 10.81, w: 0.68, d: 0.34, angle: 0 },
                19.86,
                0.68,
                marble,
                0.21,
                0.36
            );
        }
        // Opposed runs rise to the central platform, leaving the relief clear.
        for (let j = 0; j < 16; j++) {
            const u = s * (10.44 + j * 0.56);
            m.block(u, 14.62, 0.56, 4.4, 3.68 - j * 0.218, marble);
            b.box(u, 3.68 - j * 0.218, 16.65, 0.56, 0.67, 0.47, ashlar);
        }
        for (let j = 0; j < 6; j++) {
            const u = s * (27 + j * 12.7),
                v = -4.15;
            b.box(u, -3, v, 1.46, 18.63, 1.14, ashlar);
            b.box(u, 14.2, v, 2.16, 1.11, 1.62, marble);
            if (j % 2 === 0) m.tree(u, 7, 9.5, true);
        }
        // Long, pale parapet bands over the wings.
        b.box(s * 60, 15.38, -4.43, 78.5, 0.51, 1.1, ashlar);
        for (let j = 0; j < 4; j++) {
            const u = s * (0.48 + j * 0.87);
            f.bar(
                [u, 20.03, 10.54],
                [u + s * 0.92, 20.17, 10.54],
                0.27,
                relief
            );
            f.bar(
                [u, 20.33, 10.54],
                [u + s * 0.92, 20.47, 10.54],
                0.23,
                relief
            );
        }
    }
    // Winged roundel in relief above the inscription.
    for (let i = 0; i < 24; i++) {
        const pt = (j = 0) => [
            0.45 * Math.cos((j * tau) / 24),
            20.23 + 0.45 * Math.sin((j * tau) / 24),
            10.57
        ];
        f.bar(pt(i), pt(i + 1), 0.124, relief);
    }
    f.column(0, 20.33, 10.64, 0.15, 0.4, relief, 8);
    f.block(
        { x: 0, z: 10.65, w: 0.6, d: 0.17, angle: 0 },
        19.64,
        0.59,
        relief,
        0.21,
        0.23
    );
    for (const s of sides) {
        for (let j = 0; j < 12; j++) {
            const u = s * (0.47 + j * 0.27);
            f.bar(
                [u, 20.39, 10.56],
                [u + s * 0.29, 19.93 + j * 0.018, 10.58],
                0.125,
                relief
            );
        }
        f.bar(
            [s * 0.08, 20.46, 10.61],
            [s * 0.38, 20.62, 10.63],
            0.088,
            relief
        );
    }
    // Stepped surrounds of the tall windows on each side of the portico.
    for (const s of sides) {
        for (let j = 0; j < 4; j++) {
            const w = 4.2 - j * 0.68,
                y = 18.07 - j * 0.54;
            for (const k of sides)
                f.box(
                    s * 15.3 + (k * w) / 2,
                    4.35,
                    11.2,
                    0.18,
                    y - 4.35,
                    0.21,
                    ashlar
                );
            f.box(s * 15.3, y, 11.21, w + 0.18, 0.18, 0.21, ashlar);
        }
    }
    for (const x of [-6.6, 0, 6.6]) {
        b.box(x, 3.68, 3.42, 3.54, 4.67, 0.32, 0x815637);
        b.box(x, 8.35, 3.46, 4.19, 0.47, 0.47, marble);
        for (const s of sides) {
            f.box(x + s * 1.86, 3.68, 3.62, 0.28, 4.68, 0.37, ashlar);
            f.box(x + s * 0.88, 5.84, 3.61, 1.39, 2.13, 0.13, glass);
            f.box(x + s * 0.88, 4.08, 3.61, 1.39, 1.45, 0.14, ochre);
            f.box(x + s * 0.14, 5.16, 3.73, 0.085, 0.57, 0.1, gold);
        }
        b.box(x, 9.44, 3.39, 3.67, 5.6, 0.27, glass);
        for (let j = -1; j <= 1; j++)
            f.box(x + j * 0.92, 9.41, 3.62, 0.12, 5.69, 0.2, 0x855937);
        for (const y of [10.64, 13.82])
            f.box(x, y, 3.64, 3.84, 0.12, 0.17, ochre);
    }
    for (const x of [-9.25, -3.08, 3.08, 9.25]) {
        const z = 9.25;
        m.drum(x, z, 0.68, 14.1, marble, 3.68, 24);
        for (let j = 0; j < 18; j++) {
            const a = (tau * j) / 18;
            f.column(
                x + 0.679 * Math.cos(a),
                4.63,
                z + 0.679 * Math.sin(a),
                0.068,
                8.47,
                ashlar,
                5
            );
        }
        for (const y of [3.7, 4.18, 13.11, 13.58, 14.07])
            b.column(x, y, z, y < 4 ? 1.09 : 0.93, 0.42, ashlar, 16);
        // Paired kneeling bulls support the lintel.
        for (const s of sides) {
            const u = x + s * 1.04;
            b.block(
                { x: x + s * 0.6, z, w: 1.55, d: 1.62, angle: 0 },
                14.49,
                0.82,
                relief,
                1.16,
                1.26
            );
            b.revolve(
                u,
                z,
                [
                    [0.42, 14.98],
                    [0.62, 15.79],
                    [0.54, 16.14],
                    [0.25, 16.42]
                ],
                ashlar,
                9
            );
            b.box(u + s * 0.44, 15.43, z, 0.74, 0.46, 0.74, marble);
            for (const k of sides) {
                f.bar(
                    [u, 16, z + k * 0.32],
                    [u + s * 0.26, 16.44, z + k * 0.61],
                    0.24,
                    relief
                );
                f.box(
                    u + s * 0.28,
                    15.85,
                    z + k * 0.46,
                    0.18,
                    0.13,
                    0.15,
                    slate
                );
            }
        }
        b.box(x, 15.37, z, 1.09, 1.15, 1.83, marble);
    }
    m.block(0, 14.52, 20.32, 4.28, 4.34, ashlar);
    b.box(0, 1.04, 16.71, 17.05, 2.74, 0.22, relief);
    parapet(0, 4.34, 16.35, 20.45);
    for (let i = 0; i < 12; i++) {
        const x = (i - 5.5) * 1.38,
            s = Math.sign(x);
        f.block(
            { x, z: 16.91, w: 0.98, d: 0.26, angle: 0 },
            1.19,
            1.47,
            ashlar,
            0.62,
            0.34
        );
        f.box(x, 2.66, 16.94, 0.5, 0.61, 0.32, ashlar);
        f.box(x - s * 0.26, 2.91, 16.99, 0.16, 0.17, 0.22, marble);
        f.bar(
            [x + s * 0.26, 2.5, 17.1],
            [x + s * 0.41, 1.99, 17.1],
            0.17,
            marble
        );
        f.bar(
            [x + 0.26 * s, 1.96, 17.1],
            [x - 0.25 * s, 1.32, 17.1],
            0.12,
            marble
        );
        f.box(x, 3.27, 16.94, 0.59, 0.22, 0.38, marble);
        f.bar(
            [x + s * 0.21, 2.59, 17.09],
            [x - s * 0.51, 2.04, 17.09],
            0.19,
            marble
        );
        f.bar(
            [x - s * 0.53, 1.23, 17.04],
            [x - s * 0.53, 3.49, 17.04],
            0.085,
            marble
        );
    }
}
