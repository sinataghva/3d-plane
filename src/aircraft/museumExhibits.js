import { exhibitBuilder } from './exhibitGeometry.js';
import { wheels } from './exhibitAirliners.js';

export function museumLauncher(/** @type {boolean} */ large) {
    const b = exhibitBuilder(),
        H = large ? 54 : 48,
        R = large ? 2.7 : 1.9,
        white = 0xf2f1e8;
    b.box([0, 0.27, 0], [large ? 12 : 6, 0.54, large ? 12 : 6], 0x9aa2a2);
    b.cylinder([0, 2.4, 0], R * 0.92, R, 3.8, 0x899498);
    b.cylinder([0, H * 0.44, 0], R, R, H * 0.72, white);
    for (const f of [0.12, 0.42, 0.71, 0.79])
        b.cylinder([0, H * f, 0], R * 1.012, R * 1.012, 0.21, 0xb5bdc0);
    b.cylinder(
        [0, H * 0.84, 0],
        R,
        R * (large ? 0.99 : 1.15),
        H * 0.095,
        white
    );
    b.cylinder(
        [0, H * 0.907, 0],
        R * (large ? 0.99 : 1.15),
        R * 0.85,
        H * 0.043,
        white
    );
    b.cylinder([0, H * 0.963, 0], R * 0.85, 0.04, H * 0.074, white);
    if (large)
        for (const side of [-1, 1]) {
            const x = side * 4.05,
                r = 1.49;
            b.cylinder([x, 2.65, 0], r * 0.95, r, 3.8, 0x8d999e);
            b.cylinder([x, 17.2, 0], r, r, 26.9, white);
            for (const y of [6.8, 16, 24.8, 29.8])
                b.cylinder([x, y, 0], r * 1.015, r * 1.015, 0.15, 0x9ea9b0);
            b.cylinder([x, 32.4, 0], r, 0.24, 3.6, white);
        }
    for (const side of [-1, 1]) {
        b.box([0, H * 0.75, side * R], [R * 0.83, 1.3, 0.05], 0x234886);
        b.box([0, H * 0.61, side * R], [R * 0.7, 1.0, 0.06], 0x375681);
        b.box([R * 0.21, H * 0.61, side * R], [R * 0.2, 1.0, 0.07], 0xcc3444);
    }
    return b.finish(
        large ? 'Ariane 5 · museum replica' : 'Ariane 1 · museum replica'
    );
}

export function museumCanadair() {
    const b = exhibitBuilder(),
        yellow = 0xe7b536,
        red = 0xad322b;
    b.body(
        [
            [-9.91, 4.0, 0.08, 0.14],
            [-7.6, 3.65, 0.72, 0.72],
            [-4.5, 2.85, 1.18, 1.25],
            [0, 2.68, 1.42, 1.65],
            [5, 2.8, 1.37, 1.54],
            [7.2, 2.68, 1.22, 1.25],
            [8.8, 2.35, 0.86, 0.75],
            [9.91, 2.35, 0.05, 0.08]
        ],
        yellow
    );
    b.fin(
        [
            [-5.0, 3.95],
            [-6.3, 5.3],
            [-7.65, 8.92],
            [-9.27, 8.83],
            [-9.25, 4.3]
        ],
        0.3,
        yellow
    );
    b.fin(
        [
            [-7.65, 8.92],
            [-9.27, 8.83],
            [-9.25, 8.12],
            [-7.36, 8.17]
        ],
        0.33,
        red
    );
    for (const s of [-1, 1]) {
        b.wing(
            [
                [0.8, 4.28, 3.25, -1.45, 0.84],
                [10.5, 4.32, 2.88, -1.35, 0.52],
                [14.3, 4.54, 2.3, -1.0, 0.22]
            ],
            yellow,
            s
        );
        b.wing(
            [
                [0.47, 5.25, -5.95, -8.7, 0.43],
                [4.32, 5.46, -6.86, -8.62, 0.18]
            ],
            yellow,
            s
        );
        const x = s * 5.15;
        b.oval([x, 4.54, 2.8], [0.88, 0.97, 2.12], yellow);
        b.cylinder([x, 4.54, 4.4], 0.77, 0.77, 0.41, 0x47494a, [
            Math.PI / 2,
            0,
            0
        ]);
        for (let i = 0; i < 3; i++) {
            const ang = (i * 2 * Math.PI) / 3;
            b.oval(
                [x + Math.cos(ang), 4.54 + Math.sin(ang), 4.73],
                [0.15, 0.15, 0.13],
                0x42464a
            );
            b.box(
                [x + Math.cos(ang), 4.54 + Math.sin(ang), 4.71],
                [2.0, 0.24, 0.1],
                0x414347,
                [0, 0, ang]
            );
        }
        b.box([s * 11.3, 3.72, 0.8], [0.16, 1.12, 0.32], 0x9c9b8d);
        b.oval([s * 11.3, 3.17, 0.82], [0.43, 0.46, 1.65], yellow);
        b.oval([s * 0.83, 3.4, 7.36], [0.48, 0.5, 1.05], 0x334957);
        wheels(b, s * 1.36, -0.9, 2.65, 0.45);
    }
    wheels(b, 0, 6.6, 2.45, 0.32);
    return b.finish('Canadair CL-215 · Pélican 23');
}

export function boardingStair(/** @type {number} */ height) {
    const b = exhibitBuilder(),
        n = Math.ceil(height / 0.22),
        rise = height / n,
        run = 0.31,
        width = 1.6;
    for (let i = 0; i < n; i++)
        b.box(
            [0, (i + 1) * rise - 0.085, -(n - i) * run],
            [width, 0.17, run + 0.06],
            0xc7cace
        );
    b.box([0, height - 0.1, 0.2], [width, 0.2, 1], 0xcbcdd1);
    const length = Math.hypot(n * run, height),
        angle = Math.atan2(height, n * run);
    for (const s of [-1, 1]) {
        for (const offset of [0, 1.05])
            b.box(
                [(s * width) / 2, height / 2 + offset, (-n * run) / 2],
                [0.075, 0.09, length],
                0xe8e8e4,
                [-angle, 0, 0]
            );
        for (let j = 0; j <= n; j += 3)
            b.box(
                [(s * width) / 2, j * rise + 0.48, -(n - j) * run],
                [0.06, 1.02, 0.06],
                0xb8bec3
            );
        b.box(
            [s * 0.62, height * 0.47, -0.28],
            [0.09, height * 0.94, 0.09],
            0x828d97
        );
        for (const z of [-0.4, -n * run + 0.5])
            b.cylinder([s * 0.7, 0.24, z], 0.24, 0.24, 0.14, 0x29323a, [
                0,
                0,
                Math.PI / 2
            ]);
    }
    return b.finish('Passenger boarding stair');
}
