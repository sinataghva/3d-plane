import { Group, MathUtils } from 'three';
import { Batch, layeredModel } from './parisArchitecture.js';

/** @typedef {import('./seineBridges.js').Section} Section */
/** @typedef {(x:number,z:number)=>number} Grade */
/** @typedef {import('three').MeshLambertMaterial} Paint */
const metal = 0x516568,
    shadow = 0x37484e,
    stone = 0xc6b79f,
    silver = 0xb9c2c1;
const sides = [-1, 1];

// Interpolate the actual deck heights, including ramps, along each independent
// alignment. Wider decks can carry many tracks, split or joined at either end.
/** @param {Section[]} sections @param {number} x @param {number} z @param {Grade} upper */
function railLevel(sections, x, z, upper) {
    let best = Infinity,
        level = 0;
    for (let j = 1; j < sections.length; j++) {
        const a = sections[j - 1],
            b = sections[j],
            dx = b.x - a.x,
            dz = b.z - a.z;
        const t = MathUtils.clamp(
            ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1),
            0,
            1
        );
        const d = (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2;
        if (d >= best) continue;
        best = d;
        level = MathUtils.lerp(a.y, b.y, t);
        if ((j === 1 && t === 0) || (j === sections.length - 1 && t === 1))
            level = upper(x, z) + 0.08;
    }
    return level;
}

/** @param {Batch} bed @param {Batch} mid @param {Batch} near @param {number[]} a @param {number[]} b @param {boolean} embedded */
function track(bed, mid, near, a, b, embedded) {
    const dx = b[0] - a[0],
        dz = b[2] - a[2],
        len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const at = (
        /** @type {number} */ u,
        /** @type {number} */ v,
        /** @type {number} */ h
    ) => [
        a[0] + v * dx - (u * dz) / len,
        a[1] + (b[1] - a[1]) * v + h,
        a[2] + v * dz + (u * dx) / len
    ];
    bed.quad(
        at(-1.65, 0, 0.06),
        at(1.65, 0, 0.06),
        at(1.65, 1, 0.06),
        at(-1.65, 1, 0.06),
        embedded ? 0x746e64 : 0x544e47
    );
    for (const s of sides) {
        const u = s * 0.718;
        mid.quad(
            at(u - 0.092, 0, 0.17),
            at(u + 0.092, 0, 0.17),
            at(u + 0.092, 1, 0.17),
            at(u - 0.092, 1, 0.17),
            silver
        );
    }
    if (!embedded) {
        const n = Math.max(1, Math.round(len / 0.86));
        for (let j = 0; j < n; j++) {
            const t = (j + 0.35) / n;
            near.quad(
                at(-1.22, t, 0.11),
                at(1.22, t, 0.11),
                at(1.22, t + 0.3 / n, 0.11),
                at(-1.22, t + 0.3 / n, 0.11),
                0x897763
            );
        }
    }
}

/** @param {string} id @param {number[][][]} paths @param {Section[]} sections @param {Grade} upper @param {Paint} paint */
export function railDeck(id, paths, sections, upper, paint) {
    const origin = sections[Math.floor(sections.length / 2)];
    const group = new Group(),
        base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    const rouelle = id === '623828794';
    group.name = rouelle ? 'Pont Rouelle' : 'Rail deck ' + id;
    group.position.set(origin.x, 0, origin.z);
    const tram = ['183627223', '263947452', '440813081', '440813092'].includes(
        id
    );
    for (const path of paths) {
        for (let j = 1; j < path.length; j++) {
            const [x, z] = path[j - 1],
                dx = path[j][0] - x,
                dz = path[j][1] - z;
            const n = Math.ceil(Math.hypot(dx, dz) / 4);
            const row = (/** @type {number} */ t) => {
                const px = x + t * dx,
                    pz = z + t * dz;
                return [
                    px - origin.x,
                    railLevel(sections, px, pz, upper),
                    pz - origin.z
                ];
            };
            let a = row(0);
            for (let i = 1; i <= n; i++) {
                const b = row(i / n);
                track(base, mid, near, a, b, tram);
                a = b;
            }
        }
    }
    // The main arch crosses the western channel, with its feet on the
    // Île aux Cygnes and the right bank. Keep the centre free of piers.
    if (rouelle) {
        for (const s of sides) {
            for (let j = 19; j < 28; j++) {
                const at = (/** @type {number} */ i, dy = 0) => {
                    const p = sections[i];
                    return [
                        p.x - origin.x + s * p.nx * 5.3,
                        p.y + dy + p.arch,
                        p.z - origin.z + s * p.nz * 5.3
                    ];
                };
                base.bar(at(j), at(j + 1), 1.2, metal);
                mid.bar(at(j, 1.3), at(j + 1, 1.3), 0.52, metal);
                mid.bar(at(j), at(j + 1, 1.3), 0.4, metal);
                const p = at(j);
                if (j > 19)
                    mid.bar(p, [p[0], sections[j].y, p[2]], 0.42, metal);
            }
        }
    }
    return layeredModel(
        group,
        [base, mid, near],
        paint,
        Math.hypot(sections[0].x - origin.x, sections[0].z - origin.z),
        0.74
    );
}

