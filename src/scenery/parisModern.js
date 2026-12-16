import { IcosahedronGeometry } from 'three';
import { gardenTrees } from './parisGardenTrees.js';
/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const sides = [-1, 1],
    glass = 0x547581,
    bright = 0xe6e6de,
    steel = 0x94a4ae,
    slate = 0x43525d;
const books = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
];

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function library(base, mid, near) {
    const decking = 0xb69b7a;
    for (const s of sides) {
        base.box(0, -4, s * 105, 150, 14, 76, decking);
        base.box(s * 56, -4, 0, 38, 14, 134, decking);
        base.box(s * 37, 2, 0, 1.2, 8.5, 134, glass);
        base.box(0, 2, s * 67, 75, 8.5, 1.2, glass);
        for (let i = 0; i < 11; i++) {
            const h = 10 - 0.45 * i;
            mid.box(s * (75.5 + i), -4, 0, 1, 4 + h, 286, 0xc0ad91);
        }
        for (let z = -66; z <= 66; z += 3)
            near.box(s * 56, 10, z, 37, 0.08, 0.14, 0x927c66);
        for (let z = 69; z < 144; z += 3)
            near.box(0, 10, s * z, 150, 0.08, 0.14, 0x927c66);
    }
    base.box(0, -3, 0, 74, 7.5, 134, 0x586637);
    const grove = gardenTrees(mid, () => 4.5, 714);
    for (let i = 0; i < 99; i++)
        grove.tree(
            (grove.random() - 0.5) * 62,
            (grove.random() - 0.5) * 124,
            0.7 + grove.random() * 0.54
        );
    grove.dispose();
    for (const [sx, sz] of books) {
        for (const cross of [false, true]) {
            const x = sx * (cross ? 48.5 : 64.5),
                z = sz * (cross ? 129.8 : 106.3),
                w = cross ? 47 : 15,
                d = cross ? 15 : 32;
            base.box(x, 9.95, z, w, 69, d, glass);
            base.box(x, 79, z, w, 0.78, d, 0xc8d4d7);
            mid.box(x, 79.8, z, w - 3, 0.35, d - 3, slate);
            for (let i = 0; i < 18; i++) {
                mid.box(
                    x,
                    11 + 3.74 * i,
                    z,
                    w + 0.26,
                    0.46,
                    d + 0.26,
                    i % 4 ? steel : bright
                );
            }
            for (const s of sides) {
                const n = cross ? w : d;
                for (let j = 1; j < n; j += 1.85) {
                    const u = j - n / 2;
                    const col = s === (cross ? sz : sx) ? 0xb7b5a4 : 0x9caeb6;
                    if (cross)
                        near.box(
                            x + u,
                            14,
                            z + s * (d / 2 + 0.24),
                            1.13,
                            63,
                            0.15,
                            col
                        );
                    else
                        near.box(
                            x + s * (w / 2 + 0.24),
                            14,
                            z + u,
                            0.15,
                            63,
                            1.13,
                            col
                        );
                }
            }
        }
    }
}

