import { pontNeuf } from './pontNeuf.js';
import { Group, MathUtils } from 'three';
import { Batch, layeredModel } from './parisArchitecture.js';

// Local x runs across the deck, z from the right bank to the left bank.
// The axes follow the parallel edges of the OSM outlines, ignoring the
// flared junctions that skew the generic bridge centreline at either end.
const alexandreId = '183620685',
    birId = '183602168';
const pylonSources = [
    'w230227013-0',
    'w230227014-0',
    'w230227015-0',
    'w64959941-0'
];
// The shelter, station roof and entrance are all tagged as buildings.
const stationSources = ['w54031755-0', 'w78473260-0', 'w249012590-0'];
/** @param {string} id */
export function bridgeBuildingSources(id) {
    // Two small cadastral outlines on the Line 6 ramp would otherwise
    // become 11 m apartment blocks across both tracks beside the ministry.
    if (id === '183625692') return ['w78158417-0', 'w78158796-0'];
    return id === alexandreId
        ? pylonSources
        : id === birId
          ? stationSources
          : [];
}
const signs = [-1, 1];
const stone = 0xcbbca3,
    trim = 0xeee2ca,
    bronze = 0x354549,
    gold = 0xffc448,
    blue = 0x749499,
    steel = 0x49625f,
    dark = 0x283b3c;
const spans = [
    [-114, -84, -30, 0],
    [20, 44, 86, 110]
];
const piers = spans.flatMap((row) => row.slice(1, -1));

/** @typedef {(z:number)=>number} Level */
/** @typedef {{base:Batch,mid:Batch,near:Batch,deck:Level,ground:Level}} Layout */

// A ruled surface between two cross sections. Heights follow the deck grade.
/** @param {Batch} batch @param {number} color @param {number} a @param {number} b
 * @param {number} x @param {number} u @param {number} y @param {number} v
 * @param {number} [endY] @param {number} [endV] */
function panel(batch, color, a, b, x, u, y, v, endY = y, endV = v) {
    batch.quad([x, y, a], [u, v, a], [u, endV, b], [x, endY, b], color);
}

/** @param {Batch} batch @param {number} x @param {number} y @param {number} z @param {number} direction */
function pegasus(batch, x, y, z, direction) {
    // A rearing horse and two swept, faceted wings, mirrored at the two banks.
    const p = (
        /** @type {number} */ u,
        /** @type {number} */ h,
        /** @type {number} */ v
    ) => [x + u, y + h, z + direction * v];
    batch.bar(p(0, 1, -1.35), p(0, 2.4, 0.75), 1.85, gold);
    batch.bar(p(0, 2, 0.52), p(0, 3.8, 1.14), 1.14, gold);
    batch.bar(p(0, 3.7, 1), p(0, 3.4, 2.1), 0.87, gold);
    for (const s of signs) {
        batch.bar(p(s * 0.38, 0.1, -1.64), p(s * 0.38, 1.35, -0.84), 0.5, gold);
        batch.bar(p(s * 0.38, 2, 0.63), p(s * 0.38, 1.55, 1.85), 0.42, gold);
        const root = p(0, 1.8, 0),
            tip = p(s * 1.65, 5, -2.25),
            edge = p(s * 1.7, 3.25, -2.05);
        batch.triangle(root, tip, edge, gold);
        batch.triangle(root, p(s * 0.8, 3.75, -0.55), tip, 0xffdb70);
    }
}