// Simplified axes through the mapped elevated approaches. The first pair
// of long straight sections mark the banks of the suspended Line 5 span.
const line5 = [
    [3212, 2829],
    [3213, 2847],
    [3209, 2869],
    [3202, 2883],
    [3191, 2898],
    [3084, 2994],
    [3041, 3032],
    [3024, 3045],
    [3010, 3054],
    [2971, 3077],
    [2933, 3099],
    [2916, 3107],
    [2898, 3114],
    [2879, 3121],
    [2854, 3129],
    [2830, 3140],
    [2817, 3152],
    [2805, 3170],
    [2786, 3201],
    [2760, 3256],
    [2713, 3352]
];
const line6 = [
    [3804, 3431],
    [3718, 3502],
    [3594, 3604],
    [3575, 3619],
    [3533, 3648],
    [3470, 3696],
    [3394, 3757],
    [3376, 3772],
    [3323, 3808],
    [3268, 3843],
    [3236, 3861],
    [3129, 3916],
    [2995, 3984],
    [2805, 4079],
    [2589, 4189]
];
/** @param {boolean} austerlitz @param {Grade} upper @param {Paint} paint */
export function elevatedMetro(austerlitz, upper, paint) {
    const axis = austerlitz ? line5 : line6;
    const [cx, cz] = austerlitz ? [3139, 2945] : [3656, 3554];
    const group = new Group(),
        base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    group.name = austerlitz ? 'Viaduc d’Austerlitz' : 'Pont de Bercy · Ligne 6';
    group.position.set(cx, 0, cz);
    const grade = upper(cx, cz) + (austerlitz ? 13.5 : 15);
    /** @type {{x:number,z:number,y:number,arch:number,pier:boolean}[]} */
    const nodes = [];
    for (let j = 1; j < axis.length; j++) {
        const [x, z] = axis[j - 1],
            dx = axis[j][0] - x,
            dz = axis[j][1] - z;
        const suspended = austerlitz && j === 5;
        const n = suspended
            ? 24
            : Math.ceil(Math.hypot(dx, dz) / (austerlitz ? 18 : 15));
        for (let i = j === 1 ? 0 : 1; i <= n; i++) {
            const wx = x + (dx * i) / n,
                wz = z + (dz * i) / n;
            const ground = upper(wx, wz);
            const first = axis[0],
                last = axis[axis.length - 1];
            const ramp = MathUtils.smoothstep(
                Math.min(
                    Math.hypot(wx - first[0], wz - first[1]),
                    Math.hypot(wx - last[0], wz - last[1])
                ),
                0,
                85
            );
            const y = MathUtils.lerp(
                ground + 0.12,
                Math.max(grade, ground + 7.2),
                ramp
            );
            const arch = suspended ? 4 * (i / n) * (1 - i / n) * 20 : 0;
            nodes.push({
                x: wx - cx,
                z: wz - cz,
                y,
                arch,
                pier: !suspended || i === n
            });
        }
    }
    const rows = nodes.map((p, i) => {
        const a = nodes[Math.max(0, i - 1)],
            b = nodes[Math.min(nodes.length - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        return {
            ...p,
            at: (/** @type {number} */ u, h = 0) => [
                p.x + (u * (b.z - a.z)) / len,
                p.y + h,
                p.z - (u * (b.x - a.x)) / len
            ]
        };
    });
    for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1],
            b = rows[i];
        base.quad(a.at(-4), a.at(4), b.at(4), b.at(-4), 0x655f57);
        base.quad(
            a.at(-4, -1.3),
            a.at(4, -1.3),
            b.at(4, -1.3),
            b.at(-4, -1.3),
            shadow
        );
        for (const s of sides) {
            const u = s * 4;
            track(base, mid, near, a.at(s * 1.76), b.at(s * 1.76), false);
            base.quad(
                a.at(u, -1.3),
                b.at(u, -1.3),
                b.at(u, 0.38),
                a.at(u, 0.38),
                austerlitz ? metal : stone
            );
            mid.bar(a.at(u, 1), b.at(u, 1), 0.18, metal);
            if (a.arch || b.arch) {
                const v = s * 4.9;
                base.bar(a.at(v, a.arch), b.at(v, b.arch), 1.55, metal);
                base.bar(a.at(v, a.arch + 2), b.at(v, b.arch + 2), 0.9, metal);
                mid.bar(a.at(v, a.arch), b.at(v, b.arch + 2), 0.43, shadow);
                mid.bar(a.at(v, a.arch + 2), b.at(v, b.arch), 0.43, shadow);
                mid.bar(b.at(v, b.arch), b.at(u), 0.36, metal);
                if (i % 2 === 0 && b.arch > 5)
                    mid.bar(b.at(0, b.arch), b.at(v, b.arch), 0.7, metal);
            }
        }
        if (!austerlitz && Math.hypot(b.x, b.z) < 105) {
            // Short masonry arches carry Line 6 above the road at Bercy.
            const cross = (
                /** @type {number} */ t,
                /** @type {number} */ u,
                /** @type {number} */ h
            ) => {
                const p = a.at(u, h),
                    q = b.at(u, h);
                return p.map((v, j) => MathUtils.lerp(v, q[j], t));
            };
            for (const sign of sides) {
                for (let j = 0; j < 8; j++) {
                    const t = j / 8,
                        v = (j + 1) / 8;
                    const depth = (/** @type {number} */ f) =>
                        -4.9 + 3.46 * Math.sqrt(4 * f * (1 - f));
                    const u = sign * 1.35;
                    base.quad(
                        cross(t, u, -1.23),
                        cross(v, u, -1.23),
                        cross(v, u, depth(v)),
                        cross(t, u, depth(t)),
                        stone
                    );
                    mid.quad(
                        cross(t, u, depth(t)),
                        cross(v, u, depth(v)),
                        cross(v, 0, depth(v)),
                        cross(t, 0, depth(t)),
                        0x958875
                    );
                }
            }
        }
        if (!b.pier) continue;
        const low = upper(cx + b.x, cz + b.z) - 2;
        base.box(
            b.x,
            low,
            b.z,
            2.7,
            b.y - 1 - low,
            2.7,
            austerlitz ? metal : stone
        );
        mid.bar(b.at(-3.9, -1.58), b.at(3.9, -1.58), 1.17, stone);
        if (!austerlitz) {
            for (const s of sides)
                mid.bar(b.at(0, -4), b.at(3.4 * s, -1.6), 0.85, stone);
        }
    }
    const radius = austerlitz ? 620 : 1420;
    return {
        ...layeredModel(group, [base, mid, near], paint, 240),
        trainPath: rows.map((p) => {
            const [x, y, z] = p.at(1.76, 0.25);
            return [cx + x, cz + z, 0, y];
        }),
        /** @param {number} wx @param {number} wz @param {number} y @param {number} r */
        contains(wx, wz, y, r) {
            const x = wx - cx,
                z = wz - cz;
            if (Math.abs(x) > radius + r || Math.abs(z) > radius + r)
                return false;
            for (let i = 1; i < rows.length; i++) {
                const a = rows[i - 1],
                    b = rows[i],
                    dx = b.x - a.x,
                    dz = b.z - a.z;
                const t = MathUtils.clamp(
                    ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz),
                    0,
                    1
                );
                const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
                if (d > 5.7 + r) continue;
                const h = MathUtils.lerp(a.y, b.y, t);
                if (
                    b.pier &&
                    Math.abs(x - b.x) < 1.35 + r &&
                    Math.abs(z - b.z) < 1.35 + r &&
                    y <= b.y + r
                )
                    return true;
                if (
                    !austerlitz &&
                    Math.hypot(b.x, b.z) < 105 &&
                    d <= 1.35 + r &&
                    y <= h &&
                    y >= h - 4.9 + 3.46 * Math.sqrt(4 * t * (1 - t)) - r
                )
                    return true;
                if (y < h - 1.3 - r) continue;
                if (d <= 4 + r && y <= h + 1 + r) return true;
                const arch = MathUtils.lerp(a.arch, b.arch, t);
                if (
                    arch > 0 &&
                    y <= h + arch + 2.6 + r &&
                    (d > 3.8 - r || y >= h + arch - 0.65 - r)
                )
                    return true;
            }
            return false;
        }
    };
}
