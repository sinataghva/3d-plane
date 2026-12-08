import * as THREE from 'three';
import { exhibitBuilder, skinMarkings, windscreen } from './exhibitGeometry.js';
import { wheels, turbofan } from './exhibitAirliners.js';

const dark = 0x303944,
    canopy = 0x455b67,
    frame = 0x9ca5a6;
/** A show marking with independent, readable faces on either side of a fin.
 * @param {THREE.Object3D} root @param {string} title @param {number[]} center
 * @param {number} width @param {number} height @param {number} [cant] @param {number} [halfThickness] */
function finMark(
    root,
    title,
    center,
    width,
    height,
    cant = 0,
    halfThickness = 0.07
) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#27323d';
    ctx.textAlign = 'center';
    ctx.font = 'bold 87px sans-serif';
    ctx.fillText(title, 128, 100);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
        map,
        alphaTest: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
    for (const s of [-1, 1]) {
        const face = new THREE.Mesh(
            new THREE.PlaneGeometry(width, height),
            mat
        );
        face.rotation.order = 'ZYX';
        face.rotation.y = (s * Math.PI) / 2;
        face.rotation.z = cant;
        const offset = s * (halfThickness + 0.012);
        face.position.set(
            center[0] + offset * Math.cos(cant),
            center[1] + offset * Math.sin(cant),
            center[2]
        );
        root.add(face);
    }
}
/** @param {'f35'|'f15'} type */
export function createShowFighter(type) {
    const stealth = type === 'f35',
        b = exhibitBuilder(),
        L = stealth ? 15.7 : 19.44,
        S = stealth ? 5.35 : 6.5,
        Y = stealth ? 1.67 : 1.9,
        skin = stealth ? 0x727d84 : 0x626e76,
        trim = stealth ? 0x899398 : 0x717e86;
    const sections = [
        [-0.5, 0.32, 0.32],
        [-0.44, 0.68, 0.46],
        [-0.31, 1.04, 0.63],
        [-0.1, 1.12, 0.76],
        [0.09, 1, 0.75],
        [0.19, 0.8, 0.67],
        [0.29, 0.63, 0.54],
        [0.38, 0.47, 0.38],
        [0.47, 0.2, 0.17],
        [0.5, 0.025, 0.025]
    ].map(([f, w, h]) => [
        f * L,
        Y + (f < -0.25 ? 0.07 : 0),
        w * (stealth ? 1.15 : 1.02),
        h
    ]);
    b.body(sections, skin);
    const py = Y + 0.46,
        pz = L * 0.2,
        cpLength = L * (stealth ? 0.105 : 0.135);
    b.oval([0, py, pz], [stealth ? 0.58 : 0.57, 0.64, cpLength], frame);
    b.oval(
        [0, py + 0.063, pz],
        [stealth ? 0.556 : 0.55, 0.637, cpLength * 0.96],
        canopy
    );
    b.oval([0, py + 0.11, pz + cpLength * 0.62], [0.46, 0.46, 0.075], frame);
    if (!stealth)
        b.oval(
            [0, py + 0.12, pz - cpLength * 0.12],
            [0.57, 0.62, 0.045],
            frame
        );
    const pos = [];
    for (const s of [-1, 1]) {
        const panel = stealth
            ? [
                  [0.62, Y + 0.1, 0.194 * L, -0.29 * L, 0.57],
                  [2.65, Y + 0.07, 0.096 * L, -0.246 * L, 0.32],
                  [S, Y + 0.05, -0.105 * L, -0.195 * L, 0.12]
              ]
            : [
                  [0.85, Y + 0.28, 0.166 * L, -0.244 * L, 0.53],
                  [S * 0.61, Y + 0.2, -0.005 * L, -0.18 * L, 0.29],
                  [S, Y + 0.12, -0.125 * L, -0.175 * L, 0.095]
              ];
        b.wing(panel, skin, s);
        b.wing(
            [
                [0.65, Y - 0.02, -0.25 * L, -0.466 * L, 0.28],
                [
                    S * (stealth ? 0.55 : 0.59),
                    Y - 0.15,
                    -0.38 * L,
                    -0.478 * L,
                    0.11
                ]
            ],
            trim,
            s
        );
        const inletX = stealth ? 0.96 : 1.12,
            sz = stealth ? 0.48 : 0.5;
        // A visible rim and a recessed, angled intake mouth beneath the shoulder.
        b.body(
            [
                [-0.39, Y, 0.57, 0.53],
                [-0.15, Y, 0.66, 0.57],
                [0.11, Y, 0.65, 0.56],
                [0.19, Y + 0.1, 0.49, 0.43]
            ].map(([z, y, w, h]) => [z * L, y, w, h]),
            skin,
            s * inletX
        );
        b.box(
            [s * inletX, Y + 0.09, L * 0.191],
            [sz * 1.5, sz * 1.13, 0.052],
            dark,
            [-0.17, 0, -s * 0.13]
        );
        const tailX = stealth ? 1.02 : 1.16,
            cant = -s * (stealth ? 0.4 : 0.055);
        const finBase = Y + 0.15,
            ht =
                ((stealth ? 4.38 : 5.6) - 0.07 * Math.abs(Math.sin(cant))) /
                Math.cos(cant);
        b.fin(
            [
                [-0.204 * L, finBase],
                [-0.353 * L, ht],
                [-0.452 * L, ht - 0.09],
                [-0.413 * L, finBase]
            ],
            0.14,
            skin,
            s * tailX,
            cant
        );
        const sy = ht - 0.76;
        pos.push([
            s * tailX - sy * Math.sin(cant),
            sy * Math.cos(cant),
            -0.375 * L,
            cant
        ]);
        wheels(b, s * (stealth ? 1.31 : 1.49), -0.087 * L, Y, 0.34);
    }
    for (const x of stealth ? [0] : [-0.67, 0.67]) {
        const r = stealth ? 0.62 : 0.54;
        b.body(
            [
                [-0.5 * L, Y, 0.81 * r, 0.81 * r],
                [-0.472 * L, Y, r, r],
                [-0.402 * L, Y, r * 1.06, r * 1.03]
            ],
            0x586165,
            x
        );
        b.cylinder([x, Y, -L * 0.502], r * 0.76, r * 0.76, 0.06, 0x24292d, [
            Math.PI / 2,
            0,
            0
        ]);
    }
    wheels(b, 0, L * 0.274, Y, 0.265);
    const mesh = b.finish(
        stealth
            ? 'Lockheed Martin F-35A Lightning II'
            : 'Boeing F-15E Strike Eagle'
    );
    for (const [x, y, z, c] of pos)
        finMark(mesh, 'LN', [x, y, z], 1.22, 0.68, c);
    return mesh;
}

