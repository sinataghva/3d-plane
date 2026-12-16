import { warsawFountain } from './trocadero.js';
import { EllipseCurve, IcosahedronGeometry } from 'three';

/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */
const cream = 0xe7d8bc,
    light = 0xf6e9d0,
    plinth = 0xab8b75,
    zinc = 0xa39e92,
    glass = 0x394550,
    bronze = 0x716149,
    shadow = 0x756955;
const sides = [-1, 1];

// Fit the two edges of the museum galleries to r6826569. Equal distances
// along the centre line keep the bays evenly spaced as the curve tightens.
const bays = 26;
const arc = new EllipseCurve(65, 85, 129, 71, -Math.PI / 2, 0);
const sections = arc.getSpacedPoints(bays).map(({ x, y }, i) => {
    const t = arc.getTangentAt(i / bays);
    return { x, z: y, dx: -t.y, dz: t.x };
});
/** @param {number} x @param {number} y @param {number} z */
export function chaillotContains(x, y, z) {
    x = Math.abs(x);
    // Between the columns the foyer is open below the projecting slab.
    if (x < 21.5 && z > 73 && z < 77 && y > lower && y < 4.6) {
        const pier = (Math.floor(x / 4.6) + 0.5) * 4.6;
        return z >= 75 && Math.abs(x - pier) <= 0.75;
    }
    if (x <= 65 && y <= terraceHeight(x, z)) return true;
    if (x >= 27 && x <= 71 && z >= -16 && z <= 29) return y <= 27.8;
    if (x >= 35 && x <= 63 && z >= -22 && z <= 36) return y <= 25;
    if (x >= 179 && x <= 213 && z >= 81 && z <= 108) return y <= 21;
    if (x < 65 || z < 0 || z > 85 || y > 18.91) return false;
    // The inside and outside edges follow the same normals as the mesh.
    for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1],
            b = sections[i];
        if (
            (x - a.x) * a.dz - (z - a.z) * a.dx < 0 ||
            (x - b.x) * b.dz - (z - b.z) * b.dx > 0
        )
            continue;
        const u = b.x - a.x,
            v = b.z - a.z;
        return Math.abs((x - a.x) * v - (z - a.z) * u) <= 14 * Math.hypot(u, v);
    }
    return false;
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number} s */
function gallery(base, mid, near, s) {
    for (let i = 0; i < bays; i++) {
        const a = sections[i],
            b = sections[i + 1];
        // Join corresponding section vertices directly. The front is recessed
        // behind projecting stone fins, with a continuous cap and parapet.
        const panel = (
            /** @type {Batch} */ layer,
            /** @type {number} */ d,
            /** @type {number} */ y,
            /** @type {number} */ e,
            /** @type {number} */ h,
            /** @type {number} */ color
        ) => {
            layer.quad(
                [s * (a.x + a.dx * d), y, a.z + a.dz * d],
                [s * (b.x + b.dx * d), y, b.z + b.dz * d],
                [s * (b.x + b.dx * e), h, b.z + b.dz * e],
                [s * (a.x + a.dx * e), h, a.z + a.dz * e],
                color
            );
        };
        panel(base, 14, -14, 14, -0.4, plinth);
        panel(base, 14, -0.4, 14, 0.8, light);
        panel(base, 14, 0.8, 11, 0.8, cream);
        panel(base, 11, 0.8, 11, 15, glass);
        panel(base, -14, -14, -14, 15, cream);
        panel(base, 11, 15, 14.6, 15, shadow);
        panel(base, 14.6, 15, 14.6, 17.4, cream);
        panel(base, -14, 15, -14.5, 17.4, cream);
        panel(base, -14.5, 17.4, 14.6, 17.4, light);
        panel(base, -13.6, 17.45, 13.6, 17.45, zinc);
        for (const y of [5, 10, 14])
            panel(near, 11.1, y, 11.1, y + 0.22, bronze);
        panel(mid, 14.65, 15.2, 14.65, 15.6, light);
        const angle = Math.atan2(b.z - a.z, s * (b.x - a.x));
        const fin = {
            x: s * (a.x + a.dx * 12.7),
            z: a.z + a.dz * 12.7,
            w: 2.55,
            d: 3.5,
            angle: Math.atan2(-a.dx, s * a.dz)
        };
        base.block(fin, 0.7, 14.4, cream);
        const bay = {
            x: (s * (a.x + b.x)) / 2,
            z: (a.z + b.z) / 2,
            w: Math.hypot(b.x - a.x, b.z - a.z),
            d: 1,
            angle
        };
        for (const y of [1, 8])
            mid.block(
                {
                    ...bay,
                    x: bay.x - s * a.dx * 14,
                    z: bay.z - a.dz * 14,
                    w: 3.9
                },
                y,
                5,
                glass
            );
        if (i % 5 !== 0) {
            mid.block({ ...bay, w: bay.w + 0.08, d: 8 }, 17.46, 0.65, cream);
            mid.block(
                { ...bay, w: bay.w - 0.22, d: 7 },
                18.11,
                0.8,
                0x89969a,
                bay.w - 0.25,
                4.2
            );
        }
    }
    const x = s * 196;
    base.box(x, -14, 94.5, 34, 29, 27, cream);
    base.box(x, -14, 108, 34, 11, 1, plinth);
    base.box(x, 15, 94.5, 35, 1.8, 28, light);
    base.box(x, 16.8, 94, 30, 4, 23, cream);
    mid.box(x, 20.8, 94, 28, 0.2, 21, zinc);
    for (const j of [-1, 0, 1]) {
        mid.box(x + 8 * j, -3, 108, 5, 16, 0.6, glass);
        for (const y of [1, 5, 9])
            near.box(x + 8 * j, y, 108.35, 5, 0.25, 0.3, bronze);
    }
    for (let j = -3; j <= 3; j++)
        mid.box(x + j * 3.6, 17.3, 105.6, 2.1, 2.1, 0.5, glass);
    for (let j = -2; j <= 2; j++)
        mid.box(x + 17 * s, -2, 94 + j * 4, 1, 15, 2.1, glass);
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number} s */
function pavilion(base, mid, near, s) {
    const x = s * 49;
    base.box(x, -14, 6.5, 44, 37, 45, cream);
    base.box(x, -14, 6.5, 28, 37, 57, cream);
    base.box(x, 23, 6.5, 45, 1.6, 46, light);
    base.box(x, 23, 6.5, 29, 1.6, 58, light);
    base.box(x, 24.6, 6.5, 39, 2.6, 40, cream);
    base.box(x, 27.2, 6.5, 40, 0.6, 41, light);
    mid.box(x, 27.8, 6.5, 37, 0.15, 38, zinc);
    for (const j of sides) {
        mid.box(x + j * 10, 28, 6, 6, 0.6, 26, 0x89969a);
        for (let i = -2; i <= 2; i++)
            near.box(x + j * 10, 28.6, 6 + i * 5, 6.2, 0.15, 0.4, light);
        base.box(x + j * 10.4, -5, 35, 4, 27.8, 4, light);
        mid.box(x + j * 6, 2, 35, 2.4, 18, 2, light);
        const u = x + j * 7.7;
        base.box(u, -6, 37, 4, 12.5, 4.5, cream);
        mid.box(u, 6.5, 37, 4.4, 0.45, 4.9, light);
        mid.box(u, 6.95, 37, 3, 1, 3, plinth);
        near.revolve(
            u,
            37,
            [
                [0.85, 7.95],
                [0.56, 10.3],
                [1.04, 11.75],
                [0.38, 12.1],
                [0.51, 12.7],
                [0.32, 13.0]
            ],
            bronze,
            6
        );
        near.bar([u - 0.75, 11.6, 37], [u - 1.2, 9.6, 37.5], 0.42, bronze);
        near.bar([u + 0.75, 11.6, 37], [u + 1.15, 10.25, 37.5], 0.42, bronze);
    }
    mid.box(x, 1, 35, 7, 18, 0.8, glass);
    for (let i = 0; i < 5; i++)
        near.box(x, 4 + i * 3, 35.5, 7, 0.25, 0.3, bronze);
    mid.box(x, 19, 35.6, 16.8, 3.8, 2, 0xd1b995);
    for (let i = -6; i <= 6; i++)
        near.box(x + i * 1.16, 19.5, 36.64, 0.52, 2.7, 0.2, cream);
    for (let i = -2; i <= 2; i++)
        near.box(x + i * 1.25, 1.9, 35.55, 0.14, 17, 0.16, bronze);
    mid.box(x, 22.8, 35, 23, 0.4, 3.8, light);
    // Colonnades facing the esplanade.
    base.box(s * 27, 2, 6.5, 1.4, 18, 40, shadow);
    mid.box(s * 26, 20, 6.5, 3.5, 1.1, 43, light);
    for (let i = 0; i < 8; i++) {
        base.box(s * 25.6, 1, -13 + i * 5.5, 2.3, 19, 1.65, light);
        mid.box(s * 71, 4, -13 + i * 5.5, 1, 16, 2.7, glass);
    }
}

