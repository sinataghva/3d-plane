import { landmarkBase } from './landmarkAssets.js';
import { versaillesGardens } from './versaillesGardens.js';
import { invalidesModel } from './invalides.js';
import { createParisGate } from './parisGates.js';
import * as THREE from 'three';
import {
    architecture,
    architectureContains,
    createArchitecture
} from './parisArchitecture.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The public frontage spans OSM ways 81191118 and 81190183. Its white roof
// and central lantern are located from the IGN ortho in east/south map metres.
const frontageNE = [8193.4, -8816.3],
    frontageSW = [8082.6, -8626.1];
const entranceYaw = Math.atan2(
    frontageNE[1] - frontageSW[1],
    frontageSW[0] - frontageNE[0]
);
const hallX = 8136.3 + Math.sin(entranceYaw) * 16;
const hallZ = -8709.2 + Math.cos(entranceYaw) * 16;
const wingStart = -121,
    wingEnd = 107,
    wingFront = -12,
    wingBack = 13;
const lanternHalfWidth = 9,
    lanternRise = 4;
function lanternRoof(/** @type {number} */ x) {
    return (
        17 +
        lanternRise * Math.sqrt(Math.max(0, 1 - (x / lanternHalfWidth) ** 2))
    );
}

// Original, simplified flight silhouettes. The source IDs identify the OSM
// building that each model replaces. The palace wings retain the open courtyards.
/** @type {Array<{id:string,name:string,lat:number,lon:number,width:number,depth:number,height:number,yaw:number,source:string,annexes?:string[]}>} */
export const PARIS_LANDMARKS = [
    {
        id: 'eiffel',
        name: 'Tour Eiffel',
        lat: 48.85826,
        lon: 2.2945,
        width: 125,
        depth: 125,
        height: 330,
        yaw: 0.65,
        source: 'w5013364-0'
    },
    {
        id: 'triomphe',
        name: 'Arc de Triomphe',
        lat: 48.87378,
        lon: 2.29503,
        width: 45,
        depth: 22,
        height: 50,
        yaw: 1.09,
        source: 'w226413508-0'
    },
    {
        id: 'sacre',
        name: 'Sacré-Cœur',
        lat: 48.8867,
        lon: 2.3431,
        width: 54,
        depth: 85,
        height: 83,
        yaw: 0.1,
        source: 'w23762981-0'
    },
    {
        id: 'invalides',
        name: 'Les Invalides',
        lat: 48.85604647,
        lon: 2.31264431,
        width: 282,
        depth: 280,
        height: 107,
        yaw: -0.074,
        source: 'r1463538-0',
        annexes: ['w112452790-0', 'w64955027-0']
    },
    {
        id: 'notre',
        name: 'Notre-Dame de Paris',
        lat: 48.85297,
        lon: 2.3499,
        width: 48,
        depth: 128,
        height: 96,
        yaw: 1.04 - Math.PI,
        source: 'w201611261-0'
    },
    {
        id: 'defense',
        name: 'La Défense · Grande Arche',
        lat: 48.892565,
        lon: 2.235875,
        width: 108,
        depth: 112,
        height: 110,
        yaw: 1.122,
        source: 'w19441489-0',
        // The streamed upper offices otherwise extrude all the way to the plaza.
        annexes: ['w225694316-0', 'w621620714-0']
    },
    {
        id: 'carrousel',
        name: 'Arc de Triomphe du Carrousel',
        lat: 48.8617275,
        lon: 2.3329091,
        width: 25.2,
        depth: 9.5,
        height: 18,
        yaw: 1.12,
        source: 'w227483542-0'
    },
    {
        id: 'pyramid',
        name: 'Pyramide du Louvre',
        // Centre and bearing of the glass footprint between the fountain basins.
        lat: 48.8610126,
        lon: 2.3358526,
        width: 36.68,
        depth: 36.68,
        height: 21.65,
        yaw: -0.355,
        source: 'w375076234-0',
        annexes: [
            'w53815259-0',
            'w53815260-0',
            'w53815261-0',
            // Both pieces of the Carrousel shopping centre are underground.
            'r13452556-0',
            'r13452556-1'
        ]
    },
    {
        id: 'showground',
        name: 'Musée de l’Air · Le Bourget',
        lat: 48.87 - hallZ / 111320,
        lon: 2.325 + hallX / (111320 * Math.cos((48.87 * Math.PI) / 180)),
        width: 2 * Math.max(-wingStart, wingEnd),
        depth: 34,
        height: 21,
        yaw: entranceYaw,
        // Keep both mapped building shells for the darker apron wings and adjoining halls.
        source: ''
    },
    ...architecture
];
const architecturalSites = new Set(architecture.map((site) => site.id));
/** @param {import('./geography.js').GeoData} data @param {typeof PARIS_LANDMARKS[number]} l */
function projectLandmark(data, l) {
    return {
        ...l,
        x:
            (l.lon - data.origin[1]) *
            111320 *
            Math.cos((data.origin[0] * Math.PI) / 180),
        z: (data.origin[0] - l.lat) * 111320
    };
}
/** @param {import('./geography.js').GeoData} data */
export function parisLandmarks(data) {
    if (data.airfield?.includes('LFPB'))
        return PARIS_LANDMARKS.map((l) => projectLandmark(data, l));

    // The local Saint-Cyr extract also includes Versailles. Project the same
    // château and gate axes against its own origin, without loading Paris data.
    if (data.airfield && !data.airfield.includes('LFPZ')) return [];
    const palace = architecture.find((l) => l.id === 'versailles');
    if (
        !palace ||
        !data.features.some((f) => f.palace && f.id === palace.source)
    )
        return [];
    return [projectLandmark(data, palace)];
}

const stone = 0xdccbb1,
    ivory = 0xeee6ce,
    slate = 0x586371,
    iron = 0x765944,
    glass = 0x83a6ab;
