import { gardenGate, shahrbani } from './mashqSquare.js';
import {
    limestone,
    marble,
    clay,
    slate,
    glass,
    lead,
    gold,
    tile,
    shade,
    gravel,
    sandstone,
    sides,
    tau
} from './siteArchitecture.js';
/** @typedef {import('./siteArchitecture.js').SiteModel} Model */

// Archival reconstruction, western entrance facing the fountain axis.
// The garden ends before the present residential street. Its old boundary
// is uncertain, so keep both the bazaar and the current shrine perimeter.
/** @param {Model} m */
function mausoleum(m) {
    const b = m.body,
        f = m.fine,
        stone = 0xf5f2e7,
        granite = 0x333739;
    m.paving(0, 30, 65, 112, 0xcbbb9e, 0.26);
    // Meet the end of the residential street without covering its surface.
    m.paving(-5, 91.6, 6, 11.2, 0xcbbb9e, 0.18);
    for (const s of sides) {
        m.paving(s * 20, 55, 17, 56, 0x6a854e, 0.41);
        m.paving(s * 25, 1, 7, 38, 0x728950, 0.43);
        for (let i = 0; i < 10; i++) {
            const z = -18 + i * 11;
            m.tree(30 * s, z, 8 + (i % 3), true);
            if (i >= 5) m.tree(14 * s, z, 6, true);
        }
        for (const z of [29, 47, 65, 83]) {
            const x = 10 * s,
                y = m.ground(x, z);
            f.column(x, y, z, 0.11, 3.8, slate);
            f.column(x, y + 3.8, z, 0.36, 0.65, marble);
        }
        for (let j = 0; j < 14; j++) {
            const z = -20 + 8 * j,
                y = m.ground(32 * s, z);
            b.box(32 * s, y - 1, z, 0.65, 2.4, 8, limestone);
            f.box(32 * s, y + 1.4, z, 0.9, 0.18, 8, marble);
            f.box(32 * s, y, z - 4, 1.3, 2, 1.3, stone);
        }
    }
    m.pool(0, 55, 10, 42);
    const water = m.ground(0, 55) + 0.46;
    for (let j = -4; j <= 4; j++)
        for (const s of sides) {
            const z = 55 + j * 4;
            f.revolve(
                2.6 * s,
                z,
                [
                    [0.27, water],
                    [0.12, water + 1.4],
                    [0.05, water + 2.35],
                    [0, water + 2.65]
                ],
                0xb9e8ea,
                6
            );
        }
    // The white marble chamber stands on a dark, stepped stone terrace.
    m.block(0, 0, 43, 40, 1.32, granite);
    m.block(0, 0, 40, 37, 2.52, 0x414442, 1.32);
    m.block(0, 0, 37, 35, 2.8, stone, 2.52);
    for (let j = 0; j < 13; j++)
        m.block(0, 17.92 + j * 0.81, 18, 0.81, 2.8 - j * 0.19, stone);
    for (const s of sides) {
        m.block(s * 10, 22.7, 2, 10.6, 2.88, granite);
        b.box(s * 10, 2.88, 22.7, 2.16, 0.19, 10.6, stone);
        // Low side galleries at the back leave the front steps unobstructed.
        m.block(s * 20, -13, 15, 4, 8.48, stone);
        b.box(s * 20, 2.82, -10.93, 14.8, 4.75, 0.15, shade);
        for (let j = 0; j < 3; j++) {
            const x = s * (15 + 5 * j);
            m.arch(x, -9.5, 5.86, 1.52, 3, stone);
            m.block(x, -9.5, 3.04, 3, 8.48, stone, 7.63);
            for (const k of sides)
                m.block(x + k * 2.01, -9.5, 0.98, 3, 8.48, stone);
        }
        m.block(s * 20, -11.5, 15.36, 7.45, 8.76, marble, 8.48);
    }
    const radius = 4.3,
        spring = 16.25;
    m.block(0, -2.55, 25, 19.9, 23.5, stone, 2.8);
    for (const s of sides) {
        m.block(s * 8.4, 9.95, 8.2, 5.1, 23.5, stone, 2.8);
        b.box(s * 8.4, 2.8, 12.55, 8.2, 0.78, 0.2, granite);
        // A single tall, recessed bronze grille on each side.
        b.box(s * 12.53, 5.95, 0, 0.11, 15, 2.15, shade);
        for (const z of [-1.17, 1.17])
            f.box(s * 12.68, 5.75, z, 0.39, 15.42, 0.25, marble);
        for (let i = 0; i < 20; i++)
            f.box(s * 12.63, 6.12 + i * 0.75, 0, 0.13, 0.06, 2.1, 0x968769);
        f.box(s * 12.79, 5.73, 0, 0.62, 0.22, 2.7, stone);
        for (let j = 0; j < 18; j++) {
            const y = 3.82 + j * 1.08;
            for (const k of sides)
                f.box(s * 12.51, y, k * 6.86, 0.035, 0.038, 11.22, 0xcac6b9);
            f.box(s * 8.4, y, 12.51, 8.18, 0.038, 0.035, 0xcac6b9);
        }
        m.block(s * 5.15, 12.74, 1.55, 0.48, 23.54, marble, 2.8);
    }
    m.arch(0, 9.95, spring, radius, 5.1, stone);
    m.block(0, 9.95, 8.6, 5.1, 23.5, stone, 20.8);
    b.box(0, 2.8, 7.46, 8.6, spring - 2.8, 0.15, shade);
    for (let j = 0; j < 28; j++) {
        const point = (k = 0, r = radius, z = 7.55) => [
            r * Math.cos((Math.PI * k) / 28),
            spring + r * Math.sin((Math.PI * k) / 28),
            z
        ];
        b.triangle([0, spring, 7.55], point(j), point(j + 1), shade);
        f.bar(point(j, 4.48, 12.65), point(j + 1, 4.48, 12.65), 0.34, 0xd1cabc);
    }
    f.box(0, 2.82, 7.64, 6.5, 9, 0.15, 0x51483e);
    for (let i = -9; i <= 9; i++) {
        const x = i * 0.43;
        f.box(
            x,
            2.86,
            7.77,
            0.066,
            spring - 2.86 + Math.sqrt(radius ** 2 - x * x),
            0.09,
            0xb29a68
        );
    }
    for (let i = 0; i < 19; i++)
        f.box(0, 3.1 + i * 0.7, 7.83, 8.46, 0.06, 0.085, 0x9a885b);
    // A shallow spherical cap above a short drum. Keep its silhouette low
    // enough for the front parapet to screen the drum from the steps.
    m.block(0, 0, 25.32, 25.32, 23.94, marble, 23.5);
    m.drum(0, 0, 7.1, 24.52, stone, 23.94, 48);
    m.drum(0, 0, 6.74, 25.87, glass, 24.52, 48);
    for (let i = 0; i < 16; i++) {
        const a = (tau * i) / 16;
        b.block(
            {
                x: 6.7 * Math.cos(a),
                z: 6.7 * Math.sin(a),
                w: 0.42,
                d: 1.04,
                angle: a
            },
            24.52,
            1.35,
            stone
        );
    }
    m.drum(0, 0, 7.05, 26.16, stone, 25.87, 48);
    const cap = Array.from({ length: 11 }, (_, i) => {
        const r = 7.05 * (1 - i / 10);
        return [r, 26.16 + 1.98 * (1 - (r / 7.05) ** 2)];
    });
    b.revolve(0, 0, cap, 0xfffdf5, 48);
    m.tests.push(
        (x, z, y) =>
            y >= 26.16 && y <= 28.14 - (1.98 * (x * x + z * z)) / 7.05 ** 2
    );
}