// Plan in local metres, rounded and mirrored from OSM 79749382, 79749365
// and 79749376. The regional elevation grid smooths the hillside, so the
// two stair flights share the available drop down to the garden entrance.
const upper = 5.6,
    landing = 1.8,
    lower = -3.5;
const paving = 0xd4c4ac,
    coping = 0xf5ebd6,
    riser = 0xc3b096;
const flights = [
    // Start at the top. x and z are the centre of the first edge.
    { x: 49, z: 62, dx: 0, dz: 15, w: 13, n: 38, top: upper, bottom: landing },
    {
        x: 42.5,
        z: 83,
        dx: -21,
        dz: 0,
        w: 12,
        n: 53,
        top: landing,
        bottom: lower
    }
];
/** @typedef {typeof flights[number]} Flight */
/** @param {number} x @param {number} z */
function terraceHeight(x, z) {
    if (z >= -25 && z < -16 && x <= 25)
        return 3.8 - 0.16 * Math.ceil((-16 - z) / 0.375);
    if (z >= -16 && z < 29 && x <= 27) return 3.8;
    if (z >= 29 && z < 44 && x <= 29) {
        if (z < 32) return 4 + 0.2 * Math.floor((z - 29) / 0.6);
        if (z < 42) return 4.8;
        return 5 + 0.2 * Math.floor((z - 42) / 0.5);
    }
    if (z >= 35 && z < 62 && x <= 65)
        return upper + (x >= 64.4 || (x >= 55.5 && z >= 61.4) ? 1 : 0);
    if (z >= 62 && z < 77 && x < 42.5)
        return upper + (z >= 76.4 || x >= 41.9 ? 1 : 0);
    if (z >= 77 && z <= 89 && x >= 42.5 && x <= 55.5)
        return landing + (z >= 88.4 || x >= 54.9 ? 1 : 0);
    if (z >= 77 && z <= 90 && x < 21.5) return lower;
    if (z > 90 && z <= 93 && x <= 20.5)
        return lower - Math.ceil((z - 90) / 0.375) * 0.15;
    if (z >= 89 && z <= 93 && x <= 44) return -4.7;
    for (const f of flights) {
        const t = f.dx ? (x - f.x) / f.dx : (z - f.z) / f.dz;
        const across = Math.abs(f.dx ? z - f.z : x - f.x);
        if (t < 0 || t > 1 || across > f.w / 2) continue;
        if (across >= f.w / 2 - 0.6 && (!f.dx || z > f.z))
            return f.top + (f.bottom - f.top) * t + 1;
        return f.top + ((f.bottom - f.top) * Math.ceil(t * f.n)) / f.n;
    }
    return -Infinity;
}

