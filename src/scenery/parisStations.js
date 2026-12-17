// Station coordinates follow the mapped platform axis, with the street at +z.
// Dimensions in metres. A bay can shear across its length (Saint-Lazare).
/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */
const cream = 0xe6d7bd,
    limestone = 0xcabda6,
    pale = 0xf2e5cf,
    slate = 0x485565,
    iron = 0x39464c,
    zinc = 0x899497,
    pane = 0x90b0b4,
    windowTint = 0x314453,
    gold = 0xd6ac60;
const sides = [-1, 1];

// The same blocks, shed pitches and offsets define the flight contact volumes.
/** @param {number} x @param {number} z @param {number} w @param {number} d @param {number} h */
function part(x, z, w, d, h, rise = 0, skew = 0) {
    return { x, z, w, d, h, rise, skew };
}
/** @typedef {ReturnType<typeof part>} Part */
const lyonClock = part(85, 108, 11, 12, 67);
const plans = {
    'gare-nord': [
        part(-7, 93, 159, 23, 22),
        part(-75, -4, 15, 175, 16),
        part(95, 65, 49, 49, 16),
        part(-7, 95, 65, 23, 30),
        ...sides.map((s) => part(-7 + s * 67, 94, 23, 25, 26)),
        part(0, -5, 57, 172, 18, 11),
        ...sides.map((s) => part(s * 48, -5, 39, 172, 15, 7)),
        part(96, -27, 50, 128, 11, 5)
    ],
    'gare-est': [
        part(0, 39, 177, 30, 17),
        part(0, -5, 198, 45, 14, 6),
        ...sides.flatMap((s) => [
            part(s * 61, 29, 48, 54, 18, 11),
            part(s * 93, -11, 13, 44, 16)
        ]),
        part(5, -41, 72, 29, 13, 5)
    ],
    'saint-lazare': [
        part(-7, 88, 209, 36, 19),
        part(-6, 57, 215, 27, 15),
        ...[-96, -6, 84].map((x) => part(x, 88, 26, 41, 25)),
        ...Array.from({ length: 6 }, (_, i) =>
            part(-93 + i * 32, 3 - i * 5, 32, 89 + 10 * i, 15, 6, -18 - 4 * i)
        )
    ],
    'gare-lyon': [
        part(46, 91, 87, 29, 28),
        part(104, 65, 25, 91, 26),
        lyonClock,
        part(-12, 1, 29, 157, 24),
        part(-54, -78, 69, 55, 14, 5),
        part(46, -15, 88, 190, 20, 10)
    ],
    austerlitz: [
        part(11, 39, 54, 198, 18, 12),
        part(12, -100, 76, 82, 12, 5),
        part(47, 111, 17, 50, 17),
        part(47, 1, 16, 129, 16),
        part(-26, 111, 19, 42, 15),
        part(-33, 16, 32, 92, 14),
        part(0, 137, 112, 12, 16)
    ],
    'gare-bercy': [
        part(1, 153, 95, 16, 10),
        part(30, -9, 34, 306, 9),
        part(-44, 116, 10, 64, 8)
    ],
    'gare-montparnasse': [
        part(-4, 162, 165, 83, 12),
        part(-4, 137, 193, 30, 16),
        part(0, 0, 174, 214, 11),
        part(0, 111, 138, 20, 12)
    ]
};
/** @param {string} id */
export function isStation(id) {
    return Object.hasOwn(plans, id);
}
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function stationContains(id, x, y, z) {
    return (
        y >= -14 &&
        plans[/** @type {keyof typeof plans} */ (id)].some((p) => {
            const v = (z - p.z) / p.d,
                u = (2 * Math.abs(x - p.x + p.skew * v)) / p.w;
            return Math.abs(v) <= 0.5 && u <= 1 && y <= p.h + p.rise * (1 - u);
        })
    );
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Part} p */
function shed(base, mid, near, p, glazing = pane) {
    const { x, z, w, d, h, rise, skew } = p;
    const pt = (/** @type {number} */ u, /** @type {number} */ t, dy = 0) => [
        x + (u * w) / 2 - skew * t,
        h + rise * (1 - Math.abs(u)) + dy,
        z + t * d
    ];
    for (const s of sides) {
        const a = pt(s, -0.5),
            b = pt(s, 0.5);
        base.quad(a, b, [b[0], h - 1, b[2]], [a[0], h - 1, a[2]], iron);
        for (const [lo, hi, color] of [
            [0, 0.09, zinc],
            [0.09, 0.73, glazing],
            [0.73, 1, zinc]
        ]) {
            base.quad(
                pt(lo * s, -0.5),
                pt(lo * s, 0.5),
                pt(hi * s, 0.5),
                pt(hi * s, -0.5),
                color
            );
        }
        const t = s * 0.5;
        base.triangle(pt(-1, t), pt(0, t), pt(1, t), 0x637f86);
        mid.bar(pt(-1, t), pt(1, t), 0.65, iron);
        for (let i = -5; i <= 5; i++) {
            const u = i / 6,
                a = pt(u, t);
            near.bar(a, [a[0], h, a[2]], 0.2, iron);
        }
        const n = Math.ceil(d / 7);
        for (let j = 0; j <= n; j++) {
            const t = j / n - 0.5,
                a = pt(s, t);
            mid.bar(pt(0, t, 0.17), pt(s, t, 0.17), 0.36, iron);
            if (j % 2 === 0) mid.box(a[0], -5, a[2], 0.54, h + 5, 0.55, iron);
        }
        for (let i = 1; i <= 5; i++)
            near.bar(
                pt((s * i) / 7, -0.5, 0.1),
                pt((s * i) / 7, 0.5, 0.1),
                0.16,
                0xc0caca
            );
    }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Part} p */