/** @param {Model} m */
function shrine(m) {
    const b = m.body,
        f = m.fine;
    // The mapped outline steps around the northern and south-eastern courts.
    for (const [x, z, w, d] of [
        [-48, 27, 79, 141],
        [39, -26, 90, 151],
        [40, -79, 88, 49]
    ])
        m.paving(x, z, w, d, 0xdacdb4, 0.21);
    for (const [x, z, w, d] of [
        [-83, -15.75, 9, 52.5],
        [-83, 32.5, 9, 22],
        [-83, 77.25, 9, 45.5],
        [-49, 97, 76, 10],
        [-13, 78, 10, 45],
        [7, 49, 45, 10],
        [63, 49, 45, 10],
        [81, -25, 10, 151],
        [41, -98, 90, 11],
        [1, -74, 10, 48],
        [-43, -39, 80, 10],
        [29, -42, 49, 12],
        [-43, 51, 47, 9],
        [-8, -5, 12, 59]
    ]) {
        m.block(x, z, w, d, 8, limestone);
        b.box(x, 8, z, w + 0.45, 0.66, d + 0.45, tile);
        const horizontal = w > d,
            l = Math.max(w, d);
        for (let i = -l / 2 + 3; i < l / 2; i += 5) {
            const u = horizontal ? x + i : x,
                v = horizontal ? z : z + i;
            f.box(
                u,
                0.56,
                v,
                horizontal ? 3.9 : w + 0.25,
                5.45,
                horizontal ? d + 0.25 : 3.9,
                glass
            );
            f.box(
                u,
                5.8,
                v,
                horizontal ? 2.45 : w + 0.28,
                1,
                horizontal ? d + 0.28 : 2.45,
                0x28738b
            );
            f.box(
                u,
                6.8,
                v,
                horizontal ? 1.1 : w + 0.31,
                0.66,
                horizontal ? d + 0.31 : 1.1,
                tile
            );
        }
    }
    for (const [x, z, r, h, c] of [
        [-34, 21, 11, 32, gold],
        [27, 1, 9.3, 26, 0x1d969c],
        [20, -62, 8, 24, tile]
    ]) {
        m.block(x, z, r * 2.7, r * 2.7, 11, limestone);
        m.drum(x, z, r * 0.92, 16, tile, 10);
        b.column(x, 15, z, r * 0.96, 0.78, gold, 32);
        m.dome(x, z, 16, r, h - 16, c);
        for (let j = 0; j < 24; j++) {
            const a = (tau * j) / 24;
            f.column(
                x + r * 0.923 * Math.cos(a),
                11,
                z + r * 0.923 * Math.sin(a),
                0.28,
                3.8,
                marble,
                5
            );
        }
    }
    for (const s of sides) {
        const x = -34 + s * 16,
            z = 6;
        m.drum(x, z, 2.13, 32, tile, -6, 16);
        for (const y of [10, 17, 24, 29, 31])
            b.column(x, y, z, 2.34, 0.66, gold, 16);
        b.revolve(
            x,
            z,
            [
                [2.1, 25],
                [3.4, 27],
                [3.4, 28],
                [2.1, 28.2]
            ],
            gold,
            20
        );
        m.dome(x, z, 32, 2.38, 4, gold);
    }
    for (const [x, z] of [
        [-34, 3],
        [35, 42],
        [48, -88]
    ]) {
        for (const s of sides) m.block(x + s * 7, z, 4, 7, 18, tile);
        m.arch(x, z, 9, 5, 7, tile);
        m.block(x, z, 10, 7, 18, tile, 14.25);
        b.box(x, 18, z, 19, 0.49, 7.5, gold);
        for (let j = -3; j <= 3; j++)
            f.box(x + j * 2, 15, z, 1.1, 1.4, 7.13, 0x58a5ac);
    }
    // Leave the two western passages open. The walks meet the marble
    // terrace just outside its rear corners at the existing street grade.
    for (const z of [16, 49]) {
        m.paving(-91, z, 25, 9, 0xcbbb9e, 0.29);
        m.block(-83, z, 13, 18, 15.1, tile, 10);
        for (const s of sides) {
            m.block(-83, z + 7 * s, 13, 3.8, 10, tile);
            f.box(-89.61, 0.3, z + 5.4 * s, 0.27, 10, 0.42, marble);
            f.box(-89.65, 0.3, z + 8.45 * s, 0.26, 14.4, 0.33, marble);
            m.tree(-94, z + 6 * s, 7.6, true);
            m.tree(-70, z + 6 * s, 6.8, true);
        }
        for (let i = 0; i < 16; i++) {
            const arc = (j = 0, x = 0) => [
                x,
                5 + 5 * Math.sin((Math.PI * j) / 16),
                z + 5 * Math.cos((Math.PI * j) / 16)
            ];
            const p = arc(i, -89.55),
                q = arc(i + 1, -89.55),
                u = arc(i, -76.45),
                v = arc(i + 1, -76.45);
            b.quad(p, q, v, u, limestone);
            for (const [a, c] of [
                [p, q],
                [u, v]
            ])
                b.quad(a, c, [c[0], 10, c[2]], [a[0], 10, a[2]], tile);
            f.bar(p, q, 0.28, gold);
        }
        m.tests.push(
            (x, v, y) =>
                Math.abs(x + 83) < 6.5 &&
                Math.abs(v - z) < 5.1 &&
                y > 5 &&
                y < 10 &&
                (v - z) ** 2 + (y - 5) ** 2 > 25
        );
        for (let i = -3; i <= 3; i++) {
            f.box(-89.6, 11, z + i * 2, 0.24, 2.4, 1.4, 0x378b9c);
            f.bar(
                [-89.8, 11, z + i * 2 - 0.67],
                [-89.8, 13.4, z + i * 2 + 0.67],
                0.24,
                gold
            );
        }
        b.box(-83, 15.1, z, 14, 0.62, 19, limestone);
    }
    for (const [x, z, r] of [
        [-34, 21, 11],
        [27, 1, 9.3],
        [20, -62, 8]
    ]) {
        for (const s of sides) {
            f.box(x, 9.6, z + r * s * 1.35, r * 2.74, 0.81, 0.38, tile);
            f.box(x + r * s * 1.35, 9.6, z, 0.41, 0.81, r * 2.74, tile);
            m.facade(x, z + r * s * 1.35, r * 2.6, 0, 0, 9, 3.8);
            m.facade(x + r * s * 1.35, z, r * 2.6, Math.PI / 2, 0, 9, 3.8);
        }
        b.column(x, 10.8, z, r * 1.19, 0.96, 0x296979, 24);
    }
    m.pool(-46, -17, 18, 8);
    m.pool(-49, 73, 23, 9);
    m.pool(56, -5, 8, 23);
    for (const s of sides)
        for (let i = 0; i < 5; i++) m.tree(-64 + i * 9, 73 + s * 13, 6, true);
}