/** @param {Layout} l */
function alexandre({ base, mid, near, deck }) {
    // AFGC, Pont Alexandre III. One 107 m steel arch with bank abutments.
    const spring = 53.5;
    const depth = (/** @type {number} */ z) =>
        1.15 + 2.55 * Math.min(1, (z / spring) ** 2);
    const cuts = [
        -74,
        -66,
        -59,
        ...Array.from({ length: 25 }, (_, i) => spring * (i / 12 - 1)),
        59,
        66,
        74
    ];
    for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1],
            b = cuts[i],
            h = deck(a),
            k = deck(b),
            lo = h - depth(a),
            hi = k - depth(b);
        panel(base, 0x646665, a, b, -20, 20, h, h, k, k);
        panel(base, bronze, a, b, -20, 20, lo, lo, hi, hi);
        for (const s of signs) {
            const x = s * 20;
            panel(
                base,
                0xb6aca0,
                a,
                b,
                s * 11,
                x,
                h + 0.14,
                h + 0.14,
                k + 0.14,
                k + 0.14
            );
            panel(base, blue, a, b, x, x, lo, h, hi, k);
            panel(base, trim, a, b, x, x, h, h + 1.14, k, k + 1.14);
            panel(
                mid,
                bronze,
                a,
                b,
                x + 0.03 * s,
                x + 0.03 * s,
                h + 0.28,
                h + 0.93,
                k + 0.28,
                k + 0.93
            );
            panel(
                mid,
                trim,
                a,
                b,
                x,
                x - s * 0.55,
                h + 1.14,
                h + 1.14,
                k + 1.14,
                k + 1.14
            );
            panel(
                mid,
                0xd7b569,
                a,
                b,
                x + 0.06 * s,
                x + 0.06 * s,
                lo,
                lo + 0.21,
                hi,
                hi + 0.21
            );
            panel(
                near,
                0xe3decd,
                a,
                b,
                s * 10.4,
                s * 10.55,
                h + 0.045,
                h + 0.045,
                k + 0.045,
                k + 0.045
            );
            for (let j = 0; j < 5; j++) {
                const z = MathUtils.lerp(a, b, j / 5);
                near.box(x, deck(z) + 0.21, z, 0.27, 0.87, 0.23, trim);
            }
            if (Math.abs((a + b) / 2) < spring) {
                mid.bar([x, lo + 0.22, a], [x, h - 0.2, a], 0.32, trim);
                mid.bar([x, lo + 0.22, a], [x, k - 0.2, b], 0.22, trim);
            }
        }
        if (i % 2)
            panel(
                mid,
                trim,
                a,
                b,
                -0.11,
                0.11,
                h + 0.045,
                h + 0.045,
                k + 0.045,
                k + 0.045
            );
    }
    for (const end of signs) {
        const z = 65.5 * end,
            h = deck(z);
        base.box(0, h - 11, end * 63.75, 41, 9.95, 20.5, stone);
        for (const side of signs) {
            const x = 24.6 * side;
            base.box(side * 22.2, h - 10, z, 12, 10.22, 11, stone);
            base.box(x, h, z, 7, 2.65, 7, stone);
            base.box(x, h + 2.65, z, 5.25, 12.85, 5.25, trim);
            base.box(x, h + 15.5, z, 6.45, 1.05, 6.45, stone);
            base.box(x, h + 16.55, z, 4.4, 0.65, 4.4, gold);
            pegasus(base, x, h + 17.2, z, -end);
            mid.box(x, h + 2.42, z, 6.3, 0.65, 6.3, trim);
            mid.box(x, h + 14.7, z, 5.85, 0.44, 5.85, gold);
            for (const s of signs) {
                mid.box(x + s * 2.65, h + 4.3, z, 0.1, 9.2, 3.25, stone);
                mid.box(x, h + 4.3, z + s * 2.65, 3.25, 9.2, 0.1, stone);
                near.box(x + s * 2.68, h + 10, z, 0.12, 2.3, 1.2, gold);
                near.box(x, h + 10, z + s * 2.68, 1.2, 2.3, 0.12, gold);
            }
            mid.column(
                x - side * 3.9,
                h + 0.22,
                z - end * 3.1,
                1.32,
                2.5,
                bronze
            );
        }
    }
    for (const side of signs) {
        const x = side * 19.48;
        // A gilt cartouche and small bronze scrolls at the crown of the arch.
        const crest = (
            /** @type {number} */ angle,
            /** @type {number} */ scale
        ) => [
            side * (21 - scale * 0.48),
            deck(0) + 0.35 + 1.6 * scale * Math.sin(angle),
            1.3 * scale * Math.cos(angle)
        ];
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6,
                b = ((i + 1) * Math.PI) / 6;
            mid.triangle(crest(0, 0), crest(a, 0.78), crest(b, 0.78), bronze);
            mid.quad(
                crest(a, 0.78),
                crest(a, 1),
                crest(b, 1),
                crest(b, 0.78),
                gold
            );
        }
        for (const s of signs) {
            mid.bar(
                [side * 20.36, deck(0) - 0.26, s],
                [side * 20.24, deck(0) + 1.2, s * 3.4],
                1.2,
                bronze
            );
            mid.bar(
                [side * 20.3, deck(0) + 0.84, s * 3.2],
                [side * 20.22, deck(0) + 0.22, s * 5.7],
                0.69,
                bronze
            );
            near.column(
                side * 20.36,
                deck(0) + 1.22,
                s * 3.4,
                0.42,
                0.76,
                bronze
            );
        }
        for (let i = -6; i <= 6; i++) {
            const z = i * 9.15,
                h = deck(z);
            mid.column(x, h, z, 0.48, 1.5, bronze, 6);
            mid.column(x, h + 1.5, z, 0.2, 3.8, bronze, 6);
            mid.column(x, h + 5.25, z, 0.42, 0.8, 0xfff1cf, 6);
            for (const s of signs) {
                near.bar(
                    [x, h + 3.45, z],
                    [x, h + 4.7, z + s * 1.1],
                    0.22,
                    bronze
                );
                near.column(x, h + 4.6, z + s * 1.1, 0.37, 0.77, 0xfff1cf, 6);
            }
        }
    }
    return depth;
}