// Twelve independent doubly curved patches. Width, rake, twist and the
// exposed edges vary, while all ribs sample the same surface as the glass.
const sails = [
    [-29, 11, 26, 34, 16, 1, 10, 7],
    [6, 14, 28, 40, 15, 1, -11, 5],
    [36, 9, 23, 32, 14, 1, -6, 9],
    [-37, -10, 23, 28, 16, -1, -9, 5],
    [-5, -12, 28, 42, 18, -1, 7, 9],
    [31, -11, 25, 36, 14, -1, 11, 8],
    [-18, 3, 26, 44, 13, 1, 9, 19],
    [15, 1, 23, 46, 16, -1, -12, 21],
    [-42, 0, 15, 32, 12, 1, 4, 10],
    [44, -3, 15, 28, 12, -1, -11, 4],
    [14, 18, 19, 24, 11, 1, -7, 4],
    [-14, -16, 20, 29, 13, -1, 9, 4]
];
/** @param {number[]} spec @param {number} u @param {number} v */
function sail([x, z, w, h, d, s, twist, foot], u, v) {
    const bend = Math.sin(v * Math.PI * 0.92);
    return [
        x + u * w * (0.83 + 0.19 * bend - 0.19 * v) + twist * (v - 0.5),
        foot +
            (h - foot) * v +
            (twist * u * 0.64 - 7 * u * u) * v +
            4 * u * (1 - v),
        z + s * (d * (bend * 0.91 - v * 0.41) - 5 * u * u) + twist * u * 0.36
    ];
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function fondation(base, mid, near) {
    base.box(0, -2, 0, 109, 2.45, 48, 0x537e83);
    for (let i = 0; i < 5; i++) {
        const h = [19, 29, 34, 28, 21][i],
            x = (i - 2) * 19;
        base.block(
            {
                x,
                z: (i % 2 ? 1 : -1) * 3,
                w: 25,
                d: 30,
                angle: i * 0.26 - 0.47
            },
            4,
            h - 3,
            bright,
            19,
            22
        );
        base.box(x, 0.4, 0, 22, 4, 28, glass);
        for (const side of sides) {
            mid.box(x, 5, side * 15, 20, 2.1, 1.1, glass);
            for (const j of [-7, 0, 7])
                mid.bar(
                    [x + j, 1, side * 15],
                    [x + j + 4, 11, side * 19],
                    0.62,
                    0xb89c77
                );
        }
        mid.box(x, h + 1, 0, 14, 0.4, 9, steel);
    }
    for (const [i, spec] of sails.entries()) {
        const p = (/** @type {number} */ j, /** @type {number} */ k) =>
            sail(spec, j / 6 - 1, k / 8);
        for (let j = 0; j <= 12; j++)
            for (let k = 0; k <= 8; k++) {
                const a = p(j, k);
                if (j < 12 && k < 8)
                    base.quad(
                        a,
                        p(j + 1, k),
                        p(j + 1, k + 1),
                        p(j, k + 1),
                        [0x769fa8, 0x90b5bd, 0xafcbd0, 0xc4d9dc][
                            Math.min(3, Math.floor((k + (i % 2)) / 2))
                        ]
                    );
                if (j < 12)
                    (k % 4 ? near : mid).bar(
                        a,
                        p(j + 1, k),
                        k % 4 ? 0.105 : 0.33,
                        bright
                    );
                if (k < 8)
                    (j % 3 ? near : mid).bar(
                        a,
                        p(j, k + 1),
                        j % 3 ? 0.12 : 0.36,
                        j % 3 ? steel : bright
                    );
            }
        for (const j of [1, 6, 11])
            mid.bar([spec[0] * 0.78, 4, 0], p(j, 4), 0.62, 0xbb976e);
    }
}

/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function geode(base, mid, near) {
    const geo = new IcosahedronGeometry(18, 9),
        pos = geo.getAttribute('position');
    base.smooth(0, Array.from(geo.getAttribute('normal').array));
    for (let i = 0; i < pos.count; i += 3) {
        const pts = [i, i + 1, i + 2].map((j) => [
            pos.getX(j),
            pos.getY(j) + 18,
            pos.getZ(j)
        ]);
        base.triangle(pts[0], pts[1], pts[2], 0xffffff);
        // Each undirected edge is drawn only once. Thin inset seams avoid
        // thousands of cylindrical struts or a second wireframe render pass.
        for (let k = 0; k < 3; k++) {
            const a = pts[k],
                b = pts[(k + 1) % 3];
            if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) continue;
            const edge = (/** @type {number[]} */ v, /** @type {number} */ d) =>
                v.map(
                    (q, j) =>
                        q +
                        (q - (j === 1 ? 18 : 0)) * 0.0009 +
                        d * (pts[(k + 2) % 3][j] - q)
                );
            near.quad(
                edge(a, 0),
                edge(b, 0),
                edge(b, 0.012),
                edge(a, 0.012),
                0x637581
            );
        }
    }
    geo.dispose();
    mid.column(0, -2, 0, 10, 5.4, slate, 36);
    mid.revolve(
        0,
        0,
        [
            [10, 3.4],
            [10.5, 3.6],
            [10.5, 3.85],
            [9, 3.85]
        ],
        bright,
        36
    );
}