/** @param {Model} m */
export function iranianSite(m) {
    const { id, width: w, depth: d } = m.site,
        b = m.body,
        f = m.fine;
    switch (id) {
        case 'reza':
            mausoleum(m);
            break;
        case 'rey':
            shrine(m);
            break;
        case 'toghrol':
            // A single annulus joins the inner cylinder to the 24 brick ribs.
            // Each edge is shared by adjacent strips, including the cornice.
            for (let i = 0; i < 48; i++) {
                const profile = (j = 0) => {
                    const a = (tau * j) / 48,
                        r = j % 2 ? 7.3 : 8.5;
                    return [
                        [r, -5],
                        [r, 17.94],
                        [r + 0.16, 18.16],
                        [r + 0.16, 18.44],
                        [r, 18.56],
                        [r, 19.74],
                        [r - 0.08, 20],
                        [6, 20],
                        [6, -5]
                    ].map(([radius, y]) => [
                        radius * Math.cos(a),
                        y,
                        radius * Math.sin(a)
                    ]);
                };
                const a = profile(i),
                    c = profile(i + 1);
                for (const [j, color] of [
                    0xac6840, 0x864528, 0xd59b64, 0x955437, 0xb77348, 0xce905a,
                    0xc58453, 0x965336
                ].entries())
                    b.quad(a[j], c[j], c[j + 1], a[j + 1], color);
            }
            m.tests.push(
                (x, z, y) =>
                    y <= 20 && Math.hypot(x, z) < 8.5 && Math.hypot(x, z) > 6
            );
            for (let i = 0; i < 14; i++)
                m.tree(
                    18 * Math.cos((tau * i) / 14),
                    18 * Math.sin((tau * i) / 14),
                    7 + (i % 4)
                );
            break;
        case 'theatre':
            m.drum(0, 0, 32, 0.65, gravel);
            m.drum(0, 0, 22, 15, 0xab6946, 0.65, 52);
            b.column(0, 1.4, 0, 22.15, 5, glass, 52);
            b.column(0, 15, 0, 27.6, 1.27, limestone, 56);
            b.column(0, 16.3, 0, 26, 0.54, 0x886141, 56);
            b.column(0, 16.86, 0, 15, 1.2, lead, 40);
            for (let j = 0; j < 36; j++) {
                const a = (tau * j) / 36,
                    x = 26 * Math.cos(a),
                    z = 26 * Math.sin(a);
                m.drum(x, z, 0.37, 11, limestone, 0.4, 7);
                for (const s of sides) {
                    f.bar(
                        [x, 10, z],
                        [
                            27 * Math.cos(a + s * 0.09),
                            15,
                            27 * Math.sin(a + s * 0.09)
                        ],
                        0.46,
                        limestone
                    );
                    f.block(
                        {
                            x: 22.08 * Math.cos(a + s * 0.03),
                            z: 22.08 * Math.sin(a + s * 0.03),
                            angle: a,
                            w: 0.32,
                            d: 0.8
                        },
                        7,
                        6.6,
                        j % 3 ? tile : gold
                    );
                }
            }
            for (let i = -3; i <= 3; i++) m.tree(i * 8, 38, 7 + (i % 2));
            break;
        case 'moca':
            m.shell(6, 0xc2a283, 0xbaa98c, 1);
            for (const [x, z] of [
                [-13, -34],
                [6, -36],
                [17, -18],
                [-18, -9],
                [7, 4],
                [-14, 25],
                [10, 32],
                [-8, 44]
            ]) {
                m.block(x, z, 13, 11, 8, limestone);
                for (let i = 0; i < 9; i++) {
                    const k = i / 9,
                        t = (i + 1) / 9,
                        profile = (v = 0, s = 1) => [
                            x + 6.6 * s,
                            8 + 6 * (1 - Math.cos((v * Math.PI) / 2)),
                            z + 5 - 10 * Math.sin((v * Math.PI) / 2)
                        ];
                    b.quad(
                        profile(k),
                        profile(t),
                        profile(t, -1),
                        profile(k, -1),
                        sandstone
                    );
                    for (const s of sides)
                        b.quad(
                            profile(k, s),
                            profile(t, s),
                            [x + s * 6.6, 8, profile(t, s)[2]],
                            [x + s * 6.6, 8, profile(k, s)[2]],
                            limestone
                        );
                }
                b.box(x, 8, z - 5, 13, 6, 0.22, glass);
            }
            break;
        case 'bastan':
            m.shell(10, clay, 0xb9987e, 1);
            for (const s of sides) m.block(14 * s, 47, 13, 10, 17, clay);
            m.arch(0, 52, 8.5, 7.5, 10, clay);
            b.box(0, 0, 50.7, 15, 11.1, 0.32, shade);
            for (const s of sides) b.box(14 * s, 0, 54.5, 13, 17, 5, clay);
            b.box(0, 16.25, 52, 41, 0.85, 10, clay);
            for (let j = 0; j < 18; j++)
                for (const s of sides)
                    f.box(
                        14 * s,
                        1 + j * 0.82,
                        57.07,
                        12.9,
                        0.13,
                        0.17,
                        0xbc7751
                    );
            m.paving(0, 61, 34, 17);
            break;
        case 'malek':
        case 'library':
            m.shell(14, id === 'malek' ? sandstone : limestone, gravel, 1);
            for (let i = -3; i <= 3; i++)
                m.drum(i * 4, d * 0.46, 0.55, 14, marble);
            b.box(0, 14, d * 0.46, 31, 1.4, 7, tile);
            break;
        case 'shahrbani':
        case 'ministry':
            shahrbani(m);
            break;
        case 'sardar':
            gardenGate(m);
            break;
        case 'marble':
        case 'golestan':
        case 'shams': {
            const h = id === 'marble' ? 10 : 15;
            m.house(0, -2, w, d - 4, h, 0, 0xd4a17c);
            b.box(0, h + 0.1, 0, w, 0.56, d, gravel);
            for (let i = -w / 2 + 2; i < w / 2; i += 4) {
                m.drum(i, d / 2 - 0.6, 0.38, h, marble, -4, 8);
                for (let j = 0; j < 3; j++)
                    f.box(
                        i,
                        h - 2.6 + j * 0.78,
                        d / 2 - 0.2,
                        3.74,
                        0.72,
                        0.26,
                        j === 1 ? gold : tile
                    );
            }
            if (id === 'shams') {
                for (const s of sides) {
                    const x = s * 13;
                    m.house(x, 0, 14, 16, 27, 0, sandstone);
                    b.box(x, 24, 0, 14.3, 1.2, 16.3, tile);
                    for (const k of sides)
                        for (const j of sides)
                            f.column(x + 5 * j, 27, k * 5, 0.4, 4, limestone);
                    m.block(x, 0, 15, 15, 34, 0x447f75, 31, 4, 4);
                    f.column(x, 34, 0, 0.18, 2, gold);
                }
                m.house(0, 0, 7, 9, 25, 3, limestone, 0x59897d);
            } else if (id === 'golestan') {
                m.paving(0, 48, 74, 63, gravel);
                m.pool(0, 49, 12, 44);
                for (const s of sides)
                    for (let j = 0; j < 6; j++) {
                        m.tree(s * 14, 25 + j * 9, 9, true);
                        m.tree(s * 28, 25 + j * 9, 8 + (j % 3));
                    }
            }
            break;
        }
        case 'saadabad':
            m.house(0, -3, 43, 38, 14, 0, marble);
            m.block(0, 19, 24, 9, 15, marble, 13);
            for (let i = -2; i <= 2; i++) m.drum(i * 5, 21, 0.66, 13, marble);
            for (let i = 0; i < 9; i++)
                b.box(0, -4, 23 + i, 21, 6.7 - 0.26 * i, 1, limestone);
            m.paving(0, 43, 13, 22);
            for (const s of sides)
                for (let j = 0; j < 6; j++)
                    m.tree(s * 25, 6 * j, 11 + (j % 4), true);
            break;
        case 'niavaran':
            m.block(0, 0, 47, 66, 12, glass);
            for (const y of [1, 6, 11.7]) b.box(0, y, 0, 52, 1.24, 72, marble);
            for (const s of sides) {
                for (let j = -4; j <= 4; j++)
                    f.box(24 * s, 0, 7 * j, 0.95, 13, 0.83, limestone);
                b.box(s * 16, 13, 0, 18, 2, 70, 0xdfd7bd);
                b.box(s * 3.4, 13, 0, 6.5, 0.92, 57, lead);
            }
            // Keep the basin level, with two retaining steps on the downhill side.
            // Sample the terrace as well as the water so the coping clears grade.
            {
                const z = 49;
                let top = -Infinity,
                    foot = Infinity;
                for (let i = -16; i <= 16; i += 2)
                    for (let j = -7; j <= 7; j += 2) {
                        const h = m.ground(i, z + j);
                        top = Math.max(top, h);
                        foot = Math.min(foot, h);
                    }
                m.block(0, z, 34, 16, top - 0.64, 0xb19875, foot - 1);
                m.block(0, z, 33, 15, top - 0.28, limestone, foot - 0.6);
                m.block(0, z, 32, 14, top + 0.12, gravel, foot - 0.3);
                m.pool(0, z, 27, 10, top + 0.12);
            }
            break;
        case 'book':
            for (let j = -5; j <= 5; j++) {
                const x = j * 43,
                    y = m.ground(x, 0),
                    d = 55 + 19 * Math.cos(j * 0.85);
                const h = y + 11 + 3 * Math.cos(j * 2.3);
                m.block(x, 0, 42.9, d, h, glass, y - 13);
                for (let i = 0; i < 6; i++)
                    b.box(
                        x,
                        h - 0.1,
                        -d / 2 + ((i + 0.5) * d) / 6,
                        42.92,
                        0.8 + i * 0.87,
                        d / 6,
                        0x758853
                    );
                for (let i = -4; i <= 4; i++)
                    f.box(
                        x + i * 4.6,
                        y - 3,
                        d / 2 + 0.1,
                        0.34,
                        h - y + 3,
                        0.41,
                        limestone
                    );
            }
            break;
        case 'majlis':
            m.block(0, -49, 111, 16, 50, limestone, -12, 71, 7);
            m.block(0, 62, 151, 28, 40, sandstone);
            for (const s of sides) {
                m.facade(0, 62 + s * 14, 151, 0, 0, 40);
                m.facade(s * 75.5, 62, 28, Math.PI / 2, 0, 40);
            }
            for (let j = 0; j < 10; j++)
                b.box(
                    0,
                    5 + j * 4,
                    -49,
                    101 - j * 2,
                    0.81,
                    16 - j * 0.58,
                    glass
                );
            m.block(0, 0, 188, 77, 8, limestone);
            m.block(0, 0, 142, 76, 41, 0xa9a397, 8, 34, 2);
            for (let j = 0; j < 8; j++)
                b.box(
                    0,
                    8.2 + j * 4,
                    0,
                    142 - j * 13,
                    0.51,
                    76.4 - j * 9,
                    marble
                );
            b.box(0, 3, 38.57, 98, 3.5, 0.43, glass);
            break;
        case 'mellat':
            for (let i = -10; i <= 10; i++) {
                const x = i * 5.7,
                    y = 7 - 12 * (i / 10) ** 2,
                    z = 4 * Math.sin(i * 0.22);
                m.block(x, z, 5.73, 28, y + 15, glass, y);
                for (const k of [0, 7, 14])
                    b.box(x, y + k, z, 5.74, 1.2, 29.3, limestone);
            }
            break;
        case 'conference':
            m.drum(0, 0, 40, 14, glass, -12, 44);
            b.revolve(
                0,
                0,
                [
                    [44, 14],
                    [39, 18],
                    [24, 22],
                    [0, 24]
                ],
                marble,
                44
            );
            for (let i = 0; i < 36; i++)
                f.column(
                    41 * Math.cos((i * tau) / 36),
                    -3,
                    41 * Math.sin((i * tau) / 36),
                    0.56,
                    18,
                    limestone
                );
            break;
        case 'mall':
            m.shell(26, 0xd0bb9d, 0xc6b79f, 2);
            for (const s of sides) {
                m.block(s * 165, 0, 248, 260, 32, limestone, 25);
                for (let j = -3; j <= 3; j++)
                    b.box(s * 160, 32, j * 32, 169, 2.5, 12, lead);
                b.revolve(
                    s * 150,
                    0,
                    [
                        [40, 32],
                        [32, 37],
                        [0, 40]
                    ],
                    glass,
                    28
                );
            }
            break;
        case 'sarband':
            m.drum(0, 0, 3.6, 1, limestone);
            m.drum(0, 0, 1.3, 3, slate);
            for (const s of sides) {
                b.bar([s * 0.6, 3, 0], [0, 4.6, 0], 0.37, lead);
                b.bar([0, 5.1, 0], [s * 0.86, 5 + s * 0.65, 0], 0.28, lead);
            }
            b.column(0, 4.2, 0, 0.53, 1.28, lead);
            b.column(0, 5.5, 0, 0.38, 0.72, lead);
            break;
        default:
            return false;
    }
    return true;
}
