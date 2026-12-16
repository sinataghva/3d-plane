import { Group } from 'three';
import { Batch, layeredModel } from './parisArchitecture.js';

// Gate coordinates face the approach (+Z). The two Versailles axes are
// offset from each other. OSM ways 240924099 and 621635137, node 912513972
// and the two Invalides lodges (103202696 and 103202709).
const entrances = [
    {
        id: 'royale',
        site: 'versailles',
        u: 88.4,
        v: -2.5,
        half: 4.25,
        h: 4.5,
        returns: [
            [14, 0],
            [18, -1],
            [22, -3.3],
            [26, -7],
            [30, -12],
            [32.5, -16]
        ]
    },
    {
        id: 'honneur',
        site: 'versailles',
        u: 250.4,
        v: -4.1,
        half: 7.6,
        h: 4.15,
        returns: [[26.7, 0]]
    },
    {
        id: 'invalides',
        site: 'invalides',
        u: 1.25,
        v: -243.5,
        half: 2.3,
        h: 4.3,
        returns: [[6.94, 0]]
    }
];
const sides = [-1, 1],
    gold = 0xefbc42,
    light = 0xffdb77,
    bronze = 0xad7023,
    blue = 0x1b4784,
    iron = 0x262e36,
    stone = 0xe0d1b6,
    cream = 0xf5ebd7,
    shade = 0xafa08b;

/** @param {{id:string,x:number,z:number,yaw:number}[]} sites
 * @param {(x:number,z:number)=>number} height */
export function parisGatePlans(sites, height) {
    return entrances.flatMap((spec) => {
        const site = sites.find((l) => l.id === spec.site);
        if (!site) return [];
        const c = Math.cos(site.yaw),
            s = Math.sin(site.yaw);
        const x = site.x + c * spec.u + s * spec.v,
            z = site.z - s * spec.u + c * spec.v,
            y = height(x, z);
        const yaw =
            site.yaw + (spec.site === 'versailles' ? Math.PI / 2 : Math.PI);
        const cos = Math.cos(yaw),
            sin = Math.sin(yaw);
        const ground = (/** @type {number} */ a, /** @type {number} */ b) =>
            height(x + cos * a + sin * b, z - sin * a + cos * b) - y;
        // Sample the elevation grid along the ironwork. The inner court slopes
        // by several metres across its width, including the curved returns.
        const paths = sides.map((side) =>
            [[0, 0], [spec.half, 0], ...spec.returns].map(([a, b]) => [
                a * side,
                ground(a * side, b),
                b
            ])
        );
        // The two public entrances have inward-opening leaves. Share the
        // hinge and free end coordinates with the obstacle test.
        const leaves =
            spec.id === 'royale'
                ? []
                : paths.map((path) => {
                      const angle = spec.id === 'invalides' ? 1.31 : 1.16;
                      const a = path[1][0] * (1 - Math.cos(angle)),
                          b = -spec.half * Math.sin(angle);
                      return [path[1], [a, ground(a, b), b]];
                  });
        return [{ ...spec, x, y, z, yaw, cos, sin, paths, leaves }];
    });
}
/** @typedef {ReturnType<typeof parisGatePlans>[number]} Gate */
/** @param {Gate} gate @param {number} wx @param {number} wy @param {number} wz */
export function gateContains(gate, wx, wy, wz) {
    const dx = wx - gate.x,
        dz = wz - gate.z,
        y = wy - gate.y;
    if (Math.abs(dx) > 40 || Math.abs(dz) > 40 || y > 12 || y < -4)
        return false;
    const x = dx * gate.cos - dz * gate.sin,
        z = dx * gate.sin + dz * gate.cos;
    const a = Math.abs(x);
    if (
        a < 0.88 &&
        Math.abs(z - 0.27) < 0.25 &&
        y >= gate.h + 1.6 &&
        y <= gate.h + 4.8
    )
        return true;
    if (
        gate.id === 'invalides' &&
        Math.abs(a - 9.35) < 2.5 &&
        Math.abs(z + 1.6) < 2.5 &&
        y < 6.9
    )
        return true;
    if (
        gate.id === 'honneur' &&
        Math.abs(a - 28.6) < 2.2 &&
        Math.abs(z) < 2.3 &&
        y < 9
    )
        return true;
    const index = x < 0 ? 0 : 1;
    const leaf = gate.leaves[index];
    if (leaf && z <= 0 && z >= leaf[1][2]) {
        const t = z / leaf[1][2];
        if (
            Math.abs(x - leaf[0][0] * (1 - t) - leaf[1][0] * t) < 0.16 &&
            y <= gate.h + 0.5 + leaf[0][1] * (1 - t) + leaf[1][1] * t
        )
            return true;
    }
    const path = gate.paths[index];
    for (let i = 1; i < path.length; i++) {
        const [u, h, v] = path[i - 1],
            [r, k, t] = path[i];
        const f = Math.max(
            0,
            Math.min(
                1,
                ((x - u) * (r - u) + (z - v) * (t - v)) /
                    ((r - u) ** 2 + (t - v) ** 2)
            )
        );
        if (Math.hypot(x - u - f * (r - u), z - v - f * (t - v)) > 0.3)
            continue;
        const local = y - h - f * (k - h);
        if (i === 1) {
            const arch = gate.h + 1 + 1.15 * (1 - f * f);
            if (
                gate.id !== 'royale' &&
                local < arch - (a < 0.8 ? 0.56 : 0.4) &&
                a < gate.half - 0.27
            )
                continue;
            return local <= arch + (a < 1.6 ? 2.45 : 0.26);
        }
        if (local <= gate.h + 0.5) return true;
    }
    return false;
}