// Approximate distant sky, the museum skyline and green water in reflection
// space. No cube cameras, external textures or extra scene renders.
/** @param {import('three').MeshLambertMaterial} paint */
export function mirrorPaint(paint) {
    const material = paint.clone();
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
 vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
 float az = atan(ray.z, ray.x);
 float block = floor(az * 18.);
 float building = .015 + .11 * fract(sin(block*45.87)*3921.);
 vec3 sky = mix(vec3(.82,.89,.92), vec3(.12,.34,.65), smoothstep(.02,.94,ray.y));
 float clouds = sin(4.*az+ray.y*14.) + sin(7.*az-ray.y*9.) + sin(9.*az+ray.y*12.);
 sky = mix(sky, vec3(.95), smoothstep(.41,2.35,clouds)*.58*(1.-smoothstep(.66,.93,ray.y)));
 vec3 ground = mix(vec3(.09,.17,.18), vec3(.31,.38,.31), smoothstep(-.86,-.24,ray.y));
 vec3 city = mix(vec3(.08,.13,.16), vec3(.41,.44,.43), fract(block*.654));
 vec3 env = mix(ground, city, smoothstep(-.14,-.12,ray.y));
 env = mix(env,sky,smoothstep(building-.008,building+.008,ray.y));
 outgoingLight = env*(.15+.85*min(1.,length(outgoingLight))) + .06*outgoingLight;
 #include <opaque_fragment>`
        );
    };
    return material;
}

