import * as THREE from 'three';
import { inRing } from './geography.js';
import { Batch, layeredModel } from './parisArchitecture.js';
import { gardenMap } from './versaillesParterres.js';
import { addGardenDetails } from './versaillesFountains.js';

// Distances along the garden axis from the château, in metres west and south.
// Fitted to the cached OpenStreetMap water parterre (237843251, 257712056),
// Latona (13645589), Royal Walk (40371893, 40372023) and Apollo (r6356905).
const start = 8,
    end = 912,
    half = 192,
    centre = (start + end) / 2;
const step = 8,
    cols = (end - start) / step,
    rows = (2 * half) / step;
const sides = [-1, 1];
/** @param {number} u @param {number} v @param {number} rx */
function basin(u, v, rx, rz = rx) {
    // The twin mirrors have clipped, stepped corners. Apollo has four lobes.
    const edge =
        rx === 42
            ? [
                  [-42, -10],
                  [-39, -10],
                  [-37, -14],
                  [-29, -16],
                  [-29, -18],
                  [29, -18],
                  [29, -16],
                  [37, -14],
                  [39, -10],
                  [42, -10],
                  [42, 10],
                  [39, 10],
                  [37, 14],
                  [29, 16],
                  [29, 18],
                  [-29, 18],
                  [-29, 16],
                  [-37, 14],
                  [-39, 10],
                  [-42, 10]
              ]
            : Array.from({ length: rx > 12 ? 36 : 20 }, (_, i) => {
                  const a = (i * Math.PI * 2) / (rx > 12 ? 36 : 20);
                  const scale = rx === 39 ? 0.913 + 0.087 * Math.cos(a * 4) : 1;
                  return [rx * Math.cos(a) * scale, rz * Math.sin(a) * scale];
              });
    return { u, v, rx, rz, edge: edge.map(([x, z]) => [u + x, v + z]) };
}
const basins = [
    ...sides.flatMap((s) => [
        basin(156, 31 * s, 42, 18),
        basin(206, 74 * s, 7),
        basin(332, 42 * s, 7),
        basin(490, 98 * s, 5)
    ]),
    basin(274, 0, 14, 20),
    basin(825, 0, 39, 58),
    basin(40, 136, 11),
    basin(130, 136, 11),
    basin(43, -166, 8),
    basin(133, -166, 8),
    basin(272, -141, 14, 12),
    basin(735, -139, 11),
    basin(646, -91, 8),
    basin(248, 141, 5, 10),
    basin(636, 181, 2),
    basin(738, 113, 2)
];
/** @param {{x:number,z:number,yaw:number}} site @param {(x:number,z:number)=>number} grade */
export function versaillesPlan(site, grade) {
    const yaw = site.yaw + 0.011,
        c = Math.cos(yaw),
        s = Math.sin(yaw);
    /** @param {number} u @param {number} v */
    const project = (u, v) => [site.x - c * u + s * v, site.z + s * u + c * v];
    const [cx, cz] = project(centre, 0);
    /** @param {number} x @param {number} z */
    function local(x, z) {
        if (Math.abs(x - cx) > 500 || Math.abs(z - cz) > 500) return;
        const u = (site.x - x) * c + (z - site.z) * s,
            v = (x - site.x) * s + (z - site.z) * c;
        if (u >= start && u <= end && Math.abs(v) <= half) return [u, v];
    }
    /** @param {number} u @param {number} v */
    const terrain = (u, v) =>
        grade(site.x - c * u + s * v, site.z + s * u + c * v);
    // Each map has a different slope. Level the water terraces independently,
    // tapering back into that map's elevation grid around the garden edges.
    const terraces = [
        [156, 0, 52, 56],
        [310, 0, 62, 56],
        [824, 0, 48, 68],
        ...basins
            .filter((p) => Math.abs(p.v) > 60)
            .map((p) => [p.u, p.v, p.rx + 5, p.rz + 5])
    ].map(([u, v, w, d]) => ({ u, v, w, d, y: terrain(u, v) }));
    const grid = new THREE.PlaneGeometry(end - start, 2 * half, cols, rows);
    grid.rotateX(-Math.PI / 2);
    const pos = grid.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
        const u = centre - pos.getX(i),
            v = pos.getZ(i);
        let y = terrain(u, v);
        if (u > start && u < end && Math.abs(v) < half)
            for (const p of terraces) {
                const distance = Math.max(
                    Math.abs(u - p.u) - p.w,
                    Math.abs(v - p.v) - p.d
                );
                if (distance >= 20) continue;
                y = THREE.MathUtils.lerp(
                    p.y,
                    y,
                    THREE.MathUtils.smoothstep(distance, 0, 20)
                );
                if (distance <= 0) break;
            }
        pos.setY(i, y);
    }
    grid.computeVertexNormals();
    // Interpolate on the same diagonal used by PlaneGeometry so plants,
    // aircraft contact and masonry all meet the rendered ground.
    /** @param {number} u @param {number} v */
    function level(u, v) {
        const x = (end - u) / step,
            z = (v + half) / step;
        const ix = Math.min(cols - 1, Math.floor(x)),
            iz = Math.min(rows - 1, Math.floor(z));
        const i = iz * (cols + 1) + ix,
            a = x - ix,
            b = z - iz;
        return a + b <= 1
            ? pos.getY(i) * (1 - a - b) +
                  pos.getY(i + 1) * a +
                  pos.getY(i + cols + 1) * b
            : pos.getY(i + cols + 2) * (a + b - 1) +
                  pos.getY(i + 1) * (1 - b) +
                  pos.getY(i + cols + 1) * (1 - a);
    }
    /** @param {number} x @param {number} z */
    function height(x, z) {
        const p = local(x, z);
        if (p) return level(p[0], p[1]);
    }
    /** @param {number} x @param {number} z @param {number} y */
    function water(x, z, y) {
        const p = local(x, z);
        if (!p || y > level(p[0], p[1]) + 1.05) return false;
        return basins.some(
            (b) =>
                Math.abs(p[0] - b.u) <= b.rx &&
                Math.abs(p[1] - b.v) <= b.rz &&
                inRing(p[0], p[1], b.edge)
        );
    }
    const mask = [
        project(start, -half),
        project(end, -half),
        project(end, half),
        project(start, half)
    ];
    return {
        cx,
        cz,
        yaw,
        grid,
        level,
        height,
        water,
        local,
        project,
        mask,
        basins
    };
}
/** @typedef {ReturnType<typeof versaillesPlan>} Versailles */
/** @param {Versailles} plan @param {THREE.MeshLambertMaterial} paint */
export function versaillesGardens(plan, paint) {
    const group = new THREE.Group(),
        base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    group.name = 'Jardins de Versailles';
    group.rotation.y = plan.yaw;
    group.position.set(plan.cx, 0, plan.cz);
    const map = gardenMap(start, end, half, plan.basins);
    const ground = new THREE.Mesh(
        plan.grid,
        new THREE.MeshLambertMaterial({ map, color: map ? 0xffffff : 0x859561 })
    );
    // Keep the laid gravel behind the coping and water at grazing angles.
    ground.material.polygonOffset = true;
    ground.material.polygonOffsetFactor = 1;
    ground.material.polygonOffsetUnits = 2;
    ground.receiveShadow = true;
    group.add(ground);
    // The local grid meets much larger terrain triangles along the edge.
    // Close the sub-metre gaps where the two sets of vertices do not coincide.
    const pos = plan.grid.getAttribute('position');
    const edge = (/** @type {number} */ i, /** @type {number} */ h) => [
        pos.getX(i),
        pos.getY(i) + h,
        pos.getZ(i)
    ];
    const stride = cols + 1;
    for (const [first, count, delta] of [
        [0, cols, 1],
        [rows * stride, cols, 1],
        [0, rows, stride],
        [cols, rows, stride]
    ]) {
        for (let i = 0; i < count; i++) {
            const a = first + i * delta,
                b = a + delta;
            base.quad(
                edge(a, -0.55),
                edge(b, -0.55),
                edge(b, 0.42),
                edge(a, 0.42),
                0x9d947d
            );
        }
    }
    addGardenDetails(plan, centre, group, base, mid, near);
    return layeredModel(group, [base, mid, near], paint, 460, 0.55);
}