/** @param {Batch} layer @param {number[][]} points @param {number} width @param {number} color */
function stroke(layer, points, width, color) {
    for (let i = 1; i < points.length; i++)
        layer.bar(points[i - 1], points[i], width, color);
}
/** @param {Batch} batch @param {number} x @param {number} y @param {number} z @param {number} r @param {number} width */
function ring(batch, x, y, z, r, width) {
    const pts = Array.from({ length: 17 }, (_, i) => [
        x + r * Math.cos((i * Math.PI) / 8),
        y + r * Math.sin((i * Math.PI) / 8),
        z
    ]);
    stroke(batch, pts, width, gold);
}
/** @param {Batch} near @param {number} x @param {number} y @param {number} z @param {number} r */
function scrolls(near, x, y, z, r) {
    for (const s of sides) {
        const pts = Array.from({ length: 12 }, (_, i) => {
            const t = i / 11,
                a = t * 2.35 * Math.PI,
                rad = r * (1 - 0.82 * t);
            return [x + s * (r - rad * Math.cos(a)), y + rad * Math.sin(a), z];
        });
        stroke(near, pts, 0.072, gold);
    }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number} h @param {number} metal */
function crest(base, mid, near, h, metal) {
    // Raised escutcheon with a radial gilt surround and an open crown.
    const cy = h + 0.28;
    for (let i = 0; i < 24; i++) {
        const p = (
            /** @type {number} */ k,
            /** @type {number} */ r,
            /** @type {number} */ z
        ) => [
            r * Math.cos((k * Math.PI) / 12),
            cy + r * Math.sin((k * Math.PI) / 12),
            z
        ];
        base.triangle(
            [0, cy, 0.41],
            p(i, 0.8, 0.24),
            p(i + 1, 0.8, 0.24),
            metal === gold ? bronze : metal
        );
        mid.triangle(
            p(i, 0.76, 0.25),
            p(i + 1, 0.76, 0.25),
            p(i + 0.5, i % 2 ? 1.14 : 1.42, 0.25),
            i % 2 ? gold : light
        );
    }
    ring(mid, 0, cy, 0.29, 0.8, 0.13);
    ring(near, 0, cy, 0.37, 0.57, 0.055);
    for (const side of sides) {
        stroke(
            mid,
            [
                [0, cy + 0.82, 0.27],
                [side * 0.54, cy + 0.92, 0.27],
                [side * 0.8, cy + 1.46, 0.27],
                [side * 0.52, cy + 1.63, 0.27],
                [0, cy + 1.66, 0.27]
            ],
            0.135,
            gold
        );
        mid.bar(
            [side * 0.65, cy + 1.04, 0.27],
            [0, cy + 1.04, 0.27],
            0.16,
            light
        );
        near.bar(
            [side * 0.39, cy + 1.06, 0.27],
            [0, cy + 1.67, 0.27],
            0.09,
            light
        );
        scrolls(near, side * 1.63, cy - 0.24, 0.15, 0.46);
    }
    mid.column(0, cy + 1.65, 0.27, 0.12, 0.43, gold);
    mid.bar([-0.22, cy + 1.91, 0.27], [0.22, cy + 1.91, 0.27], 0.095, light);
    for (const [x, y] of [
        [-0.25, 0.2],
        [0.25, 0.2],
        [0, -0.22]
    ]) {
        near.bar(
            [x, cy + y - 0.19, 0.43],
            [x, cy + y + 0.19, 0.43],
            0.095,
            light
        );
        for (const s of sides)
            stroke(
                near,
                [
                    [x, cy + y - 0.08, 0.43],
                    [x + s * 0.13, cy + y + 0.08, 0.43],
                    [x + s * 0.18, cy + y, 0.43]
                ],
                0.064,
                gold
            );
    }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number} x @param {number} y @param {boolean} lodge */
