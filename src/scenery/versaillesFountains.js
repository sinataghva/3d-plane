import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { segmentDistance } from './geography.js';
import { walks } from './versaillesParterres.js';
/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {import('./versaillesGardens.js').Versailles} Versailles */
const tau = Math.PI * 2,
    stone = 0xd1c2a6,
    shade = 0x938469,
    ivory = 0xeee1c8,
    bronze = 0x516759,
    gold = 0xe0b44f,
    spray = 0xc6e6e2;

/** @param {Versailles} plan @param {number} centre @param {THREE.Group} group
 * @param {Batch} base @param {Batch} mid @param {Batch} near */
export function addGardenDetails(plan, centre, group, base, mid, near) {
    for (const { u, v, rx, rz, edge } of plan.basins) {
        const x = centre - u,
            y = plan.level(u, v);
        const ring = (/** @type {number} */ offset, /** @type {number} */ h) =>
            [...edge, edge[0]].map(([a, b]) => [
                x + (u - a) * (1 + offset / rx),
                y + h,
                v + (b - v) * (1 + offset / rz)
            ]);
        const face = ring(0, 0.35),
            inset = ring(-0.9, 0.35),
            lip = ring(0, 0.72),
            rim = ring(0.82, 0.72);
        base.strip(rim, ring(0.82, -1.2), shade);
        base.strip(lip, rim, stone);
        base.strip(face, lip, shade);
        base.strip(inset, face, 0x44655e);
        for (let i = 1; i < inset.length; i++)
            base.triangle([x, y + 0.35, v], inset[i - 1], inset[i], 0x57807a);
        if (rx === 42) {
            // Short bronze groups on projecting plinths along the mirrors.
            for (const sign of [-1, 1])
                for (const a of [-27, -9, 9, 27]) {
                    const z = v + sign * 18;
                    mid.box(x + a, y + 0.3, z, 3.8, 0.74, 2.1, stone);
                    near.revolve(
                        x + a,
                        z,
                        [
                            [1.5, y + 1, 0.75],
                            [1.24, y + 1.6, 0.6],
                            [0.26, y + 1.95, 0.28]
                        ],
                        bronze,
                        7
                    );
                }
        }
        const latona = u === 274,
            apollo = u === 825;
        if (!latona && !apollo && rx !== 7 && rx !== 11 && rx !== 8) continue;
        const r = apollo ? 9 : latona ? 6.6 : 1.55;
        const tiers = latona ? 4 : 1;
        for (let i = 0; i < tiers; i++) {
            const t = r * (1 - i * 0.207),
                h = y + 0.28 + i * 1.35;
            base.revolve(
                x,
                v,
                [
                    [t, h],
                    [0.86 * t, h + 1.05],
                    [t, h + 1.22],
                    [t, h + 1.42],
                    [0, h + 1.42]
                ],
                latona ? stone : bronze,
                latona || apollo ? 18 : 8
            );
        }
        // A simplified gilded centrepiece, with separate parabolic jets.
        if (apollo || latona) {
            const h = y + 1.35 * tiers + 0.32;
            mid.revolve(
                x,
                v,
                [
                    [1.15, h],
                    [0.6, h + 1],
                    [0.85, h + 1.9],
                    [0.32, h + 2.25],
                    [0.03, h + 2.7]
                ],
                ivory,
                8
            );
            for (let j = 0; j < (apollo ? 7 : 12); j++) {
                const a = (tau * j) / (apollo ? 7 : 12);
                const px = x + r * 0.78 * Math.cos(a),
                    pz = v + r * 0.78 * Math.sin(a);
                mid.revolve(
                    px,
                    pz,
                    [
                        [1.3, y + 1.4],
                        [0.88, y + 2.5],
                        [0.4, y + (apollo ? 4.6 : 2.9)],
                        [0, y + (apollo ? 4.85 : 3.1)]
                    ],
                    gold,
                    6
                );
            }
        }
        const count = apollo ? 18 : latona ? 12 : 5;
        for (let i = 0; i < count; i++) {
            const a = (tau * i) / count,
                dx = Math.cos(a),
                dz = Math.sin(a);
            const reach = apollo ? 22 : latona ? 11 : rx * 0.74;
            const high = apollo ? 10 + 5 * (i % 2) : latona ? 5.5 : 2.8;
            const jet = (/** @type {number} */ width) =>
                Array.from({ length: 9 }, (_, j) => {
                    const t = j / 8,
                        d = r * 0.6 + (reach - r * 0.6) * t;
                    return [
                        x + dx * d - dz * width,
                        y + 0.36 + (1 - t) * (tiers * 1.3 + 4 * t * high),
                        v + dz * d + dx * width
                    ];
                });
            mid.strip(jet(-0.1), jet(0.1), spray);
            near.column(
                x + dx * reach,
                y + 0.37,
                v + dz * reach,
                0.65,
                0.045,
                spray,
                5
            );
        }
    }
    // A clipped hedge follows the slope instead of tilting whole rows.
    /** @param {number[][]} points @param {number} h @param {number} width */
    function hedge(points, h, width) {
        for (let i = 1; i < points.length; i++) {
            const [a, b] = points[i - 1],
                [c, d] = points[i],
                n = Math.ceil(Math.hypot(c - a, d - b) / 7);
            const l = Math.hypot(c - a, d - b);
            const row = (/** @type {number} */ t) => {
                const u = a + (c - a) * t,
                    v = b + (d - b) * t,
                    dx = ((d - b) * width) / l / 2,
                    dz = ((c - a) * width) / l / 2;
                const y = plan.level(u, v),
                    x = centre - u;
                return [
                    [x - dx, y - 0.55, v - dz],
                    [x - dx, y + h, v - dz],
                    [x + dx, y + h, v + dz],
                    [x + dx, y - 0.55, v + dz]
                ];
            };
            let last = row(0);
            for (let j = 1; j <= n; j++) {
                const next = row(j / n);
                for (let k = 0; k < 3; k++)
                    base.quad(
                        last[k],
                        next[k],
                        next[k + 1],
                        last[k + 1],
                        k === 1 ? 0x637b3e : 0x3e562c
                    );
                last = next;
            }
        }
    }
    for (const s of [-1, 1]) {
        hedge(
            [
                [207, 36 * s],
                [263, 87 * s],
                [378, 87 * s]
            ],
            2.25,
            3.2
        );
        hedge(
            [
                [286, 36 * s],
                [306, 30 * s],
                [314, 17 * s],
                [377, 17 * s],
                [377, 69 * s],
                [300, 69 * s],
                [285, 64 * s],
                [286, 36 * s]
            ],
            0.68,
            1.8
        );
        hedge(
            [
                [425, s * 27],
                [753, s * 27]
            ],
            3.8,
            3
        );
        for (const x of [15, 78, 94, 167])
            hedge(
                [
                    [x, 89 * s],
                    [x, 182 * s]
                ],
                0.8,
                1.5
            );
        for (let u = 429; u < 755; u += 19) {
            const x = centre - u,
                z = s * 20,
                y = plan.level(u, z);
            mid.box(x, y - 0.22, z, 1.15, 1.55, 1.15, stone);
            near.column(x, y + 1.33, z, 0.48, 1.7, ivory, 5);
        }
        for (const u of [100, 214, 228, 246, 260, 288, 308, 328, 348, 368]) {
            const z = s * (u <= 214 ? 55 : u < 260 ? u - 164 : 79),
                x = centre - u,
                y = plan.level(u, z);
            mid.revolve(
                x,
                z,
                [
                    [1.9, y - 0.12],
                    [1.9, y + 1],
                    [0.34, y + 5.9],
                    [0, y + 6.1]
                ],
                0x415e33,
                8
            );
        }
    }
    // Flights of stone steps between the water terrace and Latona.
    for (let i = 0; i < 40; i++) {
        const u = 208 + i,
            y = plan.level(u, 0);
        base.box(
            centre - u - 0.5,
            y - 0.64,
            0,
            1,
            0.77,
            24,
            i % 8 === 0 ? ivory : stone
        );
        if (i % 4 === 0)
            for (const side of [-1, 1]) {
                const a = centre - u,
                    z = side * 12.3;
                mid.box(a, y - 0.4, z, 0.91, 1.63, 0.91, stone);
                mid.bar(
                    [a, y + 1.24, z],
                    [a - 4, plan.level(u + 4, 0) + 1.24, z],
                    0.46,
                    ivory
                );
            }
    }
    for (const s of [-1, 1]) {
        hedge(
            [
                [103, 61 * s],
                [182, 61 * s]
            ],
            0.9,
            1.8
        );
        for (let u = 107; u <= 184; u += 10) {
            const z = 61 * s,
                y = plan.level(u, z);
            mid.revolve(
                centre - u,
                z,
                [
                    [1.65, y + 0.3],
                    [1.65, y + 2],
                    [0.52, y + 4.4],
                    [0, y + 4.7]
                ],
                0x446038,
                7
            );
        }
    }
    // The bath grotto and Enceladus gallery are mapped as buildings.
    // Replace the opaque blocks with a rock outcrop and open trellis.
    const caveY = plan.level(259, -141);
    for (let i = 0; i < 13; i++) {
        const a = (i / 12) * Math.PI,
            h = 3 + 6 * Math.sin(a);
        const x = centre - 272 + 13 * Math.sin(a),
            z = -141 + 16 * Math.cos(a);
        base.revolve(
            x,
            z,
            [
                [5, caveY - 1],
                [4.4, caveY + h * 0.64],
                [2, caveY + h + (i % 3) * 0.65],
                [0, caveY + h + 1]
            ],
            i % 2 ? 0x958870 : 0x827a69,
            6
        );
        if (i === 3 || i === 6 || i === 9) {
            mid.revolve(
                x - 3.1,
                z,
                [
                    [2.6, caveY + 0.1],
                    [2.5, caveY + 3.4],
                    [0.2, caveY + 5.1]
                ],
                0x4c4940,
                8
            );
            mid.column(x - 5.3, caveY + 0.32, z, 0.6, 2.7, ivory);
        }
    }
    const trellis = 0x456247;
    const corner = (/** @type {number} */ i) => [
        735 + 25 * Math.cos((tau * i) / 8),
        -139 + 25 * Math.sin((tau * i) / 8)
    ];
    for (let i = 0; i < 8; i++) {
        const [u, v] = corner(i),
            [a, b] = corner(i + 1);
        for (let j = 0; j < 5; j++) {
            const beam = (/** @type {number} */ k) => {
                const x = u + ((a - u) * k) / 5,
                    z = v + ((b - v) * k) / 5;
                return [centre - x, plan.level(x, z) + 3.6, z];
            };
            const t = beam(j);
            base.bar(t, beam(j + 1), 0.6, trellis);
            mid.box(t[0], t[1] - 3.9, t[2], 0.32, 4, 0.32, trellis);
        }
    }
    plantGroves(plan, centre, group);
}