// The elevated line reaches the Passy hillside and the Bir-Hakeim platform.
// A gentle climb off the bridge compensates for the coarse elevation grid.
/** @param {number} z */
function track(z) {
    return 10.1 + MathUtils.clamp((z - 108) / 84, 0, 1) * 5.35;
}

/** @param {Layout} l */
function metro({ base, mid, near, deck, ground }) {
    for (let i = -36; i < 49; i++) {
        const a = i * 6,
            b = a + 6,
            h = track(a),
            k = track(b);
        const bottom = a >= -118 && a <= 114 ? deck(a) : ground(a) - 1;
        panel(base, dark, a, b, -3.65, 3.65, h, h, k, k);
        panel(
            base,
            dark,
            a,
            b,
            -3.65,
            3.65,
            h - 1.25,
            h - 1.25,
            k - 1.25,
            k - 1.25
        );
        for (const s of signs) {
            const x = 3.65 * s;
            panel(
                base,
                steel,
                a,
                b,
                x,
                x,
                h - 1.25,
                h + 0.6,
                k - 1.25,
                k + 0.6
            );
            panel(
                mid,
                0x92a19b,
                a,
                b,
                x,
                x - 0.18 * s,
                h + 0.6,
                h + 0.6,
                k + 0.6,
                k + 0.6
            );
            for (const offset of [1, 2.45]) {
                const u = s * offset;
                panel(
                    mid,
                    0xaaa79c,
                    a,
                    b,
                    u - 0.09,
                    u + 0.09,
                    h + 0.14,
                    h + 0.14,
                    k + 0.14,
                    k + 0.14
                );
            }
            if (bottom < h - 1 && a !== 12) {
                const u = 3.19 * s;
                base.box(u, bottom, a, 0.52, h - 1 - bottom, 0.56, steel);
                mid.box(u, h - 1.83, a, 0.86, 0.61, 0.92, dark);
                mid.box(u, bottom, a, 0.86, 0.74, 0.85, dark);
                for (const j of signs)
                    mid.bar(
                        [u, h - 3, a],
                        [u, h - 1.3, a + 2 * j],
                        0.31,
                        steel
                    );
            }
        }
        for (let j = 0; j < 6; j++) {
            const y = MathUtils.lerp(h, k, j / 6) + 0.06;
            near.quad(
                [-3, y, a + j],
                [3, y, a + j],
                [3, y, a + j + 0.27],
                [-3, y, a + j + 0.27],
                0x695f57
            );
        }
    }
    // The station canopy sits on an elevated platform. Leave the street
    // beneath it open except for the entrance and the shelter on the median.
    for (const s of signs) {
        base.box(s * 5, track(192) - 1.2, 243, 3.5, 1.9, 102, stone);
        base.box(s * 6.62, track(192) + 0.6, 243, 0.25, 2.4, 102, steel);
        mid.box(s * 6.76, track(192) + 1.35, 243, 0.1, 1.3, 102, 0x8ba9ad);
        mid.box(s * 6.7, track(192) + 2.78, 243, 0.36, 0.33, 102, trim);
    }
    const floor = ground(188);
    base.box(0, floor - 1, 188, 7.8, track(188) - floor, 8, stone);
    mid.box(0, floor, 183.9, 5.1, 3.8, 0.25, dark);
    base.box(0, ground(175) + 3.3, 175, 8, 0.35, 9.5, steel);
    for (const s of signs)
        base.box(s * 3, ground(175) - 1, 175, 0.35, 4.4, 8.5, bronze);
    for (let i = 0; i < 12; i++) {
        const p = (/** @type {number} */ n, /** @type {number} */ z) => [
            7 * Math.cos((n * Math.PI) / 12),
            track(204) + 3 + 3.2 * Math.sin((n * Math.PI) / 12),
            z
        ];
        base.quad(
            p(i, 192),
            p(i + 1, 192),
            p(i + 1, 294),
            p(i, 294),
            i % 3 === 1 ? 0x72939c : 0x54656b
        );
    }
    for (let z = 192; z <= 294; z += 6)
        for (const s of signs)
            mid.box(6.6 * s, track(z), z, 0.23, 3.1, 0.23, steel);
}

