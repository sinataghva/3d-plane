import * as THREE from 'three';
import { exhibitBuilder, skinMarkings, windscreen } from './exhibitGeometry.js';

/** @typedef {ReturnType<typeof exhibitBuilder>} ExhibitParts */
const white = 0xeeeef1,
    rubber = 0x282c33,
    alloy = 0x9ca8b1,
    navy = 0x193568;
/** @param {ExhibitParts} b @param {number} x @param {number} z @param {number} groundToBody @param {number} radius */
export function wheels(b, x, z, groundToBody, radius, axles = 1) {
    b.cylinder(
        [x, (groundToBody + radius) / 2, z],
        radius * 0.24,
        radius * 0.21,
        groundToBody - radius,
        alloy
    );
    for (let i = 0; i < axles; i++)
        for (const side of [-1, 1]) {
            const dz = (i - (axles - 1) / 2) * radius * 2.35;
            b.cylinder(
                [x + side * radius * 0.63, radius, z + dz],
                radius,
                radius,
                radius * 0.53,
                rubber,
                [0, 0, Math.PI / 2]
            );
            b.cylinder(
                [x + side * radius * 0.91, radius, z + dz],
                radius * 0.5,
                radius * 0.5,
                0.05,
                alloy,
                [0, 0, Math.PI / 2]
            );
        }
}
/** External nacelle with inlet lip, recessed fan face and exhaust plug.
 * @param {ExhibitParts} b @param {number} x @param {number} y @param {number} z @param {number} r @param {number} len */
