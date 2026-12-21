import {
    limestone,
    marble,
    clay,
    slate,
    glass,
    lead,
    gold,
    gravel,
    sandstone,
    sides,
    tau
} from './siteArchitecture.js';
/** @typedef {import('./siteArchitecture.js').SiteModel} Model */
/** @param {Model} m */
function church(m) {
    const { id, width: w, depth: d, height: h } = m.site,
        b = m.body,
        f = m.fine;
    const abbey = id === 'pierre',
        cathedral = id === 'louis',
        town = cathedral || id === 'notre';
    const nave = abbey ? 15 : town ? 21 : 10,
        wall = abbey ? 20 : town ? 19 : 10;
    const stone = town ? limestone : 0xc9a288;
    m.house(-w * 0.035, 0, w * 0.88, nave, wall, wall * 0.35, stone);
    m.house(w * 0.19, 0, nave * 1.12, d * 0.87, wall - 2, 5, stone);
    m.drum(w * 0.37, 0, nave * 0.56, wall - 2, stone, -7, 10);
    b.revolve(
        w * 0.37,
        0,
        [
            [nave * 0.59, wall - 2],
            [0.1, wall + 4]
        ],
        slate,
        10
    );
    for (const s of sides) {
        m.house(
            -w * 0.1,
            s * nave * 0.64,
            w * 0.69,
            nave * 0.34,
            wall * 0.54,
            3,
            stone
        );
        for (let x = -w * 0.4; x < w * 0.18; x += abbey ? 6 : 5) {
            const z = s * nave * 0.83;
            f.box(x, -4, z, 1.15, wall * 0.61 + 4, 1.8, stone);
            f.bar(
                [x, wall * 0.56, z],
                [x, wall * 0.9, s * nave * 0.48],
                0.86,
                stone
            );
            f.box(
                x,
                wall * 0.68,
                s * nave * 0.51,
                1.7,
                wall * 0.22,
                0.38,
                glass
            );
        }
    }
    const tx = -w * 0.405;
    for (const s of town ? sides : [0]) {
        const z = s * (cathedral ? 16 : 12),
            r = town ? 5.7 : abbey ? 6.8 : 4.2,
            top = town ? 27 : h - 10;
        m.block(tx, z, 2 * r, 2 * r, top, stone);
        for (const y of [top * 0.48, top - 6, top - 0.9])
            b.box(tx, y, z, 2 * r + 0.8, 0.55, 2 * r + 0.8, marble);
        for (const t of sides)
            for (const k of sides) {
                f.box(tx + t * r, top - 5, z + k * 1.6, 0.33, 3.8, 1.85, glass);
                f.box(tx + k * 1.6, top - 5, z + t * r, 1.85, 3.8, 0.33, glass);
            }
        if (abbey) {
            m.block(tx, z, 14, 14, h, slate, top, 0.35, 0.35);
            for (const i of sides)
                for (const j of sides)
                    b.revolve(
                        tx + i * 6,
                        z + j * 6,
                        [
                            [1.1, top],
                            [0, top + 5]
                        ],
                        slate,
                        6
                    );
        } else {
            b.revolve(
                tx,
                z,
                [
                    [r * 1.35, top],
                    [r * 0.89, top + 1.6],
                    [r * 0.63, top + 3],
                    [r * 0.85, top + 5],
                    [0.5, top + 9.4]
                ],
                slate,
                8
            );
            f.column(tx, top + 8, z, 0.18, 2.6, gold);
        }
    }
    if (town) {
        const r = cathedral ? 11 : 8,
            y = cathedral ? 32 : 25;
        m.drum(w * 0.17, 0, r, y, stone, wall, 16);
        m.dome(w * 0.17, 0, y, r * 1.07, h - y - 3, slate);
        b.column(w * 0.17, h - 4, 0, 1.15, 3.3, lead);
    }
}
/** @param {Model} m */
export function frenchSite(m) {
    const { id, width: w, depth: d } = m.site,
        b = m.body,
        f = m.fine;
    switch (id) {
        case 'lfpz':
        case 'lfsx': {
            const h = id === 'lfpz' ? 7 : 13;
            m.house(0, 0, w, d, 4.2, 0, id === 'lfpz' ? marble : 0x9a988a);
            m.block(0, 0, 6.1, 5.5, h, limestone, 4);
            m.block(0, 0, 7, 6, h + 2.7, glass, h, 8.7, 7.7);
            b.box(0, h - 0.3, 0, 9, 0.4, 8, lead);
            b.box(0, h + 2.7, 0, 9.3, 0.57, 8.2, marble);
            for (const s of sides) {
                for (let i = -3; i <= 3; i += 1.5)
                    f.bar(
                        [i, h, 3 * s],
                        [i * 1.2, h + 2.7, 3.87 * s],
                        0.15,
                        lead
                    );
                f.bar(
                    [-4.4, h + 1, 3.95 * s],
                    [4.4, h + 1, 3.95 * s],
                    0.11,
                    slate
                );
                for (const x of [-4, 0, 4])
                    f.column(x, h, 3.95 * s, 0.07, 1, slate);
            }
            f.column(2, h + 3, 0, 0.09, 3.2, lead);
            f.column(2, h + 6.2, 0, 0.16, 0.3, clay);
            break;
        }
        case 'grande':
        case 'petite': {
            const sign = id === 'grande' ? 1 : -1;
            m.shell(10, 0xc8886c, slate, 3.5);
            for (const [x, z, a] of [
                [-58, 58, 0],
                [-81, -21, -0.49],
                [60, -47, 1.08],
                [75, 20, 1.57],
                [0, 57, 0]
            ]) {
                const p = { x, z: z * sign, w: 15, d: 15, angle: a * sign };
                b.block(p, 9, 5, limestone);
                b.block({ ...p, w: 16, d: 16 }, 14, 5, slate, 9, 6);
                f.block({ ...p, w: 10, d: 5 }, 19, 0.4, lead);
                f.column(x, 19, z * sign, 0.28, 1.45, gold);
            }
            for (let j = -5; j <= 5; j++) {
                const a = j * 0.185;
                f.column(
                    -12 + 32 * Math.cos(a),
                    -2,
                    sign * (3 + 32 * Math.sin(a)),
                    0.52,
                    12.6,
                    marble
                );
            }
            break;
        }
        case 'armes': {
            const bronze = 0x456456;
            m.block(0, 0, 8, 4, 1.2, gravel);
            m.block(0, 0, 6, 3, 4, limestone, 1);
            b.box(0, 4, 0, 6.6, 0.4, 3.6, lead);
            for (const s of sides)
                for (const j of sides)
                    b.bar(
                        [s * 1.3, 4.4, j * 0.48],
                        [s * 1.1, 6, j * 0.47],
                        0.29,
                        bronze
                    );
            b.revolve(
                0,
                0,
                [
                    [0.2, 5.5, 0.1],
                    [1.9, 6, 0.64],
                    [1.65, 6.8, 0.57],
                    [0, 7]
                ],
                bronze,
                12
            );
            b.bar([-1, 6.4, 0], [-1.85, 7.8, 0], 0.72, bronze);
            b.box(-2, 7.35, 0, 1.15, 0.59, 0.53, bronze);
            b.column(0.15, 6.78, 0, 0.44, 1.42, bronze);
            b.column(0.15, 8.2, 0, 0.31, 0.52, bronze);
            f.bar([0.1, 7.9, 0], [-1, 7.54, 0.1], 0.21, bronze);
            break;
        }
        case 'orange': {
            // Recessed gallery with twin descending flights. The existing pond
            // and the palace's south parterre retain their own water and grade.
            m.block(-12, -63, 155, 18, 14, 0xbd9e76);
            b.box(-12, 14, -63, 157, 0.6, 19, gravel);
            for (let x = -84; x <= 60; x += 6) {
                f.box(x, 2, -53.9, 4, 7, 0.35, glass);
                f.column(x + 2.95, 0, -53, 0.37, 13, limestone);
                f.box(x, 8.9, -53.7, 3, 1, 0.46, glass);
            }
            for (const s of sides) {
                const x = -12 + s * 88;
                for (let j = 0; j < 42; j++) {
                    const z = -52 + j * 3,
                        top = Math.max(m.ground(x, z) + 0.45, 14.4 - j * 0.306);
                    m.block(x, z, 18, 3, top, limestone);
                    for (const k of sides)
                        b.box(x + 8.6 * k, top, z, 0.76, 1, 3, marble);
                }
                for (const k of sides) {
                    const x = -12 + s * 42,
                        z = 6 + k * 31;
                    m.paving(x, z, 56, 41, 0x829453, 0.29);
                    for (const side of sides)
                        for (let j = -3; j <= 3; j++) {
                            const u = x + j * 8,
                                v = z + side * 20;
                            m.tree(u, v, 3.5);
                            f.column(
                                u,
                                m.ground(u, v),
                                v,
                                0.64,
                                1.2,
                                0x657969,
                                6
                            );
                        }
                }
            }
            break;
        }
        case 'grand': {
            for (const [x, z, w, d] of [
                [-54, -63, 16, 55],
                [-20, -31, 84, 11],
                [13, -20, 19, 15],
                [11, 29, 12, 60],
                [28, 14, 50, 14],
                [29, 65, 50, 14],
                [14, 89, 17, 37]
            ]) {
                m.house(x, z, w, d, 7.1, 0, 0xd4a18c, lead);
                b.box(x, 7.2, z, w, 0.36, d, 0x85857e);
                for (const s of sides) {
                    const edge = z + s * (d / 2 - 0.2);
                    f.box(x, 7.56, edge, w, 0.87, 0.5, marble);
                    f.box(x, 8.05, edge, w + 0.2, 0.19, 0.68, limestone);
                    for (let i = 1.5; i < w; i += 3.8)
                        f.box(
                            x - w * 0.5 + i,
                            7.43,
                            edge,
                            0.43,
                            1.08,
                            0.64,
                            limestone
                        );
                }
            }
            m.block(13, -6, 20, 15, 7.6, limestone, 6.5);
            for (const x of [5, 8, 18, 21])
                for (let z = -12; z <= 0; z += 3)
                    m.drum(x, z, 0.44, 6.7, 0xd49786, -4, 8);
            for (let z = 8; z < 60; z += 13)
                for (const x of [-37, -14]) m.paving(x, z, 19, 10, 0x74884a);
            break;
        }
        case 'petit':
            m.house(6, 0, 26, 26, 12, 0, limestone);
            b.box(6, 12.2, 0, 27, 1, 27, gravel);
            for (const s of sides) {
                for (const z of [-8, -3, 3, 8])
                    m.drum(6 + s * 14, z, 0.57, 12, marble);
                b.box(6 + s * 14, 11.8, 0, 3.6, 0.75, 19, marble);
            }
            for (let i = 0; i < 8; i++)
                b.box(-10 - i, -2, 0, 1, 4 - i * 0.38, 18, limestone);
            break;
        case 'hamlet':
            m.house(-5, 0, 16, 12, 7, 5, limestone, 0x806344);
            m.house(8, -2, 9, 8, 6, 4, limestone, 0x907451);
            for (let x = -12; x <= 2; x += 3)
                f.box(x, -1, 6.12, 0.28, 8, 0.35, 0x653f2d);
            f.box(-5, 4, 6.4, 16, 0.22, 1.7, 0x644833);
            b.box(-8, 8, 1, 1.3, 5, 1.6, clay);
            break;
        case 'temple':
            m.drum(0, 0, 7, 0.85, marble);
            for (let i = 0; i < 12; i++)
                m.drum(
                    5.5 * Math.cos((tau * i) / 12),
                    5.5 * Math.sin((tau * i) / 12),
                    0.37,
                    8,
                    marble,
                    0.8,
                    10
                );
            m.drum(0, 0, 6.6, 9, limestone, 8, 32);
            m.dome(0, 0, 9, 6.3, 3, marble);
            m.drum(0, 0, 0.65, 3, marble, 0);
            break;
        case 'louis':
        case 'notre':
        case 'pierre':
        case 'martin':
        case 'trinite':
            church(m);
            break;
        case 'eau':
            m.drum(0, 0, 2.85, 16, limestone);
            b.revolve(
                0,
                0,
                [
                    [2.85, 15],
                    [5.3, 18],
                    [5.3, 22],
                    [0, 23]
                ],
                marble
            );
            b.column(0, 21, 0, 5.36, 0.42, lead);
            break;
        case 'tour':
            m.block(0, 0, 15, 10, 28, 0xba8d6a);
            for (const s of sides) {
                m.facade(0, s * 5, 14, 0, 0, 26, 4.5);
                m.facade(s * 7.5, 0, 10, Math.PI / 2, 0, 26);
                for (const k of sides) {
                    const x = s * 6.9,
                        z = k * 4.4;
                    m.drum(x, z, 1.4, 29, sandstone, -4, 8);
                    for (const h of [6, 12, 18, 24, 28.5])
                        f.column(x, h, z, 1.53, 0.28, limestone);
                }
            }
            for (const h of [6, 12, 18, 24, 27.5])
                b.box(0, h, 0, 15.7, 0.45, 10.7, limestone);
            m.block(0, 0, 14.4, 9.5, 33, slate, 28, 8, 0.5);
            break;
        case 'abbey':
            m.shell(11, limestone, 0x804d3d, 3);
            for (const s of sides)
                for (let j = -2; j <= 2; j++) {
                    f.column(j * 6, 0, 8 + s * 14, 0.58, 5.6, sandstone);
                    f.column(15 * s, 0, 8 + j * 5.2, 0.58, 5.6, sandstone);
                }
            for (const s of sides) {
                b.box(0, 5.6, 8 + s * 15, 34, 1.35, 4, clay);
                b.box(16 * s, 5.6, 8, 4, 1.35, 26, clay);
                for (const k of sides)
                    m.paving(s * 6, 8 + k * 5, 9, 7, 0x718a4b);
            }
            break;
        case 'spa':
            m.shell(9, 0xc58b77, lead, 2);
            m.house(-20, 5, 18, 76, 10, 4, sandstone);
            for (let z = -29; z < 40; z += 4)
                f.column(-30, -1, z, 0.42, 11.5, limestone);
            m.block(-31, 5, 7, 22, 12, marble, 10.5, 2, 18);
            for (let j = -2; j <= 2; j++) m.tree(-42, 5 + j * 13, 8);
            break;
        case 'piscine':
            m.house(0, 0, w, d, 9, 4, sandstone, lead);
            b.box(0, 12.78, 0, 26, 0.76, 5, glass);
            break;
        case 'ecclesia':
            m.shell(7, 0x8c4f39, 0x8b6550, 1);
            for (let i = -20; i <= 20; i += 2)
                f.box(i, 1, 9, 0.38, 7, 1, 0x9c5e3d);
            break;
        case 'velo':
            b.revolve(
                0,
                0,
                [
                    [64, -10, 50],
                    [65, 11, 52],
                    [62, 17, 50],
                    [52, 20, 42],
                    [30, 22, 24],
                    [0, 23]
                ],
                lead,
                60
            );
            b.revolve(
                0,
                0,
                [
                    [65, 5, 52],
                    [65.4, 11, 52.4],
                    [62.5, 15, 51]
                ],
                glass,
                60
            );
            for (let j = 0; j < 96; j++)
                f.bar(
                    [
                        64.6 * Math.cos((j * tau) / 96),
                        2,
                        52 * Math.sin((j * tau) / 96)
                    ],
                    [
                        65.5 * Math.cos((j * tau) / 96),
                        12,
                        52.5 * Math.sin((j * tau) / 96)
                    ],
                    0.56,
                    marble
                );
            m.tests.push(
                (x, z, y) =>
                    y <= 23 - 7 * ((x / 65) ** 2 + (z / 52) ** 2) &&
                    (x / 65) ** 2 + (z / 52) ** 2 < 1
            );
            break;
        case 'lycee':
        case 'chapel':
        case 'hotel': {
            m.shell(12, limestone, slate, 4);
            const z = id === 'lycee' ? -6 : 0;
            m.house(0, z, 22, 14, 15, 6, limestone);
            for (let x = -8; x <= 8; x += 4)
                f.column(x, -2, z - 7.5, 0.61, 16, marble);
            b.triangle(
                [-11, 15, z - 7.6],
                [11, 15, z - 7.6],
                [0, 19, z - 7.6],
                limestone
            );
            if (id === 'hotel') {
                m.drum(0, 0, 4, 22, slate, 18, 8);
                m.dome(0, 0, 22, 4, 5, slate);
            }
            break;
        }
        case 'jouffroy':
        case 'francois':
        case 'bithaine':
        case 'brottes': {
            m.shell(9, sandstone, clay, 3);
            m.house(
                0,
                -d * 0.21,
                w * 0.93,
                Math.min(11, d),
                10,
                5,
                limestone,
                clay
            );
            m.drum(w * 0.29, 0, 2.7, 13, sandstone, -7, 8);
            b.revolve(
                w * 0.29,
                0,
                [
                    [3, 13],
                    [0, 18]
                ],
                slate,
                8
            );
            for (const s of sides)
                f.box(s * w * 0.33, 11, 0, 1.5, 5, 1.1, clay);
            break;
        }
        default:
            return false;
    }
    return true;
}