/** @param {Batch} base @param {Batch} mid @param {Flight} f @param {number} s */
function staircase(base, mid, f, s) {
    const half = f.w / 2;
    const at = (
        /** @type {number} */ t,
        /** @type {number} */ u,
        /** @type {number} */ y
    ) => [
        s * (f.x + t * f.dx + (f.dz ? u : 0)),
        y,
        f.z + t * f.dz + (f.dx ? u : 0)
    ];
    // A continuous folded surface avoids hidden box faces between treads.
    const edge = (/** @type {number} */ t, /** @type {number} */ y) => [
        at(t, -half, y),
        at(t, half, y)
    ];
    let prev = edge(0, f.top);
    for (let i = 1; i <= f.n; i++) {
        const y = f.top + ((f.bottom - f.top) * i) / f.n;
        const foot = edge((i - 1) / f.n, y),
            next = edge(i / f.n, y);
        base.strip(prev, foot, riser);
        base.strip(foot, next, cream);
        prev = next;
    }
    // Continuous cheeks with a projecting stone cap. The inside cheek
    // of the return is the theatre wall, high above the lower flight.
    for (const side of sides) {
        if (f.dx && side === -1) continue;
        const section = (/** @type {number} */ t, /** @type {number} */ y) =>
            [
                [half, -10],
                [half, y + 0.78],
                [half + 0.09, y + 0.78],
                [half + 0.09, y + 1],
                [half - 0.69, y + 1],
                [half - 0.69, y + 0.78],
                [half - 0.6, y + 0.78],
                [half - 0.6, -10]
            ].map(([u, h]) => at(t, side * u, h));
        const start = section(0, f.top),
            end = section(1, f.bottom);
        for (let j = 1; j < start.length; j++)
            base.quad(
                start[j - 1],
                start[j],
                end[j],
                end[j - 1],
                j === 4 ? coping : 0xd6c6ae
            );
        for (const row of [start, end])
            base.quad(row[0], row[3], row[4], row[7], cream);

        mid.bar(
            at(0, side * (half + 0.025), f.top + 0.74),
            at(1, side * (half + 0.025), f.bottom + 0.74),
            0.12,
            shadow
        );
    }
}