function masonry(base, mid, near, x, y, lodge) {
    const w = lodge ? 4.9 : 4,
        z = lodge ? -1.6 : 0,
        h = lodge ? 5.25 : 6.7;
    base.box(x, y - 1, z, w, h + 1, w, stone);
    for (const [v, a, b] of [
        [0, 0.5, 0.5],
        [0.55, 0.18, 0.28],
        [h - 0.52, 0.25, 0.36],
        [h - 0.24, 0.32, 0.72]
    ])
        base.box(x, y + v, z, w + b, a, w + b, cream);
    if (lodge) {
        base.block(
            { x, z, w: w + 0.2, d: w + 0.2, angle: 0 },
            y + h,
            1.4,
            shade,
            2,
            2
        );
        base.box(x, y + h + 1.4, z, 2.1, 0.24, 2.1, cream);
        for (const s of sides) {
            mid.box(
                x + s * 1.93,
                y + 0.64,
                z + w / 2,
                0.67,
                h - 0.9,
                0.43,
                cream
            );
            mid.box(x + (s * w) / 2, y + 1.4, z, 0.15, 2.34, 1.56, iron);
        }
        mid.box(x, y + 0.95, z + w / 2, 1.8, 2.8, 0.14, iron);
        for (let i = -2; i <= 2; i++)
            near.box(
                x + i * 0.34,
                y + 0.95,
                z + w / 2 + 0.1,
                0.061,
                2.8,
                0.065,
                blue
            );
        for (let i = 0; i < 3; i++)
            near.box(
                x,
                y + 1.25 + i * 0.95,
                z + w / 2 + 0.1,
                1.82,
                0.066,
                0.07,
                blue
            );
        mid.box(x, y + 3.75, z + w / 2, 2.3, 0.28, 0.49, cream);
    } else {
        for (const s of sides)
            mid.box(x + s * 1.48, y + 0.72, w / 2, 0.45, h - 1.3, 0.46, cream);
        mid.box(x, y + 1.75, w / 2, 2.16, 3.52, 0.15, shade);
        mid.box(x, y + 1.88, w / 2 + 0.07, 1.91, 3.25, 0.15, stone);
        base.box(x, y + h + 0.09, 0, 3.1, 0.45, 3.1, stone);
        mid.revolve(
            x,
            0,
            [
                [0.8, y + h + 0.5],
                [0.44, y + h + 0.9],
                [0.85, y + h + 1.55],
                [0.66, y + h + 1.91],
                [0, y + h + 2.25]
            ],
            cream,
            10
        );
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near
 * @param {number[][]} leaf @param {number} h @param {number} metal */
function openLeaf(base, mid, near, leaf, h, metal) {
    const [[x, y, z], [u, v, w]] = leaf;
    const p = (/** @type {number} */ t, /** @type {number} */ rise) => [
        x + (u - x) * t,
        y + (v - y) * t + rise,
        z + (w - z) * t
    ];
    for (const a of [0.22, 0.68, h - 0.82, h - 0.28])
        base.bar(p(0, a), p(1, a), 0.134, metal);
    base.bar(p(1, 0.15), p(1, h), 0.17, metal);
    const n = Math.ceil(Math.hypot(u - x, w - z) / 0.26);
    for (let i = 1; i <= n; i++) {
        const t = i / n;
        mid.bar(p(t, 0.18), p(t, h), 0.081, metal);
        const [a, b, c] = p(t, h);
        near.block(
            { x: a, z: c, w: 0.18, d: 0.18, angle: 0 },
            b - 0.15,
            0.42,
            light,
            0.01,
            0.01
        );
    }
    for (const a of [0.76, h - 0.9]) mid.bar(p(0, a), p(1, a), 0.075, gold);
    for (const t of [0, 1])
        mid.bar(p(t, 0.68), p(1 - t, h - 0.82), 0.065, gold);
}
/** @param {Gate} gate @param {import('three').MeshLambertMaterial} paint */
export function createParisGate(gate, paint) {
    const base = new Batch(),
        mid = new Batch(),
        near = new Batch(),
        group = new Group();
    group.name = 'Grille – ' + gate.id;
    group.position.set(gate.x, gate.y, gate.z);
    group.rotation.y = gate.yaw;
    const royal = gate.id === 'royale',
        lodge = gate.id === 'invalides',
        metal = royal ? gold : lodge ? blue : iron;
    const { half, h } = gate;
    for (const leaf of gate.leaves) openLeaf(base, mid, near, leaf, h, metal);
    if (royal) base.bar([0, 0.08, 0], [0, h + 2.15, 0], 0.17, gold);
    for (const path of gate.paths) {
        const side = Math.sign(path[1][0]);
        const end = path[path.length - 1];
        if (!royal)
            masonry(
                base,
                mid,
                near,
                side * (lodge ? 9.35 : 28.6),
                end[1],
                lodge
            );
        for (let i = 1; i < path.length; i++) {
            const [x, y, z] = path[i - 1],
                [u, v, w] = path[i],
                portal = i === 1;
            const span = Math.hypot(u - x, w - z);
            const pt = (
                /** @type {number} */ t,
                /** @type {number} */ height
            ) => [x + t * (u - x), y + t * (v - y) + height, z + t * (w - z)];
            const top = (/** @type {number} */ t) =>
                portal ? h + 1 + 1.15 * (1 - t * t) : h;
            const n = Math.ceil(span / (lodge ? 0.225 : 0.29));
            if (!portal) {
                // Low stone sill with vertical sides, carried around the curved returns.
                const left = pt(0, 0.48),
                    right = pt(1, 0.48);
                base.bar(left, right, 0.52, stone);
                base.bar(pt(0, 0.04), pt(1, 0.04), 0.57, shade);
                mid.bar(pt(0, 0.78), pt(1, 0.78), 0.12, cream);
            }
            if (!portal || royal) {
                for (const a of [
                    portal ? 0.21 : 0.96,
                    1.42,
                    h - 0.67,
                    h - 0.15
                ])
                    base.bar(pt(0, a), pt(1, a), 0.127, metal);
                for (let j = 0; j < n; j++) {
                    const t = (j + 0.5) / n;
                    mid.bar(
                        pt(t, portal ? 0.12 : 0.78),
                        pt(t, top(t)),
                        0.081,
                        metal
                    );
                    const [a, b, c] = pt(t, top(t));
                    near.block(
                        { x: a, z: c, w: 0.165, d: 0.165, angle: 0 },
                        b - 0.11,
                        0.43,
                        light,
                        0.012,
                        0.012
                    );
                }
            }
            const count = Math.ceil(span / 4.2);
            for (let j = 1; j <= count; j++) {
                const t = j / count;
                if (!portal || j === count || royal) {
                    const [a, b, c] = pt(t, top(t));
                    base.bar(
                        pt(t, -0.28),
                        pt(t, top(t)),
                        portal && j === count ? 0.38 : 0.19,
                        metal
                    );
                    mid.column(a, b - 0.35, c, 0.23, 0.25, gold, 6);
                    mid.revolve(
                        a,
                        c,
                        [
                            [0.17, b - 0.1],
                            [0.26, b + 0.18],
                            [0, b + 0.58]
                        ],
                        light,
                        6
                    );
                }
                if (!portal) {
                    const [a, b, c] = pt((j - 0.5) / count, h - 0.4);
                    const angle = Math.atan2(w - z, u - x);
                    // Gilded lozenges between the horizontal rails follow each return.
                    const tip = (
                        /** @type {number} */ d,
                        /** @type {number} */ rise
                    ) => [
                        a + d * Math.cos(angle),
                        b + rise,
                        c + d * Math.sin(angle)
                    ];
                    stroke(
                        near,
                        [
                            tip(-0.61, 0),
                            tip(0, 0.33),
                            tip(0.61, 0),
                            tip(0, -0.33),
                            tip(-0.61, 0)
                        ],
                        0.085,
                        gold
                    );
                }
            }
            if (portal) {
                for (let j = 0; j < 12; j++) {
                    const a = j / 12,
                        b = (j + 1) / 12;
                    base.bar(pt(a, top(a)), pt(b, top(b)), 0.21, metal);
                    mid.bar(
                        pt(a, top(a) - 0.36),
                        pt(b, top(b) - 0.36),
                        0.104,
                        gold
                    );
                    near.bar(pt(a, top(a)), pt(b, top(b) - 0.36), 0.065, light);
                }
                const [a, b, c] = pt(1, 0);
                for (const y of [0.44, 1.58, h - 0.44, h + 0.44])
                    mid.box(a, b + y, c, 0.55, 0.18, 0.54, gold);
                // Connect the scrolls to the crest and arch.
                stroke(
                    mid,
                    [
                        [0, h + 2.36, 0.18],
                        [side * 1.72, h + 1.87, 0.18],
                        [side * half * 0.86, b + h + 1.14, c]
                    ],
                    0.106,
                    gold
                );
                if (royal) {
                    ring(near, side * 1.92, 2.69, 0.13, 0.8, 0.09);
                    scrolls(near, side * 1.92, 2.68, 0.17, 0.4);
                }
            } else if (z === 0 && w === 0) {
                for (let j = 0; j < count; j++) {
                    const [a, b] = pt((j + 0.5) / count, 2.53);
                    ring(near, a, b, 0.12, 0.57, 0.085);
                    scrolls(near, a, b, 0.15, 0.29);
                }
            }
        }
    }
    crest(base, mid, near, h + 2.15, metal);
    // Thin bars are subpixel well before the usual palace detail distances.
    return layeredModel(group, [base, mid, near], paint, lodge ? 12 : 35, 0.24);
}