function frontage(base, mid, near, p) {
    const { x, z, w, d, h } = p;
    base.box(x, -14, z, w, h + 11, d, cream);
    base.block({ ...p, angle: 0 }, h - 3, 3, slate, w - 4, d - 4);
    mid.box(x, h - 3.5, z, w + 0.85, 0.65, d + 0.85, pale);
    for (let y = 6; y < h - 5; y += 4)
        mid.box(x, y, z, w + 0.68, 0.75, d + 0.68, limestone);
    for (const s of sides) {
        const n = Math.floor(w / 4.5);
        for (let i = 0; i < n; i++) {
            const a = x + w * ((i + 0.5) / n - 0.5),
                b = z + s * (d / 2 + 0.11);
            mid.box(a, 1, b, 2.2, h - 6, 0.26, windowTint);

            if (i % 2 === 0)
                near.box(a, h - 2.9, b - s * 0.56, 1.3, 1.48, 1.4, zinc);
        }
        for (let i = 2; i < d; i += 4.5)
            mid.box(
                x + (s * w) / 2,
                1,
                z + i - d / 2,
                0.32,
                h - 6,
                2.2,
                windowTint
            );
    }
}
/** @param {Batch} mid @param {Batch} near @param {number} x @param {number} y @param {number} z @param {number} r */
function fanlight(mid, near, x, y, z, r) {
    for (let j = 0; j < 20; j++) {
        const point = (/** @type {number} */ i) => [
            x + Math.cos((i * Math.PI) / 20) * r,
            y + Math.sin((i * Math.PI) / 20) * r,
            z
        ];
        const a = point(j),
            b = point(j + 1);
        mid.triangle([x, y, z], a, b, windowTint);
        mid.bar(a, b, 1.05, pale);
        if (j % 2 === 0)
            near.bar([x, y, z + 0.2], [a[0], a[1], z + 0.2], 0.26, zinc);
    }
    mid.box(x, y - 0.45, z, 2 * r + 1, 0.9, 0.9, pale);
}
/** @param {Batch} mid @param {Batch} near @param {number} x @param {number} y @param {number} z @param {number} r */
function clock(mid, near, x, y, z, r, all = false) {
    for (const [nx, nz] of all
        ? [
              [0, 1],
              [1, 0],
              [0, -1],
              [-1, 0]
          ]
        : [[0, 1]]) {
        const q = (
            /** @type {number} */ a,
            /** @type {number} */ k,
            depth = 0
        ) => [
            x + nx * depth + nz * r * k * Math.sin(a),
            y + r * k * Math.cos(a),
            z + nz * depth - nx * r * k * Math.sin(a)
        ];
        const off = all ? 6.22 : 0;
        for (let j = 0; j < 24; j++) {
            const t = (j * Math.PI) / 12,
                u = t + Math.PI / 12;
            mid.triangle(q(0, 0, off), q(t, 1, off), q(u, 1, off), pale);
            mid.bar(q(t, 1, off), q(u, 1, off), 0.35, gold);
            if (j % 2 === 0)
                near.bar(
                    q(t, 0.79, off + 0.07),
                    q(t, 0.94, off + 0.07),
                    0.13,
                    iron
                );
        }
        for (const a of [-1.03, 1.03])
            mid.bar(
                q(0, 0, off + 0.12),
                q(a, a < 0 ? 0.55 : 0.78, off + 0.12),
                0.26,
                iron
            );
    }
}
/** Platform crowns follow the terrain through the open fan of tracks.
 * @param {Batch} mid @param {Batch} near @param {Ground} ground
 * @param {number} x @param {number} from @param {number} to @param {number} shift */