export function turbofan(b, x, y, z, r, len, color = white) {
    b.body(
        [
            [-0.62, 0.45],
            [-0.44, 0.68],
            [-0.38, 0.67],
            [-0.28, 0.94],
            [0.3, 1],
            [0.47, 0.94],
            [0.48, 0.84],
            [0.33, 0.79]
        ].map(([f, w]) => [z + f * len, y, r * w, r * w]),
        color,
        x
    );
    b.cylinder([x, y, z + 0.32 * len], r * 0.8, r * 0.8, 0.08, 0x26303a, [
        Math.PI / 2,
        0,
        0
    ]);
    b.oval([x, y, z + 0.34 * len], [r * 0.24, r * 0.24, r * 0.22], alloy);
    b.cylinder([x, y, z - 0.62 * len], r * 0.44, r * 0.44, 0.08, 0x373d40, [
        Math.PI / 2,
        0,
        0
    ]);
}
const SPECS = {
    jumbo: {
        length: 70.66,
        span: 59.64,
        height: 19.71,
        r: 3.18,
        y: 5.7,
        engines: 4,
        title: 'AIR FRANCE',
        name: 'Boeing 747-128 · F-BPVJ'
    },
    super: {
        length: 72.7,
        span: 79.8,
        height: 24.1,
        r: 3.58,
        y: 6.25,
        engines: 4,
        title: 'AIRBUS A380',
        name: 'Airbus A380 · F-WWDD'
    },
    mercure: {
        length: 34.84,
        span: 30.55,
        height: 11.36,
        r: 1.75,
        y: 3.17,
        engines: 2,
        title: 'AIR INTER',
        name: 'Dassault Mercure · F-BTTD'
    },
    falcon: {
        length: 25.68,
        span: 25.94,
        height: 7.47,
        r: 1.38,
        y: 2.55,
        engines: 2,
        title: 'FALCON 6X',
        name: 'Dassault Falcon 6X'
    }
};
/** @param {keyof typeof SPECS} type @param {string} [title] */
export function createExhibitAirliner(type, title) {
    const s = SPECS[type],
        L = s.length,
        R = s.r,
        Y = s.y,
        H = s.height,
        S = s.span / 2;
    const jumbo = type === 'jumbo',
        superjumbo = type === 'super',
        falcon = type === 'falcon',
        mercure = type === 'mercure';
    const b = exhibitBuilder();
    const stations = [
        [-0.5, 0.04, 0.45],
        [-0.46, 0.32, 0.38],
        [-0.36, 0.74, 0.15],
        [-0.26, 0.98, 0.02],
        [0, 1, 0],
        [0.12, 1, 0],
        [0.22, 1, 0],
        [0.31, 0.99, 0.01],
        [0.39, 0.94, 0.06],
        [0.445, 0.78, 0.01],
        [0.473, 0.55, -0.11],
        [0.49, 0.33, -0.18],
        [0.5, 0.035, -0.23]
    ].map(([z, w, dy]) => {
        const hump = jumbo
            ? 1 +
              0.44 *
                  Math.min(1, Math.max(0, (z - 0.1) / 0.13)) *
                  Math.min(1, Math.max(0, (0.49 - z) / 0.08))
            : superjumbo
              ? 1.27
              : 1;
        return [z * L, Y + dy * R + (hump - 1) * R * 0.68, w * R, w * R * hump];
    });
    b.body(stations, white);
    for (const side of [-1, 1]) {
        b.wing(
            [
                [R * 0.68, Y - 0.37 * R, 0.125 * L, -0.17 * L, 1.3 * R],
                [S * 0.4, Y - 0.16 * R, 0.038 * L, -0.14 * L, 0.58 * R],
                [S * 0.69, Y + 0.06 * R, -0.056 * L, -0.16 * L, 0.32 * R],
                [S, Y + 0.64 * R, -0.15 * L, -0.18 * L, 0.095 * R]
            ],
            0xc9d1d8,
            side
        );
        b.wing(
            [
                [R * 0.38, Y + 0.35 * R, -0.32 * L, -0.49 * L, 0.44 * R],
                [S * 0.34, Y + R * 0.84, -0.445 * L, -0.495 * L, 0.09 * R]
            ],
            0xc0c9d2,
            side
        );
        for (const f of [0.43, 0.56, 0.67]) {
            const x = S * f,
                z = L * (-0.105 - 0.06 * f);
            b.oval(
                [side * x, Y - R * 0.17 + f * R * 0.4, z],
                [R * 0.115, R * 0.14, L * 0.044],
                alloy
            );
        }
        if (falcon)
            b.fin(
                [
                    [-L * 0.177, Y + R * 0.63],
                    [-L * 0.144, Y + R * 1.52],
                    [-L * 0.16, Y + R * 1.56],
                    [-L * 0.182, Y + R * 0.64]
                ],
                0.1,
                navy,
                side * (S - 0.05 - (Y + R * 1.56) * Math.sin(0.035)),
                -side * 0.035
            );
        const engines = falcon
            ? [0.2]
            : s.engines === 4
              ? [0.35, 0.67]
              : [0.34];
        for (const e of engines) {
            const r = R * (superjumbo ? 0.42 : falcon ? 0.44 : 0.4),
                z = falcon ? -L * 0.266 : (0.19 - 0.28 * e) * L,
                y = falcon
                    ? Y + 0.53 * R
                    : Y - 0.64 * R + (e - 0.35) * R * 0.72;
            const x = falcon ? R * 1.29 : S * e;
            b.box(
                [side * x, y + r * 0.79, z - L * 0.025],
                [r * 0.42, r * 0.95, L * 0.065],
                alloy
            );
            turbofan(
                b,
                side * x,
                y,
                z,
                r,
                r * (jumbo ? 3.7 : 3.16),
                falcon ? navy : white
            );
        }
        wheels(
            b,
            side * S * (falcon ? 0.15 : 0.14),
            -L * 0.047,
            Y,
            R * 0.22,
            falcon || mercure ? 1 : 2
        );
        if (jumbo || superjumbo)
            wheels(
                b,
                side * R * 0.58,
                -L * 0.112,
                Y,
                R * 0.22,
                superjumbo ? 3 : 2
            );
    }
    const rootZ = -L * 0.31,
        tipZ = -L * 0.445;
    b.fin(
        [
            [rootZ, Y + R * 0.58],
            [tipZ, H],
            [-L * 0.489, H - 0.13],
            [-L * 0.472, Y + R * 0.54]
        ],
        R * 0.27,
        superjumbo || falcon ? navy : white
    );
    for (const side of [-1, 1]) {
        const x = side * R * 0.145;
        if (jumbo)
            for (let k = 0; k < 4; k++) {
                const dz = k * 0.016 * L;
                b.fin(
                    [
                        [rootZ - 0.025 * L - dz, Y + R * 0.91],
                        [tipZ - 0.002 * L - dz * 0.43, H - 0.48],
                        [tipZ - 0.01 * L - dz * 0.43, H - 0.48],
                        [rootZ - 0.034 * L - dz, Y + R * 0.91]
                    ],
                    0.04,
                    k === 3 ? 0xc92842 : navy,
                    x
                );
            }
        if (superjumbo)
            for (let k = 0; k < 3; k++) {
                const y = Y + R * 1.65 + k * R * 0.72,
                    offset = (y - Y) / (H - Y);
                b.fin(
                    [
                        [-L * (0.335 + 0.111 * offset), y],
                        [-L * (0.348 + 0.111 * offset), y + R * 0.45],
                        [-L * (0.42 + 0.048 * offset), y + R * 0.74],
                        [-L * (0.413 + 0.048 * offset), y + R * 0.43]
                    ],
                    0.04,
                    [0x81d0ed, 0x488dc3, 0x3064a4][k],
                    x
                );
            }
        if (mercure)
            b.fin(
                [
                    [-0.339 * L, Y + R],
                    [-0.449 * L, H - 0.38],
                    [-0.469 * L, H - 0.38],
                    [-0.366 * L, Y + R]
                ],
                0.04,
                0x183e77,
                x
            );
    }
    wheels(b, 0, L * 0.335, Y, 0.17 * R);
    windscreen(b, stations, L * 0.467, L * 0.438, L * 0.055);
    const model = b.finish(s.name);
    skinMarkings(
        model,
        stations,
        [-L * 0.45, L * 0.495, -0.35, 1.03],
        (ctx, side) => {
            const at = (/** @type {number} */ z) =>
                (side > 0 ? 1 - z : z) * 1024;
            /** @param {number} y @param {number} start @param {number} end @param {number} n @param {number} size */
            const row = (y, start, end, n, size) => {
                ctx.fillStyle = '#334a5a';
                for (let i = 0; i < n; i++)
                    ctx.fillRect(
                        at(start + ((end - start) * i) / (n - 1)) - size / 2,
                        y,
                        size,
                        falcon ? 21 : 10
                    );
            };
            row(
                118,
                0.11,
                0.867,
                falcon ? 11 : mercure ? 34 : 67,
                falcon ? 17 : 5
            );
            if (superjumbo) row(72, 0.16, 0.86, 58, 5);
            if (jumbo) row(62, 0.75, 0.874, 10, 6);
            ctx.font =
                'bold ' +
                (falcon ? 19 : superjumbo ? 28 : 34) +
                'px sans-serif';
            ctx.fillStyle = '#163657';
            ctx.textAlign = 'center';
            ctx.fillText(title ?? s.title, at(0.68), superjumbo ? 111 : 107);
            if (mercure || falcon) {
                ctx.fillStyle = mercure ? '#244878' : '#41536b';
                ctx.fillRect(100, 148, 825, 8);
            }
        }
    );
    if (superjumbo) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 96;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.fillStyle = 'white';
            ctx.font = 'italic bold 60px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('A380', 128, 70);
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            for (const side of [-1, 1]) {
                const m = new THREE.Mesh(
                    new THREE.PlaneGeometry(L * 0.08, H * 0.16),
                    new THREE.MeshBasicMaterial({ map, alphaTest: 0.3 })
                );
                m.rotation.y = (side * Math.PI) / 2;
                m.position.set(side * (R * 0.145 + 0.05), H * 0.72, -L * 0.423);
                model.add(m);
            }
        }
    }
    return model;
}