// Folded aluminium roof over the dark auditorium, rising into the tall
// west-facing screen. Each station gives the left and right roof edges.
const folds = [
    [-81, 38, 12, 47, 15],
    [-53, -7, 22, 44, 29],
    [-30, -50, 17, 47, 34],
    [1, -48, 32, 48, 24],
    [26, -49, 20, 45, 33],
    [51, -48, 24, 42, 22],
    [80, -41, 7, -24, 8]
];
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
export function philharmonie(base, mid, near) {
    base.revolve(
        1,
        0,
        [
            [31, -4, 51],
            [38, 16, 55],
            [32, 29, 45],
            [0, 30, 0]
        ],
        slate,
        24
    );
    const section = (/** @type {number[]} */ [z, l, a, r, b]) => [
        [l, a, z],
        [(l * 3 + r) / 4, a + 6, z],
        [(l + r) / 2, (a + b) / 2 + 7, z],
        [(l + 3 * r) / 4, b + 4, z],
        [r, b, z]
    ];
    for (let i = 1; i < folds.length; i++) {
        const a = section(folds[i - 1]),
            b = section(folds[i]);
        for (let j = 0; j < 4; j++) {
            base.quad(
                a[j],
                a[j + 1],
                b[j + 1],
                b[j],
                [0xbac6ce, 0x9daeb7, 0xd3dadb, 0x8899a6][(i + j) % 4]
            );
            mid.bar(a[j], b[j], 0.64, bright);
        }
        for (const j of [0, 4]) {
            const p = a[j],
                q = b[j];
            base.quad(
                p,
                q,
                [q[0] * 0.82, -4, q[2] * 0.94],
                [p[0] * 0.82, -4, p[2] * 0.94],
                i % 2 ? steel : 0x758693
            );
            mid.bar(p, q, 1.15, bright);
            for (let k = 1; k <= 4; k++) {
                const rib = (/** @type {number[]} */ v) => [
                    v[0] * (1.01 - 0.014 * k),
                    v[1] * (1 - k * 0.082),
                    v[2] * (1 - k * 0.004)
                ];
                near.bar(rib(p), rib(q), 0.48, k % 2 ? slate : bright);
            }
        }
    }
    const fin = (/** @type {number} */ u, /** @type {number} */ v) => [
        -28 + u * 24 + 3 * v,
        16 + v * (36 + u * 4),
        -34 + 86 * u + v * (5 - 16 * u)
    ];
    for (let i = 0; i < 40; i++)
        for (let j = 0; j < 20; j++) {
            const p = (/** @type {number} */ u, /** @type {number} */ v) =>
                fin((i + u) / 40, (j + v) / 20);
            base.quad(
                p(0, 0),
                p(1, 0),
                p(1, 1),
                p(0, 1),
                (i * 7 + j * 3) % 11 < 4 ? 0xb6bfc1 : 0xd9dcd7
            );
            if (i >= 6 && i < 34 && j >= 10 && j < 18) {
                const screen = (
                    /** @type {number} */ u,
                    /** @type {number} */ v
                ) => {
                    const [x, y, z] = p(u, v);
                    return [x - 0.26, y, z];
                };
                mid.quad(
                    screen(0, 0),
                    screen(1, 0),
                    screen(1, 1),
                    screen(0, 1),
                    0x344953
                );
                // A quiet graphic equalizer on the concert hall's park-side display.
                if (j - 10 < 2 + Math.floor(4 * Math.sin(i * 0.48) ** 2)) {
                    const glow = (
                        /** @type {number} */ u,
                        /** @type {number} */ v
                    ) => {
                        const [x, y, z] = screen(u, v);
                        return [x - 0.07, y, z];
                    };
                    near.quad(
                        glow(0.16, 0.12),
                        glow(0.84, 0.12),
                        glow(0.84, 0.86),
                        glow(0.16, 0.86),
                        j > 13 ? 0xd4b083 : 0x829fae
                    );
                }
            }
        }
    for (const u of [0, 1]) mid.bar(fin(u, 0), fin(u, 1), 1.8, bright);
    mid.bar(fin(0, 1), fin(1, 1), 1.8, bright);
    // The long pedestrian ramp crosses the lower face on the park side.
    for (let i = 0; i < 18; i++) {
        const edge = (/** @type {number} */ k, /** @type {number} */ x) => [
            x + 4 * Math.sin(k * 0.31),
            2 + k * 1.35,
            76 - k * 5.6
        ];
        base.quad(
            edge(i, -51),
            edge(i, -42),
            edge(i + 1, -42),
            edge(i + 1, -51),
            bright
        );
        mid.bar(edge(i, -51), edge(i + 1, -51), 1.7, steel);
    }
}
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function modernContains(id, x, y, z) {
    const a = Math.abs(x),
        b = Math.abs(z);
    if (id === 'geode')
        return (
            Math.hypot(x, y - 18, z) <= 18 || (y < 4 && Math.hypot(x, z) < 10)
        );
    if (id === 'bnf')
        return (
            (y <= 10 && (a >= 37 || b >= 67)) ||
            (a <= 72 &&
                b <= 137.3 &&
                ((a >= 57 && b >= 90.3) || (a >= 25 && b >= 122.3)))
        );
    if (id === 'fondation')
        return (
            (x / 61) ** 2 + (z / 32) ** 2 + (Math.max(0, y - 18) / 29) ** 2 <= 1
        );
    if (
        y > 32 &&
        y <= 56 &&
        z >= -34 &&
        z <= 52 &&
        Math.abs(x + 28 - (z + 34) * 0.28 - 3) < 3
    )
        return true;
    for (let i = 1; i < folds.length; i++) {
        const [u, l, h, r, j] = folds[i - 1],
            [v, m, k, s, n] = folds[i];
        if (z < u || z > v) continue;
        const t = (z - u) / (v - u);
        return (
            x >= l + (m - l) * t &&
            x <= r + (s - r) * t &&
            y <= Math.max(h + (k - h) * t, j + (n - j) * t) + 5
        );
    }
    return false;
}