/** @param {Layout} l */
function birHakeim(l) {
    const { base, mid, near, deck } = l;
    // AFGC, Pont de Bir-Hakeim. Two three-span crossings meet on Île aux Cygnes.
    function depth(/** @type {number} */ z) {
        for (const row of spans)
            for (let i = 1; i < row.length; i++) {
                const a = row[i - 1],
                    b = row[i];
                if (z >= a && z <= b)
                    return 1.18 + 2.15 * ((2 * z - a - b) / (b - a)) ** 2;
            }
        return 3.33;
    }
    const cuts = [
        -118,
        ...spans.flatMap((row) =>
            row.flatMap((z, i) =>
                i
                    ? Array.from({ length: 8 }, (_, j) =>
                          MathUtils.lerp(row[i - 1], z, (j + 1) / 8)
                      )
                    : [z]
            )
        ),
        114
    ];
    for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1],
            b = cuts[i],
            h = deck(a),
            k = deck(b),
            lo = h - depth(a),
            hi = k - depth(b);
        panel(base, 0x636663, a, b, -12.35, 12.35, h, h, k, k);
        panel(base, dark, a, b, -12.35, 12.35, lo, lo, hi, hi);
        panel(
            base,
            0xa29987,
            a,
            b,
            -4.35,
            4.35,
            h + 0.12,
            h + 0.12,
            k + 0.12,
            k + 0.12
        );
        for (const s of signs) {
            const x = s * 12.35;
            panel(base, steel, a, b, x, x, lo, h + 0.96, hi, k + 0.96);
            panel(
                base,
                stone,
                a,
                b,
                s * 10.35,
                x,
                h + 0.13,
                h + 0.13,
                k + 0.13,
                k + 0.13
            );
            panel(
                mid,
                0x829995,
                a,
                b,
                x,
                x - 0.3 * s,
                h + 0.96,
                h + 0.96,
                k + 0.96,
                k + 0.96
            );
            panel(
                mid,
                dark,
                a,
                b,
                x + 0.04 * s,
                x + 0.04 * s,
                lo,
                lo + 0.25,
                hi,
                hi + 0.25
            );
            mid.bar([x, lo, a], [x, h + 0.11, a], 0.28, dark);
            panel(
                near,
                trim,
                a,
                b,
                s * 4.4,
                s * 4.55,
                h + 0.04,
                h + 0.04,
                k + 0.04,
                k + 0.04
            );
        }
    }
    for (const z of piers) {
        const h = deck(z);
        base.box(0, h - 13, z, 24.7, 11, 3.8, stone);
        for (const s of signs) {
            base.column(s * 12, h - 13, z, 1.95, 11, stone);
            mid.column(s * 12, h - 2.65, z, 2.05, 0.72, trim);
            mid.box(s * 12.62, h - 1.95, z, 1.7, 3.1, 2.6, bronze);
        }
    }
    for (const [a, b] of [
        [-118, -114],
        [0, 20],
        [110, 114]
    ]) {
        base.box(0, deck(a) - 13, (a + b) / 2, 24.7, 11.9, b - a, stone);
    }
    // Masonry portal at the island, with a clear path under the upper deck.
    const top = track(10);
    for (const s of signs) {
        base.box(4.05 * s, deck(10), 10, 2.25, top - deck(10), 8, stone);
        base.box(4.05 * s, top - 0.65, 10, 2.74, 0.8, 8.5, trim);
        base.box(4.05 * s, top + 0.15, 10, 1.85, 1.05, 7.3, stone);
        mid.box(s * 5.2, top - 5, 10, 0.23, 3.7, 4.9, bronze);
        for (let i = 0; i < 8; i++) {
            const z = 6 + i,
                y = top - 1.34 - 2.8 * ((i - 4) / 4) ** 2,
                v = top - 1.34 - 2.8 * ((i - 3) / 4) ** 2;
            panel(
                mid,
                trim,
                z,
                z + 1,
                s * 5.18,
                s * 5.18,
                y,
                top - 0.61,
                v,
                top - 0.61
            );
        }
    }
    metro(l);
    return depth;
}