export function createShowC17() {
    const b = exhibitBuilder(),
        skin = 0x909a9e,
        underside = 0x778389;
    const stations = [
        [-26.5, 8.35, 0.04, 0.05],
        [-23, 8.0, 0.73, 0.6],
        [-19.5, 7.88, 1.67, 0.93],
        [-16, 7.33, 2.52, 1.05],
        [-11.3, 6.53, 3.05, 1.28],
        [-8, 4.87, 3.32, 3.1],
        [0, 4.81, 3.37, 3.14],
        [11.3, 4.85, 3.3, 3.12],
        [16.4, 4.82, 3.02, 2.87],
        [20.7, 4.48, 2.62, 2.52],
        [23.8, 4.05, 2.05, 1.94],
        [25.7, 3.74, 1.17, 1.03],
        [26.5, 3.7, 0.08, 0.08]
    ];
    b.body(stations, skin);
    // Keep an open rear bay under the upswept tail, with a lowered ribbed ramp.
    b.box([0, 1.86, -11.55], [5.3, 0.24, 7.35], underside);
    b.box([0, 3.56, -8.4], [5.5, 3.3, 0.3], 0x384343);
    for (const s of [-1, 1]) {
        b.fin(
            [
                [-17.1, 4.05],
                [-11.1, 2.0],
                [-8.1, 1.78],
                [-8.1, 6.9],
                [-15.5, 6.6]
            ],
            0.23,
            skin,
            s * 2.7
        );
        b.oval([s * 3.0, 2.7, -3.0], [1.3, 1.47, 6.55], skin);
        b.wing(
            [
                [2.2, 6.9, 6.9, -4.6, 1.82],
                [10.5, 6.66, 4.2, -4.89, 1.22],
                [19.9, 6.22, -0.18, -5.7, 0.64],
                [25.87, 6.08, -3.6, -6.35, 0.23]
            ],
            skin,
            s
        );
        b.fin(
            [
                [-3.65, 6.12],
                [-4.5, 8.6],
                [-5.34, 8.8],
                [-6.3, 6.08]
            ],
            0.18,
            underside,
            s * 25.42,
            -s * 0.042
        );
        b.wing(
            [
                [0.18, 15.78, -17.1, -23.25, 0.78],
                [9.78, 15.73, -21.95, -24.12, 0.22]
            ],
            skin,
            s
        );
        for (const [x, z] of [
            [8.9, 5.6],
            [18.1, 2.05]
        ]) {
            b.box([s * x, 5.12, z - 1.6], [0.51, 2.6, 3.12], underside);
            turbofan(b, s * x, 3.88, z, 1.24, 4.75, skin);
        }
        wheels(b, s * 3.32, -3.05, 2.85, 0.61, 3);
    }
    b.fin(
        [
            [-11.3, 7.2],
            [-19.2, 16.79],
            [-22.75, 16.45],
            [-22.05, 7.75]
        ],
        0.53,
        skin
    );
    b.box([0, 1.03, -18.68], [5.35, 0.21, 7.55], 0x677070, [-0.238, 0, 0]);
    for (let i = 0; i < 10; i++)
        b.box(
            [0, 0.31 + i * 0.163, -21.99 + i * 0.68],
            [4.92, 0.05, 0.115],
            0x949c9a,
            [-0.238, 0, 0]
        );
    wheels(b, 0, 16.5, 3.38, 0.51);
    windscreen(b, stations, 23.5, 21.9, 3.8);
    const m = b.finish('C-17 Globemaster III · open cargo ramp');
    finMark(m, 'USAF', [0, 14, -19.8], 2.42, 0.9, 0, 0.265);
    skinMarkings(m, stations, [0, 26.3, 0.02, 1.35], (ctx, s) => {
        const x = (/** @type {number} */ u) => (s > 0 ? 1 - u : u) * 1024;
        ctx.fillStyle = '#35404a';
        ctx.font = 'bold 23px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('U.S. AIR FORCE', x(0.52), 154);
    });
    return m;
}