// Centres of the three smaller glass roofs in the main pyramid's local frame.
const pyramidions = [
    [0.2, 45.6],
    [46.2, 0.4],
    [0.6, -45.5]
];
// Centre, bay width, opening radius and spring height. The centre vault has
// arcade clearance for the playable Rafale’s 10.9 m span.
const carrouselBays = [
    [-9.55, 6.1, 1.4, 4],
    [0, 13, 5.85, 4.25],
    [9.55, 6.1, 1.4, 4]
];
// Wing centre (x, z) and span (width, depth), in metres on the axes of
// the Hôtel des Invalides. Fitted to the 15 courts of OSM relation 1463538.
const invalidesWings = [
    [0.5, -107.5, 194, 13],
    [1, -115, 21, 7],
    [-89.5, -50, 13, 110],
    [90.5, -50, 13, 110],
    [-37.5, -50, 13, 110],
    [39.5, -50, 13, 110],
    [-64, -49, 42, 13],
    [65, -49, 41, 13],
    [0, 9.5, 202, 13],
    [-115, 15.5, 44, 9],
    [114, 15.5, 42, 9],
    [-132, 75.5, 12, 118],
    [130.5, 75.5, 9, 118],
    [-92.5, 74, 11, 113],
    [89, 74, 9, 113],
    [-38.5, 43, 13, 58],
    [39.5, 43, 13, 58],
    [-44, 103, 10, 65],
    [47.5, 97, 13, 77],
    [-88.5, 76, 99, 12],
    [88, 59, 94, 10],
    [88, 95.5, 94, 9],
    [-88.5, 131.5, 99, 11],
    [88, 132, 94, 10],
    [0.5, 49, 25, 77]
];
/** @param {ReturnType<typeof parisLandmarks>[number]} landmark @param {import('./geography.js').Geography} world */
function geometry(landmark, world) {
    const { id } = landmark;
    /** @type {THREE.BufferGeometry[]} */
    const parts = [];
    /** @param {THREE.BufferGeometry} g @param {number} color @param {number} x @param {number} y @param {number} z */
    function add(g, color, x, y, z) {
        const p = g.index ? g.toNonIndexed() : g;
        if (p !== g) g.dispose();
        p.deleteAttribute('uv');
        p.translate(x, y, z);
        const c = new THREE.Color(color),
            t = new Float32Array(p.attributes.position.count * 3);
        for (let i = 0; i < t.length; i += 3) c.toArray(t, i);
        p.setAttribute('color', new THREE.BufferAttribute(t, 3));
        parts.push(p);
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d @param {number} c */
    function box(x, y, z, w, h, d, c) {
        add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z);
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} bottom @param {number} top @param {number} h @param {number} c @param {number} [sides] */
    function tower(x, y, z, bottom, top, h, c, sides = 12) {
        add(
            new THREE.CylinderGeometry(top, bottom, h, sides),
            c,
            x,
            y + h / 2,
            z
        );
    }
    /** @param {number[]} a @param {number[]} b @param {number} r @param {number} c */
    function bar(a, b, r, c) {
        const start = new THREE.Vector3(...a),
            end = new THREE.Vector3(...b),
            v = end.clone().sub(start);
        const g = new THREE.CylinderGeometry(r, r, v.length(), 5);
        g.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                v.normalize()
            )
        );
        start.lerp(end, 0.5);
        add(g, c, start.x, start.y, start.z);
    }
    /** Revolved roofs, lanterns and cornices. The profile runs from base to tip.
     * @param {number} x @param {number} y @param {number} z @param {number[][]} profile @param {number} c */
    function turned(x, y, z, profile, c) {
        add(
            new THREE.LatheGeometry(
                profile.map(([r, h]) => new THREE.Vector2(r, h)),
                32
            ),
            c,
            x,
            y,
            z
        );
    }
    /** Round-headed aperture cut out of a solid facade bay.
     * @param {number} x @param {number} y @param {number} z @param {number} width @param {number} height @param {number} depth @param {number} radius @param {number} spring @param {number} c */
    function arcade(x, y, z, width, height, depth, radius, spring, c) {
        const shape = new THREE.Shape();
        shape.moveTo(-width / 2, 0);
        shape.lineTo(-radius, 0);
        shape.lineTo(-radius, spring);
        shape.absarc(0, spring, radius, Math.PI, 0, true);
        shape.lineTo(radius, 0);
        shape.lineTo(width / 2, 0);
        shape.lineTo(width / 2, height);
        shape.lineTo(-width / 2, height);
        shape.closePath();
        add(
            new THREE.ExtrudeGeometry(shape, {
                depth,
                bevelEnabled: false,
                curveSegments: 16
            }),
            c,
            x,
            y,
            z - depth / 2
        );
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} r @param {number} drum @param {number} rise */
    function basilicaDome(x, y, z, r, drum, rise) {
        tower(x, y, z, r * 0.97, r * 0.97, drum, stone, 32);
        for (let i = 0; i < 16; i++) {
            const t = (i * Math.PI) / 8,
                dx = Math.sin(t),
                dz = Math.cos(t);
            const window = new THREE.BoxGeometry(r * 0.23, drum * 0.62, 0.3);
            window.rotateY(t);
            add(
                window,
                0x768084,
                x + dx * r * 0.972,
                y + drum * 0.47,
                z + dz * r * 0.972
            );
            tower(
                x + Math.sin(t + 0.17) * r * 0.98,
                y,
                z + Math.cos(t + 0.17) * r * 0.98,
                r * 0.05,
                r * 0.045,
                drum,
                ivory
            );
        }
        const profile = [
            [r * 0.97, 0],
            [r * 1.04, rise * 0.05],
            [r, rise * 0.1],
            [r * 0.94, rise * 0.35],
            [r * 0.78, rise * 0.62],
            [r * 0.56, rise * 0.81],
            [r * 0.22, rise * 0.97],
            [r * 0.12, rise]
        ];
        turned(x, y + drum, z, profile, 0xf2eee3);
        for (let i = 0; i < 8; i++) {
            const t = (i * Math.PI) / 4;
            for (let j = 2; j < profile.length; j++) {
                const v = (/** @type {number[]} */ p) => [
                    x + Math.cos(t) * p[0],
                    y + drum + p[1],
                    z + Math.sin(t) * p[0]
                ];
                bar(v(profile[j - 1]), v(profile[j]), r * 0.023, 0xd7d0bc);
            }
        }
        for (const [dy, rad] of [
            [0, 1.02],
            [drum * 0.12, 1],
            [drum * 0.84, 1.035],
            [drum, 1.075]
        ])
            tower(x, y + dy, z, r * rad, r * rad, 0.035 * r, ivory, 32);
        for (let band = 1; band < 12; band++) {
            const h = (rise * band) / 13,
                j = profile.findIndex((p) => p[1] >= h);
            const [r0, h0] = profile[j - 1],
                [r1, h1] = profile[j];
            const radius = r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
            tower(
                x,
                y + drum + h,
                z,
                radius + 0.035,
                radius,
                0.14,
                0xd1cbbd,
                32
            );
        }
        const base = y + drum + rise;
        tower(x, base, z, 0.18 * r, 0.15 * r, 0.08 * r, ivory, 16);
        tower(
            x,
            base + 0.08 * r,
            z,
            0.143 * r,
            0.143 * r,
            0.26 * r,
            0x9b9b93,
            16
        );
        for (let n = 0; n < 8; n++) {
            const t = (n * Math.PI) / 4;
            tower(
                x + r * 0.144 * Math.cos(t),
                base + 0.08 * r,
                z + r * 0.144 * Math.sin(t),
                0.024 * r,
                0.021 * r,
                0.26 * r,
                ivory
            );
        }
        turned(
            x,
            base + 0.34 * r,
            z,
            [
                [r * 0.18, 0],
                [r * 0.14, r * 0.12],
                [r * 0.07, r * 0.23],
                [r * 0.018, r * 0.29]
            ],
            ivory
        );
        bar(
            [x, base + 0.6 * r, z],
            [x, base + 0.8 * r, z],
            r * 0.016,
            0x877d66
        );
        bar(
            [x - r * 0.07, base + 0.73 * r, z],
            [x + r * 0.07, base + 0.73 * r, z],
            r * 0.015,
            0x877d66
        );
    }
    if (id === 'eiffel') {
        // Four independent box-girder legs curve inward; their cross sections narrow at each deck.
        const stations = [
            [0, 54, 7],
            [15, 46.6, 6.6],
            [30, 40, 6.2],
            [43, 34.4, 5.8],
            [57, 29, 5.3],
            [76, 23, 4.6],
            [97, 18.3, 4],
            [116, 15, 3.5],
            [141, 11.8, 2.9],
            [171, 9.3, 2.25],
            [205, 7, 1.8],
            [240, 5.2, 1.45],
            [276, 3.8, 1.1]
        ];
        for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
                for (let j = 1; j < stations.length; j++) {
                    const lower = stations[j - 1],
                        upper = stations[j];
                    const node = (
                        /** @type {number[]} */ v,
                        /** @type {number} */ u,
                        /** @type {number} */ w
                    ) => [sx * v[1] + u * v[2], v[0], sz * v[1] + w * v[2]];
                    const corners = [
                        [-1, -1],
                        [1, -1],
                        [1, 1],
                        [-1, 1]
                    ];
                    for (let i = 0; i < 4; i++) {
                        const [u, w] = corners[i],
                            [v, k] = corners[(i + 1) % 4];
                        bar(
                            node(lower, u, w),
                            node(upper, u, w),
                            0.3 + lower[2] * 0.16,
                            iron
                        );
                        bar(
                            node(lower, u, w),
                            node(upper, v, k),
                            0.2 + lower[2] * 0.085,
                            iron
                        );
                        bar(
                            node(lower, v, k),
                            node(upper, u, w),
                            0.2 + lower[2] * 0.085,
                            iron
                        );
                        bar(
                            node(upper, u, w),
                            node(upper, v, k),
                            0.23 + upper[2] * 0.09,
                            iron
                        );
                    }
                    if (j >= 8) {
                        bar(
                            node(lower, 0, 0),
                            [-sx * upper[1], upper[0], sz * upper[1]],
                            0.68,
                            iron
                        );
                        bar(
                            node(lower, 0, 0),
                            [sx * upper[1], upper[0], -sz * upper[1]],
                            0.68,
                            iron
                        );
                    }
                }
            }
        for (const side of [-1, 1]) {
            for (let i = 0; i < 20; i++) {
                const arch = (/** @type {number} */ k) => {
                    const t = (k - 10) / 10;
                    return [t * 51, 45 - 33 * t * t, side * (36 + 14 * t * t)];
                };
                const a = arch(i),
                    b = arch(i + 1);
                for (const swap of [false, true]) {
                    const v = (/** @type {number[]} */ p) =>
                        swap ? [p[2], p[1], p[0]] : p;
                    bar(v(a), v(b), 1.25, iron);
                    const inner = (/** @type {number[]} */ p) =>
                        v([p[0], p[1] + 3.6, p[2]]);
                    bar(inner(a), inner(b), 0.48, iron);
                    bar(v(a), inner(b), 0.29, iron);
                    bar(inner(a), v(b), 0.29, iron);
                    if (Math.abs(a[0]) < 34) {
                        bar(inner(a), v([a[0], 56, side * 33]), 0.48, iron);
                        bar(inner(a), v([b[0], 56, side * 33]), 0.32, iron);
                    }
                }
            }
        }
        for (const [h, w] of [
            [56, 70],
            [115, 41],
            [274, 18]
        ]) {
            box(0, h, 0, w, 2.8, w, 0x725542);
            for (const sign of [-1, 1]) {
                box(0, h + 3.1, sign * (w / 2 - 0.6), w, 1, 1.2, iron);
                box(sign * (w / 2 - 0.6), h + 3.1, 0, 1.2, 1, w, iron);
            }
        }
        for (const [h, w] of [
            [59, 52],
            [118, 32]
        ])
            for (const s of [-1, 1]) {
                for (const swapped of [false, true]) {
                    const facade = (
                        u = 0,
                        y = 0,
                        d = 0,
                        width = 1,
                        height = 1,
                        depth = 1,
                        color = iron
                    ) =>
                        box(
                            swapped ? s * d : u,
                            y,
                            swapped ? u : s * d,
                            swapped ? depth : width,
                            height,
                            swapped ? width : depth,
                            color
                        );
                    facade(0, h, w / 2, w, 4, 4, 0x40525b);
                    facade(0, h + 4, w / 2, w + 2, 0.65, 6, 0xb69578);
                    for (let i = -5; i <= 5; i++)
                        facade(
                            (i * w) / 11,
                            h,
                            w / 2 + 2,
                            0.43,
                            4,
                            0.46,
                            0xc0a084
                        );
                    for (let i = -6; i < 6; i++) {
                        const u = (i * w) / 12;
                        facade(u, h - 4, w / 2 + 2, 0.32, 1.4, 0.32);
                        facade(u, h - 2.7, w / 2 + 2, w / 12, 0.23, 0.26);
                    }
                }
            }
        box(0, 59, 0, 42, 4, 36, 0x9a806c);
        tower(0, 277, 0, 6.2, 4.2, 7, iron);
        tower(0, 284, 0, 4.2, 2, 21, 0x8e7967);
        tower(0, 305, 0, 1.4, 0.32, 25, slate);
    } else if (id === 'triomphe') {
        // Two crossing vaults meet between the four piers.
        for (const z of [-8, 8]) arcade(0, 0, z, 45, 43, 6, 8.1, 21.4, stone);
        for (const x of [-15.3, 15.3]) {
            const start = parts.length;
            arcade(0, 0, 0, 22, 40, 14.4, 4.1, 13.8, stone);
            for (const g of parts.slice(start))
                g.rotateY(Math.PI / 2).translate(x, 0, 0);
        }
        for (const [h, w, d, t, c] of [
            [38.6, 46, 23, 1.4, ivory],
            [40, 45, 22, 3.5, 0xb7a58d],
            [43.5, 46.4, 23.5, 1.4, ivory],
            [44.9, 45, 22, 4.3, stone],
            [49.2, 46, 23, 0.8, ivory]
        ])
            box(0, h, 0, w, t, d, c);
        for (const side of [-1, 1]) {
            for (let i = 0; i < 19; i++) {
                const at = (
                    /** @type {number} */ angle,
                    /** @type {number} */ r
                ) =>
                    new THREE.Vector2(
                        r * Math.cos(angle),
                        21.4 + r * Math.sin(angle)
                    );
                const a = (i * Math.PI) / 19 + 0.008,
                    b = ((i + 1) * Math.PI) / 19 - 0.008;
                const shape = new THREE.Shape([
                    at(a, 8.15),
                    at(a, 9.25),
                    at(b, 9.25),
                    at(b, 8.15)
                ]);
                add(
                    new THREE.ExtrudeGeometry(shape, {
                        depth: 0.22,
                        bevelEnabled: false
                    }),
                    ivory,
                    0,
                    0,
                    side * 11.12 - 0.11
                );
            }
            for (let i = -20; i <= 20; i += 2.6)
                box(i, 45.5, side * 11.06, 1.8, 2.8, 0.22, 0xc0ad95);
            for (const x of [-15.2, 15.2]) {
                box(x, 3, side * 11.4, 9, 1.4, 1.4, ivory);
                // Shallow stone drapery and figures on the four plinths.
                for (const [dx, base, scale] of [
                    [-2.6, 4.5, 0.58],
                    [2.5, 4.5, 0.61],
                    [-0.65, 5, 1.05],
                    [1.2, 12.2, 0.82]
                ]) {
                    const z = side * 11.52,
                        cx = x + dx;
                    const outline = [
                        [-2, 0],
                        [1.3, 0],
                        [0.65, 2.1],
                        [1.15, 3.8],
                        [0.63, 5.3],
                        [-0.32, 5.6],
                        [-0.9, 4.6],
                        [-1.2, 2.1]
                    ];
                    const garment = new THREE.Shape(
                        outline.map(
                            ([u, v]) =>
                                new THREE.Vector2(
                                    cx + u * scale,
                                    base + v * scale
                                )
                        )
                    );
                    add(
                        new THREE.ExtrudeGeometry(garment, {
                            depth: 0.8,
                            bevelEnabled: true,
                            bevelThickness: 0.14,
                            bevelSize: 0.14,
                            bevelSegments: 1
                        }),
                        0xd5c4aa,
                        0,
                        0,
                        z - 0.4
                    );
                    const head = new THREE.SphereGeometry(0.65 * scale, 8, 6);
                    add(head, ivory, cx + 0.12 * scale, base + 6.05 * scale, z);
                    bar(
                        [cx, base + 4.9 * scale, z],
                        [cx + 1.9 * scale, base + 6.2 * scale, z + side * 0.35],
                        0.34 * scale,
                        ivory
                    );
                    bar(
                        [cx - 0.4, base + 4.8 * scale, z],
                        [cx - 1.6 * scale, base + 3.4 * scale, z + side * 0.5],
                        0.34 * scale,
                        ivory
                    );
                }
                box(x, 26, side * 11.15, 9, 4.3, 0.5, 0xc4b096);
            }
        }
    } else if (id === 'notre') {
        box(0, 0, 1, 24, 32, 109, stone);
        tower(0, 0, -49, 12, 12, 31, stone, 24);
        tower(0, 31, -49, 12.4, 1, 14, slate, 24);
        box(0, 0, 51, 43, 43, 12, stone);
        // West portals, rose tracery and the gallery linking the bell towers.
        for (const x of [-14, 0, 14]) {
            const h = x === 0 ? 12 : 10;
            box(x, 0, 57.12, 8.6, h, 0.4, 0x514b44);
            for (const s of [-1, 1]) {
                bar([x + s * 4.4, h, 57.35], [x, h + 5, 57.35], 0.68, ivory);
                box(x + s * 5.7, 0, 57.1, 1.7, 43, 1.6, ivory);
            }
            box(x, 0, 57.45, 0.42, h, 0.45, stone);
        }
        add(new THREE.CircleGeometry(6.6, 32), 0x344151, 0, 28, 57.28);
        add(new THREE.RingGeometry(6.5, 7.35, 32), ivory, 0, 28, 57.35);
        for (let i = 0; i < 16; i++) {
            const t = (i * Math.PI) / 8;
            bar(
                [0, 28, 57.5],
                [6.58 * Math.cos(t), 28 + 6.58 * Math.sin(t), 57.5],
                0.17,
                ivory
            );
        }
        for (const y of [17, 36, 42]) box(0, y, 57, 44, 1.15, 2.1, ivory);
        for (let i = -10; i <= 10; i++)
            box(2 * i, 37.2, 57.2, 1.37, 4.7, 0.58, slate);
        for (const s of [-1, 1]) {
            for (let j = 0; j < 7; j++) {
                const z = -45 + 12 * j;
                if (Math.abs(z + 4) < 10) continue;
                for (const v of [-2, 2])
                    box(s * 12, 18, z + v, 0.38, 10, 2.78, glass);
                tower(21.75 * s, 17, z - 4, 0.99, 0.08, 6, ivory, 6);
            }
            for (const u of [-4, 0, 4]) {
                box(s * 21.56, 48, 48 + u, 0.55, 16, 2.28, slate);
                box(s * 15 + u, 48, 56.2, 2.35, 16, 0.5, slate);
            }
            for (const x of [9, 21])
                for (const z of [40, 56])
                    tower(s * x, 42, z, 1.1, 0.72, 27, ivory, 6);
            box(s * 15, 69, 48, 10, 0.5, 13, slate);
        }
        box(0, 0, -4, 47, 29, 18, stone);
        const g = new THREE.CylinderGeometry(13, 13, 94, 3);
        g.rotateZ(Math.PI / 2);
        g.rotateY(Math.PI / 2);
        add(g, slate, 0, 34, -8);
        for (const x of [-15, 15]) {
            box(x, 0, 48, 13, 67, 16, stone);
            box(x, 67, 48, 14, 2, 17, ivory);

            for (let z = -49; z < 33; z += 11) {
                box(x * 1.45, 0, z, 2.4, 17, 2.8, stone);
                bar([x * 1.45, 16, z], [x * 0.75, 29, z], 1.3, ivory);
            }
        }
        tower(0, 38, -3, 4.7, 0.3, 58, slate, 8);
        for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            tower(
                4.5 * Math.cos(a),
                41,
                -3 + 4.5 * Math.sin(a),
                0.76,
                0.12,
                18,
                slate,
                6
            );
        }
        for (const h of [46, 53, 60])
            tower(
                0,
                h,
                -3,
                5 - (h - 46) * 0.08,
                4.6 - (h - 46) * 0.08,
                1.1,
                0x839090,
                8
            );
    } else if (id === 'sacre') {
        const cream = 0xf1eddf,
            recess = 0x5c6262;
        // Dark inset silhouettes behind pale archivolts keep openings legible in flat daylight.
        const lancet = (
            /** @type {number} */ x,
            /** @type {number} */ y,
            /** @type {number} */ z,
            /** @type {number} */ r,
            /** @type {number} */ spring
        ) => {
            const arch = new THREE.Shape();
            arch.moveTo(-r, 0);
            arch.lineTo(r, 0);
            arch.lineTo(r, spring);
            arch.absarc(0, spring, r, 0, Math.PI, false);
            arch.closePath();
            add(new THREE.ShapeGeometry(arch, 16), recess, x, y, z);
        };
        box(0, 0, -1, 29, 25, 55, cream);
        box(0, 0, 0, 51, 23, 22, ivory);
        basilicaDome(0, 23, -4, 16.9, 17.4, 28);
        for (const x of [-17, 17]) {
            basilicaDome(x, 22, -16, 7.8, 9, 14);
            tower(x, 0, 16, 8.5, 8.2, 25, cream, 24);
            basilicaDome(x, 25, 16, 8.4, 9.5, 15);
            lancet(x, 9, 24.4, 3.8, 4.2);
        }
        for (let i = 0; i < 6; i++)
            box(
                0,
                i * 0.53,
                39.4 - i * 0.67,
                43 - i * 0.52,
                0.55,
                6.8 - i * 0.45,
                stone
            );
        for (const x of [-9, 0, 9]) {
            arcade(x, 3.2, 32, 9, 8.6, 6, 3.5, 3.9, cream);
            lancet(x, 3.3, 30.05, 3.45, 3.9);
            tower(x - 4.1, 3.2, 35, 0.65, 0.55, 5.1, ivory);
            tower(x + 4.1, 3.2, 35, 0.65, 0.55, 5.1, ivory);
        }
        box(0, 11.8, 32, 28, 1, 7.2, stone);
        box(0, 12.7, 27, 25, 16.3, 6, cream);
        for (const x of [-8, 0, 8]) {
            lancet(x, 14, 30.09, 2.4, 7.8);
            for (const sign of [-1, 1])
                tower(x + sign * 2.7, 13.3, 30.4, 0.51, 0.39, 9.8, ivory);
        }
        const gable = new THREE.Shape([
            new THREE.Vector2(-13.3, 0),
            new THREE.Vector2(13.3, 0),
            new THREE.Vector2(0, 11)
        ]);
        add(
            new THREE.ExtrudeGeometry(gable, { depth: 7, bevelEnabled: false }),
            ivory,
            0,
            28,
            23.4
        );
        bar([-13.3, 28, 30.6], [0, 39.2, 30.6], 0.43, cream);
        bar([0, 39.2, 30.6], [13.3, 28, 30.6], 0.43, cream);
        lancet(0, 26.5, 30.54, 2, 6.5);
        for (const x of [-13.4, 13.4]) {
            tower(x, 12.2, 28.8, 1.35, 1.07, 13.3, cream, 12);
            tower(x, 25.5, 28.8, 1.48, 0.2, 3.5, stone, 12);
        }
        box(-8, 0, -34, 11, 53, 12, ivory);
        for (const x of [-8.9, -6.1]) box(x, 44, -27.9, 1.9, 6, 0.22, slate);
        tower(-8, 53, -34, 7.3, 7.3, 2.5, stone, 8);
        basilicaDome(-8, 55.5, -34, 6.1, 6.5, 11);
        for (let i = 0; i < 8; i++)
            box(-8, 37 + i * 1.93, -34, 11.38, 0.29, 12.38, cream);
        for (const s of [-1, 1]) {
            for (const u of [-2.4, 0, 2.4])
                box(-8 + s * 5.55, 43, -34 + u, 0.24, 7, 1.35, slate);
            for (let j = 0; j < 8; j++)
                box(
                    s * 10,
                    -1.7,
                    37 + j * 0.75,
                    20,
                    2.4 - j * 0.24,
                    0.78,
                    cream
                );
        }
        bar([0, 38.8, 30.6], [0, 42.4, 30.6], 0.22, 0x897957);
        bar([-1.1, 41.2, 30.6], [1.1, 41.2, 30.6], 0.22, 0x897957);
    } else if (id === 'invalides') {
        const roof = 0x536479,
            gold = 0xc39336,
            gilt = 0xf0cd69,
            domeZ = 112;
        // The long north facade, transverse wings and central court frame the church to the south.
        const wing = (
            /** @type {number} */ x,
            /** @type {number} */ z,
            /** @type {number} */ w,
            /** @type {number} */ d
        ) => {
            box(x, -5, z, w, 20, d, stone);
            const alongX = w > d,
                long = Math.max(w, d),
                short = Math.min(w, d);
            const shape = new THREE.Shape([
                new THREE.Vector2(-short / 2, 0),
                new THREE.Vector2(short / 2, 0),
                new THREE.Vector2(short * 0.32, 4),
                new THREE.Vector2(short * 0.19, 5.2),
                new THREE.Vector2(-short * 0.19, 5.2),
                new THREE.Vector2(-short * 0.32, 4)
            ]);
            const g = new THREE.ExtrudeGeometry(shape, {
                depth: long,
                bevelEnabled: false
            });
            g.translate(0, 0, -long / 2);
            if (alongX) g.rotateY(Math.PI / 2);
            add(g, roof, x, 15, z);
            for (let v = -long / 2 + 3; v < long / 2 - 2; v += 5.5)
                for (const side of [-1, 1]) {
                    const wx = alongX ? x + v : x + side * (short / 2 + 0.1),
                        wz = alongX ? z + side * (short / 2 + 0.1) : z + v;
                    if (alongX && long > 70) {
                        box(wx, 15, wz - side * 1.2, 2.5, 2.7, 2.1, ivory);
                        box(wx, 15.2, wz - side * 0.11, 1.46, 1.9, 0.26, slate);
                        box(wx, 17.7, wz - side * 1.2, 2.8, 0.46, 2.5, roof);
                    }
                    for (const h of [3.4, 9.1])
                        box(
                            wx,
                            h,
                            wz,
                            alongX ? 1.7 : 0.3,
                            3,
                            alongX ? 0.3 : 1.7,
                            0x687075
                        );
                }
        };
        for (const [x, z, width, depth] of invalidesWings)
            wing(x, z, width, depth);
        box(0, 0, domeZ, 57, 23, 55, stone);
        for (const side of [-1, 1])
            for (const x of [-19, -11, 11, 19])
                tower(x, 0, domeZ + side * 28, 1.6, 1.3, 20, ivory);
        for (const z of [-18, -9, 0, 9, 18])
            for (const side of [-1, 1]) {
                box(side * 28.62, 5, domeZ + z, 0.35, 9, 3.3, slate);
                box(side * 28.9, 14, domeZ + z, 0.7, 0.8, 4.2, ivory);
            }
        for (const side of [-1, 1]) {
            box(0, 20, domeZ + side * 28, 49, 2.4, 4, ivory);
            const pediment = new THREE.Shape([
                new THREE.Vector2(-15, 0),
                new THREE.Vector2(15, 0),
                new THREE.Vector2(0, 7)
            ]);
            add(
                new THREE.ExtrudeGeometry(pediment, {
                    depth: 3,
                    bevelEnabled: false
                }),
                stone,
                0,
                22,
                domeZ + side * 28 - 1.5
            );
            for (const x of [-21, -13, 13, 21])
                box(x, 3, domeZ + side * 27.6, 3, 13, 0.4, slate);
        }
        tower(0, 22, domeZ, 24, 20.5, 8, ivory, 32);
        tower(0, 30, domeZ, 20, 20, 23, stone, 32);
        for (let i = 0; i < 16; i++) {
            const t = (i * Math.PI) / 8,
                x = Math.cos(t),
                z = Math.sin(t);
            tower(x * 20, 30, domeZ + z * 20, 1.1, 0.95, 21, ivory);
            const g = new THREE.BoxGeometry(2.6, 10, 0.4);
            g.rotateY(Math.PI / 2 - t + 0.17);
            add(
                g,
                slate,
                Math.cos(t - 0.16) * 20,
                42,
                domeZ + Math.sin(t - 0.16) * 20
            );
        }
        const profile = [
            [21, 0],
            [21.5, 2],
            [20.7, 5],
            [19.1, 12],
            [16.4, 19],
            [12.6, 25],
            [8.2, 29],
            [4.3, 31]
        ];
        turned(0, 52, domeZ, profile, gold);
        for (let i = 0; i < 20; i++)
            for (let j = 1; j < profile.length; j++) {
                const t = (i * Math.PI) / 10;
                const v = (/** @type {number[]} */ a) => [
                    Math.cos(t) * a[0],
                    52 + a[1],
                    domeZ + Math.sin(t) * a[0]
                ];
                bar(v(profile[j - 1]), v(profile[j]), 0.45, gilt);
            }
        turned(
            0,
            83,
            domeZ,
            [
                [4.8, 0],
                [4.6, 2],
                [3.3, 3],
                [3.1, 10],
                [3.8, 11],
                [2, 14],
                [0.8, 17]
            ],
            gilt
        );
        tower(0, 100, domeZ, 0.65, 0.25, 7, gilt);
        bar([-1.9, 104, domeZ], [1.9, 104, domeZ], 0.32, gilt);
    } else if (id === 'carrousel') {
        for (const [x, width, radius, spring] of carrouselBays)
            arcade(x, 0, 0, width, 10.7, 6.7, radius, spring, stone);
        box(0, 10.7, 0, 25.5, 0.5, 7.4, ivory);
        box(0, 11.2, 0, 24.7, 2.1, 6.6, stone);
        box(0, 13.3, 0, 25.2, 0.4, 7, ivory);
        for (const side of [-1, 1]) {
            for (const x of [-12, -6.65, 6.65, 12]) {
                const z = side * 3.9;
                box(x, 0, z, 1.25, 1.45, 1.4, ivory);
                tower(x, 1.45, z, 0.5, 0.43, 7.6, 0xb47c70, 12);
                box(x, 9.05, z, 1.2, 1.4, 1.2, ivory);
                box(x, 10.45, z, 1.35, 0.55, 1.45, ivory);
                tower(x, 11, z, 0.36, 0.24, 1.4, stone, 8);
                tower(x, 12.4, z, 0.22, 0.15, 0.4, ivory, 8);
            }
        }
        const bronze = 0x48675b;
        box(0, 13.7, 0, 5.2, 0.45, 3.6, bronze);
        // Four horses, their chariot and two gilded figures silhouette against the sky.
        for (const x of [-1.65, -0.55, 0.55, 1.65]) {
            for (const dz of [-0.62, 0.6])
                for (const dx of [-0.22, 0.22])
                    bar(
                        [x + dx, 14.15, dz + 0.2],
                        [x + dx, 15.15, dz],
                        0.1,
                        bronze
                    );
            const horse = new THREE.SphereGeometry(1, 10, 6);
            horse.scale(0.39, 0.5, 1.05);
            add(horse, bronze, x, 15.3, 0);
            bar([x, 15.35, 0.52], [x, 16.3, 0.88], 0.24, bronze);
            box(x, 16.13, 1.05, 0.4, 0.37, 0.65, bronze);
        }
        box(0, 14.6, -1.2, 2, 1.2, 1.4, bronze);
        for (const side of [-1, 1]) {
            tower(side * 3.4, 13.7, 0, 0.55, 0.26, 2.6, 0xb79855);
            bar(
                [side * 3.4, 15.5, 0],
                [side * 4.1, 17.3, -0.25],
                0.19,
                0xb79855
            );
        }
    } else if (id === 'defense') {
        for (const side of [-1, 1]) box(side * 43, 0, 0, 22, 110, 110, ivory);
        for (const side of [-1, 1]) {
            box(54.05 * side, 3, 0, 0.4, 104, 104, 0x547180);
            for (let i = -12; i <= 12; i++) {
                box(54.36 * side, 55 + 4.12 * i, 0, 0.36, 0.53, 104, 0xc8d3d5);
                box(54.38 * side, 3, i * 4.12, 0.42, 104, 0.45, 0xc8d3d5);
            }
            for (let j = 0; j < 13; j++)
                box(0, j * 0.53, side * (66 - j * 0.89), 64, 0.58, 0.96, ivory);
            box(side * 42, 110, 0, 16, 0.48, 99, 0xadb4b5);
            for (let j = -5; j <= 5; j++)
                box(side * 42, 110.48, j * 8, 13, 0.44, 5.7, slate);
            for (const dir of [-1, 1])
                bar(
                    [side * 27, 86, dir * 14],
                    [side * 3, 9, dir * 5],
                    0.31,
                    0xbfc6cc
                );
        }
        box(0, 86, 0, 66, 24, 110, stone);
        box(0, 0, 0, 66, 7, 110, stone);
        for (const side of [-1, 1])
            for (let y = 10; y < 85; y += 5)
                box(side * 31.8, y, 0, 0.4, 1.8, 103, glass);
    } else if (id === 'pyramid') {
        const { width, height } = landmark;
        const r = width / 2;
        const pyramid = new THREE.ConeGeometry(r * Math.SQRT2, height, 4);
        pyramid.rotateY(Math.PI / 4);
        add(pyramid, glass, 0, height / 2, 0);
        // The glazing bars cross in diamonds, parallel to the two hips of each face.
        for (const side of [-1, 1]) {
            for (let i = 0; i < 10; i++) {
                const t = i / 10;
                for (const direction of [-1, 1]) {
                    const start = direction * r * (2 * t - 1);
                    const end = direction * r * t;
                    const y = height * (1 - t);
                    bar(
                        [start, 0, side * r],
                        [end, y, side * r * t],
                        0.095,
                        slate
                    );
                    bar(
                        [side * r, 0, start],
                        [side * r * t, y, end],
                        0.095,
                        slate
                    );
                }
            }
        }
        for (const [x, z] of pyramidions)
            add(new THREE.ConeGeometry(4 * Math.SQRT2, 5, 4), glass, x, 2.5, z);
    } else if (id === 'showground') {
        const roof = 0xe9e9df,
            metal = 0xc3c7bf,
            window = 0x536973;
        // The street wings have a continuous pale roof, a glazed upper storey
        // and a recessed lower arcade. The apron-side volumes keep their mapped roof.
        for (const [left, right] of [
            [wingStart, -16],
            [16, wingEnd]
        ]) {
            const w = right - left,
                cx = (right + left) / 2;
            box(cx, 0, 0.5, w, 12, 24.7, stone);
            box(cx, 12, 0.5, w, 0.8, wingBack - wingFront, roof);
            box(cx, 12.8, wingBack - 3, w, 0.35, 1, metal);
            box(cx, 1.1, wingFront - 0.18, w, 9.9, 0.55, window);
            box(cx, 6, wingFront - 0.47, w, 0.7, 0.72, ivory);
            box(cx, 10.9, wingFront - 0.47, w, 1.2, 0.72, ivory);
            const bays = Math.round(w / 6);
            for (let j = 0; j <= bays; j++) {
                box(
                    left + (w * j) / bays,
                    0,
                    wingFront - 0.55,
                    0.65,
                    12,
                    0.85,
                    ivory
                );
            }
        }
        // The raised central glass vault runs from the forecourt to the apron.
        box(0, 0, -0.5, 32, 13.6, 30, ivory);
        box(0, 1, -15.6, 30.5, 10.8, 0.5, window);
        for (let x = -15; x <= 15; x += 5)
            box(x, 0, -15.95, 0.8, 12, 0.8, ivory);
        box(0, 11.6, -15.7, 32, 1.4, 2.2, stone);
        box(0, 13.6, 0, 30.5, 1.5, 25.5, glass);
        box(0, 15.1, 0, 30.8, 0.45, 25.8, metal);
        box(0, 15.55, 0, 18, 1.45, 25.5, window);
        const strips = 12;
        for (let j = 0; j < strips; j++) {
            const x1 = -lanternHalfWidth * Math.cos((j * Math.PI) / strips),
                x2 = -lanternHalfWidth * Math.cos(((j + 1) * Math.PI) / strips);
            const y1 = lanternRoof(x1),
                y2 = lanternRoof(x2);
            const pane = new THREE.BoxGeometry(
                Math.hypot(x2 - x1, y2 - y1),
                0.16,
                25.5
            );
            pane.rotateZ(Math.atan2(y2 - y1, x2 - x1));
            add(
                pane,
                j % 3 === 1 ? 0x728a92 : 0x879ba0,
                (x1 + x2) / 2,
                (y1 + y2) / 2,
                0
            );
            for (const z of [-12.75, -8.5, -4.25, 0, 4.25, 8.5, 12.75])
                bar([x1, y1 + 0.12, z], [x2, y2 + 0.12, z], 0.18, metal);
            if (j % 2 === 0) box(x1, y1 + 0.06, 0, 0.25, 0.19, 25.5, metal);
        }
        for (const z of [-12.7, 12.7]) {
            const end = new THREE.Shape();
            end.moveTo(-lanternHalfWidth, 17);
            for (let i = 1; i <= strips; i++) {
                const x = -lanternHalfWidth * Math.cos((i * Math.PI) / strips);
                end.lineTo(x, lanternRoof(x));
            }
            end.closePath();
            add(new THREE.ShapeGeometry(end), window, 0, 0, z);
        }
        const ground = (/** @type {number} */ x, /** @type {number} */ z) =>
            world.height(
                landmark.x +
                    x * Math.cos(landmark.yaw) +
                    z * Math.sin(landmark.yaw),
                landmark.z -
                    x * Math.sin(landmark.yaw) +
                    z * Math.cos(landmark.yaw)
            ) - world.height(landmark.x, landmark.z);
        // Paving and the two planted strips on either side of the main approach.
        const paving = new THREE.PlaneGeometry(wingEnd - wingStart, 30, 32, 4);
        paving
            .rotateX(-Math.PI / 2)
            .translate((wingEnd + wingStart) / 2, 0, wingFront - 14);
        const vertices = paving.getAttribute('position');
        for (let i = 0; i < vertices.count; i++)
            vertices.setY(i, ground(vertices.getX(i), vertices.getZ(i)) + 0.22);
        paving.computeVertexNormals();
        add(paving, 0xcac1b1, 0, 0, 0);
        for (const [left, right] of [
            [wingStart + 3, -13],
            [14, wingEnd - 22]
        ]) {
            const mid = (left + right) / 2;
            const y = ground(mid, -36) + 0.26;
            box(mid, y, -36, right - left, 0.44, 4.6, 0x69744d);
            for (const x of [left, right])
                tower(x, y, -36, 2.3, 2.3, 0.44, 0x69744d);
        }
        tower(0, ground(0, -36) + 0.25, -36, 3.1, 3.1, 0.45, stone);
        // Flag cloth angles out over the forecourt so the colours read from the air.
        const clothAngle = 0.56;
        for (let x = -65; x <= 65; x += 13) {
            const base = ground(x, -25);
            tower(x, base, -25, 0.25, 0.18, 11, slate);
            for (let stripe = 0; stripe < 3; stripe++) {
                const distance = (stripe + 0.5) * 1.35;
                const cloth = new THREE.BoxGeometry(1.38, 2.8, 0.12);
                cloth.rotateY(clothAngle);
                add(
                    cloth,
                    [0x234988, 0xfbf7eb, 0xc93b45][stripe],
                    x + distance * Math.cos(clothAngle),
                    base + 9.5,
                    -25 - distance * Math.sin(clothAngle)
                );
            }
        }
    }
    const result = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    return result;
}
/** @param {import('./geography.js').Geography} world */
export function createParisLandmarks(world, defer = false) {
    const group = new THREE.Group(),
        paint = new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        });
    const whiteStone = paint.clone();
    whiteStone.emissive.setHex(0x383632);
    /** @type {ReturnType<typeof createArchitecture>['update'][]} */
    const updates = [];
    for (const l of world.parisSites) {
        if (architecturalSites.has(l.id)) {
            const model = createArchitecture(l, world, paint);
            group.add(model.group);
            updates.push(model.update);
            continue;
        }
        const material = l.id === 'sacre' ? whiteStone : paint;
        const mesh = new THREE.Mesh(
            landmarkBase(l.id, defer, () => geometry(l, world)),
            material
        );
        mesh.name = l.name;
        mesh.userData.landmark = l.id;
        mesh.rotation.y = l.yaw;
        mesh.position.set(l.x, world.height(l.x, l.z), l.z);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    if (world.versailles) {
        const gardens = versaillesGardens(world.versailles, paint);
        group.add(gardens.group);
        updates.push(gardens.update);
    }
    if (world.invalides) {
        const model = invalidesModel(world.invalides, world, paint);
        group.add(model.group);
        updates.push(model.update);
    }
    for (const gate of world.parisGates) {
        const model = createParisGate(gate, paint);
        group.add(model.group);
        updates.push(model.update);
    }
    /** @param {{x:number,y:number,z:number}} camera @param {string} quality */
    group.userData.updateArchitecture = (camera, quality) => {
        for (const update of updates) update(camera, quality);
    };
    return group;
}
/** @param {string} id @param {number} dx @param {number} y @param {number} dz */
export function parisContains(id, dx, y, dz) {
    const l = PARIS_LANDMARKS.find((l) => l.id === id);
    if (!l || y > l.height) return false;
    // The palace foundations extend down the slope on the river side.
    // These limits mirror the lowest stone courses in the model.
    if (y < 0 && !architecturalSites.has(id) && (id !== 'invalides' || y < -5))
        return false;
    const localX = dx * Math.cos(l.yaw) - dz * Math.sin(l.yaw);
    const localZ = dx * Math.sin(l.yaw) + dz * Math.cos(l.yaw);
    const x = Math.abs(localX),
        z = Math.abs(localZ);
    if (id === 'eiffel') {
        const levels = [
            [0, 59],
            [29, 40],
            [57, 27],
            [116, 15],
            [195, 8],
            [276, 4],
            [330, 0.4]
        ];
        for (let i = 1; i < levels.length; i++) {
            const [h, b] = levels[i],
                [low, a] = levels[i - 1];
            if (y <= h) {
                const r = a + ((b - a) * (y - low)) / (h - low);
                return (
                    Math.max(x, z) <= r + 4 &&
                    (y > 55 || Math.min(x, z) > r - 8)
                );
            }
        }
    }
    if (id === 'pyramid') {
        if (Math.max(x, z) <= ((1 - y / l.height) * l.width) / 2) return true;
        return pyramidions.some(
            ([cx, cz]) =>
                Math.abs(localX - cx) + Math.abs(localZ - cz) <=
                (1 - y / 5) * 4 * Math.SQRT2
        );
    }
    if (x > l.width / 2 || z > l.depth / 2) return false;
    if (id === 'triomphe') {
        const main = x < 8.1 && y < 21.4 + Math.sqrt(8.1 ** 2 - x * x);
        const side = z < 4.1 && y < 13.8 + Math.sqrt(4.1 ** 2 - z * z);
        return !main && !side;
    }
    if (id === 'invalides') {
        const radius = Math.hypot(x, localZ - 112);
        if (y > 83) return radius < (y > 100 ? 1 : 4.8);
        if (y > 52)
            return (
                radius < 21.5 * Math.sqrt(Math.max(0, 1 - ((y - 52) / 32) ** 2))
            );
        if (y > 23) return radius < 22;
        if (Math.abs(localZ - 112) < 28 && x < 29) return true;
        return (
            y < 20.2 &&
            invalidesWings.some(
                ([cx, cz, width, depth]) =>
                    Math.abs(localX - cx) < width / 2 &&
                    Math.abs(localZ - cz) < depth / 2
            )
        );
    }
    if (architecturalSites.has(id))
        return architectureContains(id, localX, y, localZ);
    if (id === 'defense') return x >= 32 || y >= 86 || y <= 7;
    if (id === 'carrousel') {
        if (y > 13.7) return x < 4.2 && z < 2 && y < 17.5;
        if (z > 3.35)
            return (
                [6.65, 12].some((column) => Math.abs(x - column) < 0.67) &&
                y < 12.8
            );
        return !carrouselBays.some(([cx, , radius, spring]) => {
            const distance = Math.abs(localX - cx);
            return (
                distance < radius &&
                y < spring + Math.sqrt(radius ** 2 - distance ** 2)
            );
        });
    }
    if (id === 'notre' && y > 40)
        return (x < 5 && z < 6) || (x > 8 && x < 22 && localZ > 40 && y <= 69);
    if (id === 'sacre' && y > 29) {
        const lx = dx * Math.cos(l.yaw) - dz * Math.sin(l.yaw),
            lz = dx * Math.sin(l.yaw) + dz * Math.cos(l.yaw);
        if (
            Math.hypot(lx, lz + 4) < (y > 68 ? 3.5 : 17) ||
            Math.hypot(lx + 8, lz + 34) < 7
        )
            return true;
        return (
            (y < 56 && Math.hypot(x - 17, z - 16) < 8.7) ||
            (y < 39 && x < 12 && lz > 22 && lz < 31)
        );
    }
    if (id === 'showground') {
        if (x <= 16 && localZ >= -16 && localZ <= 14.5 && y <= 13.6)
            return true;
        if (z <= 12.9 && x <= 15.4 && y <= 15.55) return true;
        if (z <= 12.75 && x <= lanternHalfWidth && y <= lanternRoof(x))
            return true;
        return (
            localX >= wingStart &&
            localX <= wingEnd &&
            localZ >= wingFront - 1 &&
            localZ <= wingBack &&
            y <= 12.8
        );
    }
    return true;
}