/** @param {string} id @param {(x:number,z:number)=>number} upper @param {import('three').MeshLambertMaterial} paint */
export function createBridgeLandmark(id, upper, paint) {
    if (id === '53574164' || id === '53574149')
        return pontNeuf(id === '53574164', upper, paint);
    const alex = id === alexandreId;
    if (!alex && id !== birId) return null;
    const [x, z, yaw, start, end] = alex
        ? [-839.29, 707.03, -0.0725, -74, 74]
        : [-2739, 1594, 0.579, -118, 114];
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    const height = (/** @type {number} */ t) => upper(x + s * t, z + c * t);
    const origin = (height(start) + height(end)) / 2;
    const ground = (/** @type {number} */ t) => height(t) - origin;
    const left = ground(start),
        right = ground(end);
    const deck = (/** @type {number} */ t) => {
        const u = (t - start) / (end - start);
        return (
            0.19 +
            MathUtils.lerp(left, right, u) +
            (alex
                ? 3.7 * 4 * u * (1 - u)
                : 2.55 *
                  MathUtils.smoothstep(Math.min(t - start, end - t), 0, 49))
        );
    };
    const group = new Group();
    group.name = alex ? 'Pont Alexandre III' : 'Pont de Bir-Hakeim';
    group.position.set(x, origin, z);
    group.rotation.y = yaw;
    const base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    const depth = (alex ? alexandre : birHakeim)({
        base,
        mid,
        near,
        deck,
        ground
    });
    return {
        ...layeredModel(group, [base, mid, near], paint, alex ? 74 : 294),
        /** @param {number} wx @param {number} wz @param {number} wy @param {number} r */
        contains(wx, wz, wy, r) {
            const dx = wx - x,
                dz = wz - z;
            const u = Math.abs(dx * c - dz * s),
                t = dx * s + dz * c,
                y = wy - origin;
            if (u > (alex ? 29 : 15) + r) return false;
            if (!alex && t >= -216 - r && t <= 294 + r) {
                const rail = track(t);
                if (
                    u <= 3.65 + r &&
                    y >= rail - 1.25 - r &&
                    y <= rail + 0.6 + r
                )
                    return true;
                if (
                    t >= 192 - r &&
                    u <= 7 + r &&
                    y >= rail - 1.2 - r &&
                    y <= rail + 6.2 + r
                )
                    return true;
                if (
                    Math.abs(t - 10) <= 4 + r &&
                    u >= 2.92 - r &&
                    u <= 5.4 + r &&
                    y <= rail + 1.2 + r &&
                    y >= deck(10) - r
                )
                    return true;
                if (Math.abs(t - 188) <= 4 + r && u <= 3.9 + r && y <= rail + r)
                    return true;
                if (
                    Math.abs(t - 175) <= 4.75 + r &&
                    u <= 4 + r &&
                    y <= ground(175) + 3.65 + r &&
                    (y >= ground(175) + 3.3 - r || Math.abs(u - 3) <= 0.18 + r)
                )
                    return true;
                const post = 6 * Math.round(t / 6);
                if (
                    post !== 12 &&
                    Math.abs(t - post) <= 0.42 + r &&
                    Math.abs(u - 3.19) <= 0.43 + r &&
                    y <= rail + r &&
                    y >=
                        (post < start || post > end
                            ? ground(post) - 1
                            : deck(post)) -
                            r
                )
                    return true;
            }
            if (t < start - r || t > end + r) return false;
            const h = deck(MathUtils.clamp(t, start, end));
            if (
                alex &&
                Math.abs(Math.abs(t) - 65.5) <= 5.5 + r &&
                u >= 16 - r &&
                u <= 28.2 + r
            ) {
                if (y <= h + 0.25 + r) return true;
                if (
                    Math.abs(u - 24.6) <= 3.5 + r &&
                    Math.abs(Math.abs(t) - 65.5) <= 3.5 + r &&
                    y <= h + 22.2 + r
                )
                    return true;
            }
            if (
                alex &&
                Math.abs(u - 19.48) <= 0.5 + r &&
                Math.abs(t) <= 55.4 + r &&
                Math.abs(t - 9.15 * Math.round(t / 9.15)) <= 0.5 + r &&
                y >= h - r &&
                y <= h + 6.05 + r
            )
                return true;
            if (
                !alex &&
                u <= 13.95 + r &&
                y <= h + 1.15 + r &&
                piers.some((p) => Math.abs(p - t) <= 1.95 + r)
            )
                return true;
            if (u > (alex ? 20 : 12.35) + r || y > h + 1.14 + r) return false;
            if (y >= h - depth(t) - r) return true;
            return alex
                ? Math.abs(t) >= 53.5 - r
                : t <= -114 + r || t >= 110 - r || (t >= -r && t <= 20 + r);
        }
    };
}