/** One draw for the avenues and surrounding bosquets. Keep clearings open
 * around the pools, cafés, paths and the Grotte.
 * @param {Versailles} plan @param {number} centre @param {THREE.Group} group */
function plantGroves(plan, centre, group) {
    let seed = 3819;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const trees = [];
    for (const side of [-1, 1]) {
        for (let u = 428; u < 754; u += 11) trees.push([u, side * 33, 6.1, 15]);
        for (let u = 219; u < 801; u += 13)
            for (let j = 0; j < 12; j++) {
                const a = u + random() * 6,
                    v = side * (43 + 12 * j + random() * 6);
                if (
                    (a < 402 && Math.abs(v) < 108) ||
                    (a > 748 && Math.abs(v) < 104) ||
                    (a < 301 && Math.abs(v) < 159) ||
                    (a < 451 && a > 402 && Math.abs(v) < 82)
                )
                    continue;
                if (
                    walks.some(
                        ([x, z, b, d, w]) =>
                            segmentDistance(a, v, [x, z], [b, d]) < w / 2 + 5
                    )
                )
                    continue;
                if (
                    plan.basins.some(
                        (p) => Math.hypot(p.u - a, p.v - v) < p.rx + 13
                    )
                )
                    continue;
                trees.push([a, v, 6.8 + random() * 3.2, 12 + random() * 9]);
            }
    }
    for (const side of [-1, 1]) {
        for (let a = 0; a < tau; a += 0.36) {
            const u = (side < 0 ? 270 : 251) + 37 * Math.cos(a),
                v = side * (142 + 32 * Math.sin(a));
            if (u > 221 && Math.abs(v) > 112)
                trees.push([u, v, 7.8, 12 + random() * 5]);
        }
    }
    const crown = new THREE.IcosahedronGeometry(1)
        .scale(1, 0.4, 1)
        .translate(0, 0.62, 0);
    // Average the crown normals over each lobe without extra triangles.
    const vertices = crown.getAttribute('position'),
        normals = crown.getAttribute('normal');
    for (let i = 0; i < vertices.count; i++) {
        const n = new THREE.Vector3(
            vertices.getX(i),
            (vertices.getY(i) - 0.62) / 0.4,
            vertices.getZ(i)
        ).normalize();
        normals.setXYZ(i, n.x, n.y, n.z);
    }
    const trunk = new THREE.CylinderGeometry(0.055, 0.075, 0.52, 4, 1, true)
        .toNonIndexed()
        .translate(0, 0.26, 0);
    for (const part of [crown, trunk]) {
        const position = part.getAttribute('position'),
            colors = [];
        for (let i = 0; i < position.count; i++) {
            const light =
                part === crown ? 0.55 + position.getY(i) * 0.56 : 0.38;
            colors.push(light, light, light);
        }
        part.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    const mesh = new THREE.InstancedMesh(
        mergeGeometries([crown, trunk]),
        new THREE.MeshLambertMaterial({ vertexColors: true }),
        trees.length
    );
    const palette = [
            0x627641, 0x516637, 0x526d42, 0x6d8145, 0x465f39, 0x778853
        ],
        matrix = new THREE.Matrix4();
    trees.forEach(([u, v, r, h], i) => {
        matrix
            .makeRotationY(tau * random())
            .scale(new THREE.Vector3(r, h, r))
            .setPosition(centre - u, plan.level(u, v) - 0.35, v);
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(
            i,
            new THREE.Color(palette[Math.floor(random() * palette.length)])
        );
    });
    mesh.receiveShadow = true;
    mesh.name = 'Versailles – bosquets';
    group.add(mesh);
    crown.dispose();
    trunk.dispose();
}