/** @param {Batch} base @param {Batch} mid */
function forecourt(base, mid) {
    // Widen the landing at the foot of the stairs, then ease it into the
    // mapped paths instead of leaving a drop at the edge of the last tread.
    for (const s of sides) {
        base.box(s * 32.25, -10, 91, 23.5, 5.3, 4, 0xc0ad9c);
        mid.box(s * 49, -4.9, 89.06, 5.8, 4.2, 0.19, shadow);
        mid.box(s * 49, -0.7, 89.16, 7, 0.55, 0.42, light);
        mid.box(s * 49, landing + 0.82, 88.7, 13.2, 0.2, 0.77, coping);
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function esplanade(base, mid, near) {
    forecourt(base, mid);
    for (let i = 0; i < 24; i++)
        base.box(
            0,
            -10,
            -16 - (i + 0.5) * 0.375,
            50,
            13.8 - (i + 1) * 0.16,
            0.375,
            cream
        );
    // The upper square, two short flights and the full-width cross terrace.
    base.box(0, -10, 6.5, 54, 13.8, 45, paving);
    for (let i = 0; i < 5; i++)
        base.box(0, -10, 29.3 + i * 0.6, 58, 14 + i * 0.2, 0.6, cream);
    base.box(0, -10, 37, 58, 14.8, 10, paving);
    for (let i = 0; i < 4; i++)
        base.box(0, -10, 42.25 + i * 0.5, 58, 15 + i * 0.2, 0.5, cream);
    // Square stone borders around lighter centres on the Parvis.
    for (let j = -3; j <= 3; j++)
        for (let i = 0; i < 7; i++) {
            const x = j * 5.7,
                z = -12 + i * 5.8;
            mid.box(x, 3.8, z, 4.9, 0.04, 4.9, 0xa09383);
            mid.box(x, 3.84, z, 4.2, 0.04, 4.2, cream);
            near.box(x, 3.88, z, 2.4, 0.035, 2.4, 0xb6a890);
            near.box(x, 3.915, z, 1.8, 0.035, 1.8, cream);
        }
    base.box(0, -10, 53, 130, 15.6, 18, paving);
    base.box(0, -10, 67.25, 85, 15.6, 10.5, paving);
    // Recessed foyer. The underside of the balcony remains visible
    // between the piers, including on a low approach from the gardens.
    base.box(0, -10, 83.5, 43, 6.5, 13, paving);
    base.box(0, -10, 74.75, 43, 6.5, 4.5, shadow);
    base.box(0, 4.6, 74.75, 85, 1, 4.5, paving);
    base.quad(
        [-42.5, 4.6, 72.5],
        [42.5, 4.6, 72.5],
        [42.5, 4.6, 77],
        [-42.5, 4.6, 77],
        shadow
    );
    base.box(0, -3.5, 72.6, 43, 8.1, 0.3, glass);
    mid.box(0, 0.1, 72.9, 43, 0.52, 0.65, bronze);
    for (let i = -4; i <= 4; i++) {
        const x = i * 4.6;
        for (const d of sides) {
            near.box(x + d * 1.1, -3.5, 72.86, 0.13, 8.1, 0.16, bronze);
            near.box(x + d * 0.91, -2.3, 72.98, 0.09, 0.9, 0.13, light);
        }
        mid.box(x, -3.5, 72.91, 0.16, 8.1, 0.23, bronze);
    }
    for (let i = 0; i <= 9; i++) {
        const x = (i - 4.5) * 4.6;
        base.box(x, -3.5, 76, 1.5, 8.1, 2, cream);
        mid.box(x, 4.59, 77.06, 1.54, 1, 0.16, riser);
        near.box(x, 4.71, 77.17, 1.08, 0.72, 0.15, cream);
    }
    // Mark out the apron on the terrace and the joints in the stone coping.
    for (const z of [46, 59.7, 70.2, 75.2])
        mid.box(0, upper, z, 83, 0.045, 0.36, 0xb6a28c);
    for (const x of [-39, -20, 20, 39])
        mid.box(x, upper, 60.5, 0.4, 0.05, 30, 0xb6a28c);
    for (let i = -9; i <= 9; i++)
        near.box(i * 4.6, upper, 77.03, 0.07, 0.83, 0.08, riser);
    base.box(0, 5.6, 76.7, 85, 0.82, 0.6, cream);
    base.box(0, 6.42, 76.7, 85.2, 0.18, 0.94, coping);
    mid.box(0, 5.44, 77.05, 85, 0.16, 0.22, light);
    for (let i = 0; i < 8; i++)
        base.box(
            0,
            -10,
            90 + (i + 0.5) * 0.375,
            41,
            6.5 - (i + 1) * 0.15,
            0.375,
            cream
        );
    for (const s of sides) {
        base.box(s * 47, -10, 39.5, 36, 15.6, 9, paving);
        base.box(s * 32, -10, 74.75, 21, 14.6, 4.5, cream);
        base.box(s * 49, -10, 83, 13, 11.8, 12, paving);
        base.box(s * 49, landing, 88.7, 13, 1, 0.6, cream);
        base.box(s * 55.2, landing, 83, 0.6, 1, 12, cream);
        base.box(s * 64.7, upper, 48.5, 0.6, 1, 27, cream);
        base.box(s * 60.25, upper, 61.7, 9.5, 1, 0.6, cream);
        base.box(s * 42.2, upper, 69.5, 0.6, 1, 15, cream);
        for (const f of flights) staircase(base, mid, f, s);
        // Long raised planters separate the viewing edge from the parvis.
        mid.box(s * 28, upper, 65.8, 15.6, 0.68, 3.1, cream);
        mid.box(s * 28, upper + 0.68, 65.8, 15.2, 0.72, 2.75, 0x59683e);
        for (const z of [49, 57]) {
            mid.box(s * 48.5, upper, z, 7, 0.06, 7, 0xae9e87);
            mid.box(s * 48.5, upper + 0.06, z, 6, 0.05, 6, cream);
            near.box(s * 48.5, upper + 0.11, z, 3, 0.04, 3, paving);
        }
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
function gardens(base, mid, near, ground) {
    warsawFountain(base, mid, near, ground);
    // Clumps on the flanking lawns leave the ponds and garden buildings open.
    const groves = [
        [-139, 94],
        [-97, 73],
        [-83, 106],
        [-89, 146],
        [-154, 183],
        [-108, 165],
        [-172, 113],
        [-173, 75],
        [-120, 210],
        [-127, 235],
        [107, 149],
        [168, 117],
        [120, 98],
        [153, 209],
        [118, 247],
        [92, 242],
        [-109, 189],
        [-89, 207],
        [-91, 230],
        [96, 75],
        [86, 119],
        [90, 172],
        [85, 224],
        [114, 208],
        [151, 129],
        [150, 88],
        [117, 70]
    ];
    const greens = [
        0x536942, 0x71834d, 0x687746, 0x466044, 0x84985f, 0x4b563e, 0x536737
    ];
    let seed = 6826569;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const crown = new IcosahedronGeometry(1);
    const vertices = crown.getAttribute('position');
    const normals = Array.from(vertices.array);
    const tree = (
        /** @type {number} */ x,
        /** @type {number} */ z,
        scale = 1
    ) => {
        const y = ground(x, z),
            h = (9 + random() * 11) * scale,
            w = (5 + random() * 5) * scale;
        base.column(x, y - 1, z, 0.53, h * 0.55, 0x635444, 3);
        // Two offset lobes break up repeated silhouettes at low altitude.
        const tint = greens[Math.floor(random() * greens.length)];
        for (const sign of sides) {
            const radius = w * (0.69 + random() * 0.23),
                u = x + sign * w * 0.36,
                v = z + sign * w * 0.23;
            const cy = y + h * (0.6 + sign * 0.055);
            base.smooth(base.positions.length, normals);
            const color = base.color.setHex(tint);
            for (let k = 0; k < vertices.count; k++) {
                const dy = vertices.getY(k);
                base.positions.push(
                    u + vertices.getX(k) * radius,
                    cy + dy * h * 0.412,
                    v + vertices.getZ(k) * radius
                );
                const shade = 0.88 + dy * 0.24;
                base.colors.push(
                    color.r * shade,
                    color.g * shade,
                    color.b * shade
                );
            }
        }
    };
    for (const [cx, cz] of groves)
        for (let i = 0; i < 10; i++) {
            const a = i * 2.4 + random() * 0.7,
                r = Math.sqrt(i) * 9.5,
                x = cx + Math.cos(a) * r,
                z = cz + Math.sin(a) * r;
            if (
                Math.abs(x) < 65 ||
                (x > 0 && z > 308 - 0.605 * x) ||
                (x < 0 && z > 307 + 0.565 * x) ||
                (x < -99 && x > -184 && z > 124 && z < 155) ||
                (x > 111 && x < 150 && z > 80 && z < 107) ||
                (x > 122 && x < 149 && z > 154 && z < 184) ||
                (x > 120 && z > 235) ||
                (x > 174 && z > 119 && z < 170) ||
                (z < 106 && Math.abs(x) > 166)
            )
                continue;
            tree(x, z);
        }
    // Smaller pollarded trees facing the Seine and the upper garden walks.
    for (const s of sides) {
        for (let i = 0; i < 11; i++) {
            const x = s * (100 + 12 * i);
            tree(x, 291 - 0.072 * x, 0.79);
        }
        for (let i = 0; i < 12; i++) {
            tree(s * 60, 101 + i * 12, 0.62);
        }
    }
    crown.dispose();
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
export function trocadero(base, mid, near, ground) {
    for (const s of sides) {
        gallery(base, mid, near, s);
        pavilion(base, mid, near, s);
    }
    esplanade(base, mid, near);
    gardens(base, mid, near, ground);
}