function platform(mid, near, ground, x, from, to, shift, cover = false) {
    const n = Math.ceil((to - from) / 12);
    const at = (/** @type {number} */ i, /** @type {number} */ u, dy = 0) => {
        const a = x + shift * (1 - i / n),
            b = from + ((to - from) * i) / n;
        return [a + u, ground(a, b) + 1 + dy, b];
    };
    for (let i = 0; i < n; i++) {
        mid.quad(
            at(i, -2.5),
            at(i, 2.5),
            at(i + 1, 2.5),
            at(i + 1, -2.5),
            limestone
        );
        for (const s of sides) {
            mid.quad(
                at(i, s * 2.5),
                at(i + 1, s * 2.5),
                at(i + 1, s * 2.5, -1.7),
                at(i, s * 2.5, -1.7),
                zinc
            );
            if (cover) {
                mid.quad(
                    at(i, 0, 4),
                    at(i, s * 3.2, 4.52),
                    at(i + 1, s * 3.2, 4.52),
                    at(i + 1, 0, 4),
                    0xabb4b6
                );
                near.bar(
                    at(i, s * 3.2, 4.52),
                    at(i + 1, s * 3.2, 4.52),
                    0.24,
                    iron
                );
            }
        }
        if (cover) near.bar(at(i, 0), at(i, 0, 4), 0.35, iron);
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function jardinAtlantique(base, mid, near) {
    base.box(-4, -14, 158, 166, 26, 84, 0x53717c);
    base.box(0, -14, 133, 188, 30, 35, zinc);
    for (let i = -16; i <= 15; i++) {
        mid.box(i * 5, -9, 200.3, 0.55, 21, 0.75, 0xc1ccca);
        mid.box(i * 5, 12, 166, 1.1, 0.4, 31, iron);
    }
    for (let j = 0; j < 4; j++)
        mid.box(-4, j * 4 - 4, 200.5, 166, 0.55, 0.72, cream);
    base.box(0, -10, 0, 174, 21, 214, 0xb6b8ad);
    base.box(0, 11, 0, 159, 0.38, 196, 0x648047);
    base.box(0, 11.38, 4, 43, 0.2, 169, 0x91a963);
    for (const s of sides) {
        mid.box(25 * s, 11.45, 0, 5, 0.32, 193, cream);
        mid.box(62 * s, 11.4, 0, 5, 0.36, 193, limestone);
        for (let i = -4; i <= 4; i++) {
            mid.box(44 * s, 11.4, i * 20, 28, 0.26, 3.8, cream);
            mid.box(73 * s, 11.5, i * 20, 9, 0.65, 14, 0x465b63);
        }
        for (let i = 0; i < 36; i++) {
            const x = s * (i % 2 ? 54 : 33),
                z = i * 5 - 89;
            mid.revolve(
                x,
                z,
                [
                    [1.2, 11.5],
                    [4, 15],
                    [1.8, 18 + (i % 3)],
                    [0, 19 + (i % 3)]
                ],
                i % 3 ? 0x476634 : 0x68824c,
                6
            );
        }
    }
    for (let i = -2; i <= 2; i++) {
        mid.box(0, 11.6, i * 33, 43, 0.2, 3, pale);
        near.box(0, 11.86, i * 33, 14, 0.2, 2, 0x729294);
    }
    for (let i = -3; i <= 3; i++) mid.box(i * 21, 12, 110, 18, 1, 14, pane);
    near.bar([0, 12, 0], [0, 26, 0], 0.65, iron);
    for (const s of sides) near.bar([0, 24, 0], [s * 10, 16, 0], 0.38, pale);
}

/** @param {keyof typeof plans} id */
export function station(id) {
    /** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
    return (base, mid, near, ground) => {
        if (id === 'gare-montparnasse') {
            jardinAtlantique(base, mid, near);
            return;
        }
        for (const p of plans[id]) {
            if (p.rise)
                shed(
                    base,
                    mid,
                    near,
                    p,
                    id === 'saint-lazare'
                        ? 0x85969a
                        : id === 'gare-lyon'
                          ? 0x829ba6
                          : id === 'gare-est'
                            ? 0x9eb5b3
                            : pane
                );
            else if (p !== lyonClock) frontage(base, mid, near, p);
        }
        switch (id) {
            case 'gare-nord':
                for (const s of sides) {
                    fanlight(mid, near, -7 + s * 67, 12, 106.7, 9);
                    for (let i = 1; i <= 7; i++) {
                        const x = -7 + s * i * 4.25;
                        mid.box(x, 2, 107, 1.3, 23, 1.8, pale);
                        near.column(x, 30, 96, 0.86, 2 + (i % 3), cream, 6);
                    }
                }
                fanlight(mid, near, -7, 13, 108, 13);
                clock(mid, near, -7, 19, 108.6, 3.2);
                for (const x of [-55, -40, -23, -7, 11, 28, 40, 54, 68, 83])
                    platform(mid, near, ground, x, -167, 42, 1, true);
                break;
            case 'gare-est':
                for (const s of sides) {
                    fanlight(mid, near, s * 61, 11, 56.5, 16);
                    for (let i = -4; i <= 4; i++)
                        mid.box(s * 61 + i * 4, 1, 56.4, 0.75, 10, 1.2, pale);
                    mid.box(s * 61, 28, 30, 3, 2, 4, cream);
                    near.column(s * 61, 30, 30, 0.8, 3, limestone);
                }
                clock(mid, near, 0, 11, 55, 3.5);
                for (const [i, x] of [
                    -84, -71, -58, -44, -31, -18, -5, 8, 21, 35, 48, 62, 75, 89
                ].entries())
                    platform(
                        mid,
                        near,
                        ground,
                        x,
                        -287,
                        -32,
                        i < 5 ? 1 : -1,
                        i % 4 !== 0
                    );
                break;
            case 'saint-lazare':
                for (let i = 0; i < 13; i++)
                    platform(
                        mid,
                        near,
                        ground,
                        -94 + i * 14.6,
                        -135,
                        36,
                        -16 - i * 4.5,
                        true
                    );
                clock(mid, near, -6, 16, 109.2, 3.4);
                mid.box(-6, 5, 111, 168, 0.64, 9, 0x678884);
                break;
            case 'gare-lyon':
                base.box(85, -4, 108, 11, 55, 12, cream);
                for (const y of [34, 40, 50])
                    mid.box(85, y, 108, 12.6, 1, 13.4, limestone);
                base.block(
                    { x: 85, z: 108, w: 12, d: 13, angle: 0 },
                    51,
                    10,
                    slate,
                    5,
                    6
                );
                base.column(85, 61, 108, 1.6, 4, slate);
                mid.column(85, 65, 108, 0.4, 2, gold);
                clock(mid, near, 85, 45.4, 108, 4.3, true);
                for (const side of sides) {
                    for (const u of [-2.4, 0, 2.4]) {
                        mid.box(
                            85 + u,
                            29,
                            108 + side * 6,
                            1.3,
                            9,
                            0.27,
                            windowTint
                        );
                        mid.box(
                            85 + side * 5.5,
                            29,
                            108 + u,
                            0.27,
                            9,
                            1.3,
                            windowTint
                        );
                    }
                    for (const end of sides)
                        mid.box(
                            85 + side * 5.3,
                            27,
                            108 + end * 5.8,
                            0.85,
                            23,
                            0.88,
                            pale
                        );
                }
                for (const x of [-47, -34, -20, -7, 9, 20, 36, 52, 65, 77, 94])
                    platform(
                        mid,
                        near,
                        ground,
                        x,
                        -264,
                        x < 0 ? -105 : 46,
                        3,
                        true
                    );
                break;
            case 'austerlitz':
                fanlight(mid, near, 10, 14, 143.5, 14);
                // Open portals on both sides of the train shed. Line 5
                // crosses above the mainline platforms on a slight diagonal.
                for (const side of sides) {
                    const x = side < 0 ? -26 : 47,
                        z = side < 0 ? 82 : 76;
                    mid.box(x, 15, z, 19, 1, 22, iron);
                    mid.box(x, 15.9, z, 19, 0.52, 16, pane);
                    for (const u of sides)
                        mid.box(x, 0, z + u * 8, 18, 15, 1.15, limestone);
                }

                for (const x of [-7, 11, 30, 48])
                    platform(mid, near, ground, x, -248, -56, -14, true);
                break;
            case 'gare-bercy':
                for (const x of [-27, -13, 1])
                    platform(mid, near, ground, x, -62, 144, 1, true);
                for (let i = 0; i < 9; i++)
                    mid.box(30, 9, 123 - i * 32, 20, 0.48, 6, pane);
                mid.box(-4, 6, 164, 81, 0.5, 6, 0x556978);
                break;
        }
    };
}
