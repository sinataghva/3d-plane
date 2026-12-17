/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const tau = 2 * Math.PI,
    concrete = 0xc6c1b6,
    cream = 0xe7e4dc,
    shadow = 0x485462,
    navy = 0x243f72;
const sides = [-1, 1];

// The roof undulates along the long stands. Each frame continues up from
// the concourse then cantilevers inwards over both tiers of seating.
/** @param {number} t */
function height(t) {
    return 35 + 10 * Math.cos(t) ** 2;
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function parc(base, mid, near) {
    const pitch = 3.6;
    base.box(0, -4, 0, 92, pitch + 4, 130, 0x537844);
    for (let i = 0; i < 14; i++)
        mid.box(
            0,
            pitch,
            i * 7.5 - 48.75,
            68,
            0.08,
            7.5,
            i % 2 ? 0x598749 : 0x669354
        );
    const line = (
        /** @type {number} */ x,
        /** @type {number} */ z,
        /** @type {number} */ w,
        /** @type {number} */ d
    ) => mid.box(x, pitch + 0.08, z, w, 0.06, d, cream);
    line(0, 0, 68, 0.27);
    mid.revolve(
        0,
        0,
        [
            [9, 3.8],
            [9.3, 3.8]
        ],
        cream,
        32
    );
    for (const s of sides) {
        line(s * 34, 0, 0.26, 105);
        line(0, s * 52.5, 68, 0.26);
        for (const [w, d] of [
            [40.3, 16.5],
            [18.3, 5.5]
        ]) {
            line(0, s * (52.5 - d), w, 0.26);
            for (const k of sides)
                line((k * w) / 2, s * (52.5 - d / 2), 0.26, d);
        }
        for (const k of sides)
            near.box(k * 3.66, 3.8, s * 52.5, 0.19, 2.44, 0.19, cream);
        near.box(0, 6.14, s * 52.5, 7.5, 0.19, 0.19, cream);
    }
    const n = 50;
    for (let i = 0; i < n; i++) {
        const a = (tau * i) / n,
            b = (tau * (i + 1)) / n;
        const profile = (/** @type {number} */ t) => {
            const p = (
                /** @type {number} */ w,
                /** @type {number} */ y,
                /** @type {number} */ d
            ) => [w * Math.cos(t), y, d * Math.sin(t)];
            const h = height(t);
            return [
                p(48, 2, 70),
                p(48, 6, 70),
                p(63, 15, 88),
                p(63, 18, 88),
                p(61, 18, 86),
                p(76, h - 5, 104),
                p(81, h - 4, 109),
                p(77, 14, 104),
                p(70, 10, 99),
                p(70, -4, 99)
            ];
        };
        const u = profile(a),
            v = profile(b);
        for (const [k, c] of [
            shadow,
            navy,
            shadow,
            cream,
            i % 10 === 0 ? 0xc44045 : navy,
            concrete,
            shadow,
            concrete,
            shadow
        ].entries()) {
            base.quad(u[k], v[k], v[k + 1], u[k + 1], c);
        }
        const frame = (/** @type {number} */ t) => {
            const c = Math.cos(t),
                s = Math.sin(t),
                h = height(t);
            return [
                [72 * c, -4, 101 * s],
                [86 * c, 20, 116 * s],
                [88 * c, h - 3, 118 * s],
                [83 * c, h, 113 * s],
                [55 * c, h - 1, 80 * s]
            ];
        };
        const f = frame(a),
            g = frame(b);
        base.quad(f[3], g[3], g[4], f[4], i % 2 ? 0xb2b1ab : concrete);
        base.quad(f[2], g[2], g[3], f[3], concrete);
        base.quad(
            f[4],
            g[4],
            [g[4][0], g[4][1] - 2, g[4][2]],
            [f[4][0], f[4][1] - 2, f[4][2]],
            shadow
        );
        for (let j = 1; j < f.length; j++)
            base.bar(f[j - 1], f[j], j === 4 ? 1.15 : 2.6, cream);
        for (const k of [1, 4]) {
            mid.bar(u[k], u[k + 1], 0.97, concrete);
            for (let j = 1; j < 8; j++) {
                const step = (/** @type {number[][]} */ p) =>
                    p[k].map((x, l) => x + ((p[k + 1][l] - x) * j) / 8);
                near.bar(step(u), step(v), 0.24, 0x7183a3);
            }
        }
        mid.bar(f[1], g[1], 1.3, concrete);
        near.bar(f[4], g[4], 0.65, cream);
    }
}

// A rounded rectangular bowl, with a closed roof and a separate office bar
// along the north side. The scales are folded panels on a recessed skin.
/** @param {number} t @param {number} y */
function panel(t, y, out = 0) {
    const r = 24 + Math.sin((Math.PI * (y - 8)) / 42) * 4 + out;
    return [
        53 * Math.sign(Math.cos(t)) + r * Math.cos(t),
        y,
        12 + 58 * Math.sign(Math.sin(t)) + r * Math.sin(t)
    ];
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function arena(base, mid, near) {
    const sections = Array.from({ length: 4 }, (_, q) =>
        Array.from(
            { length: 9 },
            (_, i) =>
                ((q + i / 8) * tau) / 4 +
                (i === 0 ? 0.00001 : i === 8 ? -0.00001 : 0)
        )
    ).flat();
    for (const [i, t] of sections.entries()) {
        const u = sections[(i + 1) % sections.length];
        const a = panel(t, 45),
            b = panel(u, 45);
        base.triangle([0, 47, 12], a, b, 0xc0c6ca);
        for (const [low, high, tint] of [
            [-5, 8, 0x516575],
            [8, 26, shadow],
            [26, 43, shadow],
            [43, 45, cream]
        ]) {
            base.quad(
                panel(t, low),
                panel(u, low),
                panel(u, high),
                panel(t, high),
                tint
            );
        }
        mid.bar(a, b, 1.3, cream);
        const count = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 5.6);
        for (let j = 0; j < count; j++) {
            for (let k = 0; k < 5; k++) {
                const corner = (
                    /** @type {number} */ f,
                    /** @type {number} */ h,
                    out = 0.4
                ) => {
                    const y = 8 + 6.85 * (k + h),
                        p = panel(t, y, out),
                        r = panel(u, y, out);
                    return p.map((v, l) => v + ((r[l] - v) * (j + f)) / count);
                };
                const l = corner(0.03, 0.04),
                    r = corner(0.97, 0.04),
                    top = corner(0.96, 0.96),
                    left = corner(0.04, 0.96),
                    ridge = corner(0.53, 0.44, 2.1);
                mid.triangle(l, r, ridge, 0x768894);
                mid.triangle(r, top, ridge, 0xb0bec7);
                mid.triangle(top, left, ridge, cream);
                mid.triangle(left, l, ridge, 0xd4dce0);
                if (!k) near.bar(l, r, 0.28, cream);
            }
        }
    }
    base.box(0, -5, -69, 155, 48, 31, 0x536e7c);
    for (let i = 0; i < 9; i++)
        mid.box(0, 7 + i * 4.4, -69, 156, 0.72, 32, silverGrey);
    for (let x = -74; x < 77; x += 4) near.box(x, 6, -85, 0.38, 37, 1, cream);
    for (let x = -54; x <= 54; x += 108) {
        base.box(x, 43, -69, 40, 4, 22, silverGrey);
        mid.box(x, 47, -69, 29, 1, 13, shadow);
    }
    // Roof seams stay on the same shallow facets as the roof.
    for (let i = 0; i < sections.length; i += 2)
        near.bar([0, 47.26, 12], panel(sections[i], 45.26), 0.23, 0x98a5ac);
    for (const s of sides) {
        mid.box(0, 47.06, 12 + s * 9, 45, 0.4, 1.5, shadow);
        for (let i = -3; i <= 3; i++)
            near.box(i * 6, 47.46, 12 + s * 9, 4.7, 0.32, 1.4, silverGrey);
    }
}
const silverGrey = 0xcbd3d9;
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function venueContains(id, x, y, z) {
    if (id === 'arena') {
        if (Math.abs(x) < 78 && Math.abs(z + 69) < 16 && y < 47) return true;
        return (
            Math.hypot(
                Math.max(0, Math.abs(x) - 53),
                Math.max(0, Math.abs(z - 12) - 58)
            ) <= 28 && y <= 47.4
        );
    }
    const h = height(Math.atan2(z / 118, x / 88));
    const inner = Math.hypot(x / 48, z / 70),
        outer = Math.hypot(x / 88, z / 118);
    return (
        outer <= 1 &&
        y <= h + 1 &&
        (y <= 3.65 ||
            (y >= h - 3 && Math.hypot(x / 55, z / 80) >= 1) ||
            (inner >= 1 && y <= 6 + ((inner - 1) * (h - 6)) / 0.6))
    );
}
