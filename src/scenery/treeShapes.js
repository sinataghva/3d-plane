import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
/** @param {THREE.Group} group @param {boolean} small */
export function treeShapes(group, small) {
    let s = 755213;
    const rand = () =>
        (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    /** @param {number} x @param {number} y @param {number} z */
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.userData.foliage = true;
    // Small compound sprays of leaves. Fixed orientation in world space.
    function leafMap() {
        const c = document.createElement('canvas');
        c.width = c.height = 384;
        const ctx = c.getContext('2d');
        if (!ctx) throw Error('Missing canvas');
        ctx.scale(2, 2);
        for (let j = 0; j < 101; j++) {
            const a = j * 2.4,
                r = Math.sqrt(rand());
            const x = 96 + Math.cos(a) * 76 * r,
                y = 97 + Math.sin(a) * 75 * r;
            if (j % 9 === 1) {
                ctx.lineWidth = 0.85;
                ctx.strokeStyle = '#888273';
                ctx.beginPath();
                ctx.moveTo(96, 148);
                ctx.quadraticCurveTo(93, 100, x, y);
                ctx.stroke();
            }
            const k = 90 + rand() * 110 + 50 * (1 - y / 192);
            for (let i = 0; i < 41; i++) {
                const q = rand() * 6.28,
                    rr = rand() * 17,
                    b = Math.round(Math.min(255, k + rand() * 56));
                ctx.fillStyle = 'rgb(' + b + ',' + b + ',' + b * 0.93 + ')';
                ctx.beginPath();
                ctx.ellipse(
                    x + Math.sin(q) * rr,
                    y + Math.cos(q) * rr,
                    1 + rand() * 0.8,
                    1.3 + rand() * 2.2,
                    -q,
                    0,
                    Math.PI * 2
                );
                ctx.fill();
            }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }
    const leafMat = new THREE.MeshBasicMaterial({
        map: leafMap(),
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaTest: 0.34
    });
    // A tree has a static interior and six interleaved sets of branch sprays.
    // All transition decisions use immutable geometry, including the trunk.
    /** @type {THREE.InstancedMesh[][]} */
    const shapes = Array.from({ length: 8 }, () => []);
    /** @param {number} level @param {THREE.BufferGeometry} geometry @param {THREE.Material} material */
    function batch(level, geometry, material) {
        const b = new THREE.InstancedMesh(
            geometry,
            material,
            small
                ? level === 0
                    ? 8000
                    : 1056
                : level === 0
                  ? 15200
                  : level === 7
                    ? 1280
                    : 2160
        );
        b.count = 0;
        b.frustumCulled = false;
        b.setColorAt(0, new THREE.Color());
        group.add(b);
        shapes[level].push(b);
    }
    /** @param {number} variant */
    function shape(variant) {
        const fir = variant === 3;
        const o = new THREE.IcosahedronGeometry(1, 0),
            p = o.attributes.position,
            n = o.attributes.normal;
        const phase = variant * 1.6;
        for (let j = 0; j < p.count; j++) {
            const a = p.getX(j),
                b = p.getY(j),
                d = p.getZ(j),
                w =
                    1 +
                    0.1 * Math.sin(a * 7 + b * 14 + d * 3 + phase) +
                    0.055 * Math.cos(d * 15 - a * 8 + phase);
            const taper = fir ? 1 - 0.6 * b : 1;
            p.setXYZ(
                j,
                a * w * 0.438 * taper,
                0.626 + b * w * 0.337,
                d * w * 0.43 * taper
            );
            const normal = V(a, b + 0.13, d).normalize();
            n.setXYZ(j, normal.x, normal.y, normal.z);
        }
        const trunk = new THREE.CylinderGeometry(
            0.01,
            0.022,
            0.725,
            3,
            1,
            true
        ).toNonIndexed();
        trunk.translate(0, 0.325, 0);
        const core = mergeGeometries([o, trunk]),
            colors = [];
        for (let j = 0; j < core.attributes.position.count; j++) {
            const b = 0.23 + 0.54 * core.attributes.position.getY(j);
            if (j < p.count) colors.push(b, b, b * 0.92);
            else colors.push(0.49, 0.26, 0.18);
        }
        core.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        batch(0, core, mat);
        const branch = [];
        /** @type {{p:number[],c:number[],uv:number[]}[]} */
        const layers = Array.from({ length: 6 }, () => ({
            p: [],
            uv: [],
            c: []
        }));
        for (let j = 0; j < 40; j++) {
            const a = j * 2.4 + variant * 0.92,
                h =
                    j < 28
                        ? 0.365 + (0.61 * (j + 0.45)) / 28
                        : 0.96 - 0.098 * rand();
            const r =
                j < 28
                    ? (0.34 + rand() * 0.082) *
                      (fir
                          ? 1.44 - (1.25 * j) / 28
                          : Math.sqrt(
                                Math.max(0.12, 1 - ((h - 0.62) / 0.38) ** 2)
                            ))
                    : Math.sqrt((j - 28) / 12) * (fir ? 0.105 : 0.29);
            const x = Math.cos(a) * r,
                z = Math.sin(a) * r;
            const w = j < 28 ? 0.149 + rand() * 0.059 : 0.121 + rand() * 0.058;
            if (j < 11) {
                const start = V(0, 0.17 + j * 0.02, 0),
                    end = V(x, h, z);
                for (let m = 0; m < 3; m++) {
                    const phi = (m * 2 * Math.PI) / 3;
                    branch.push(
                        ...start
                            .clone()
                            .add(
                                V(
                                    0.011 * Math.cos(phi),
                                    0,
                                    0.011 * Math.sin(phi)
                                )
                            )
                            .toArray(),
                        ...end.toArray(),
                        ...start
                            .clone()
                            .add(
                                V(
                                    0.011 * Math.cos(phi + (2 * Math.PI) / 3),
                                    0,
                                    0.011 * Math.sin(phi + (2 * Math.PI) / 3)
                                )
                            )
                            .toArray()
                    );
                }
            }
            const turn = rand() * 6.28;
            for (let i = 0; i < 4; i++) {
                const data = layers[(j * 5 + i * 2 + Math.floor(i / 3)) % 6];
                const ang = turn + i * 2.4,
                    tilt =
                        (i < 2 ? 0.36 : 1.26) * (i % 2 ? 1 : -1) +
                        rand() * 0.46 -
                        0.23;
                const v = rand() - 0.44;
                const center = V(
                    x + Math.cos(ang) * w * 0.47,
                    h + v * w * 0.67,
                    z + Math.sin(ang) * w * 0.47
                );
                const size = w * (0.685 + rand() * 0.285);
                const u = V(-Math.sin(ang), 0, Math.cos(ang)).multiplyScalar(
                    size
                );
                const b = V(
                    Math.cos(ang) * Math.sin(tilt),
                    Math.cos(tilt),
                    Math.sin(ang) * Math.sin(tilt)
                ).multiplyScalar(size * (fir ? 0.83 : 1));
                const light =
                    (0.35 + 1.24 * center.y) *
                    (0.96 + 0.29 * v + 0.19 * Math.cos(a + 2)) *
                    (0.86 + rand() * 0.43);
                for (const [nx, ny] of [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, -1],
                    [1, 1],
                    [-1, 1]
                ]) {
                    const q = center
                        .clone()
                        .addScaledVector(u, nx)
                        .addScaledVector(b, ny);
                    const k = light * (ny > 0 ? 1.29 : 0.57);
                    data.p.push(...q.toArray());
                    data.c.push(k * 1.06, k, k * 0.87);
                    data.uv.push((nx + 1) * 0.5, (ny + 1) * 0.5);
                }
            }
        }
        const sticks = new THREE.BufferGeometry();
        sticks.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(branch, 3)
        );
        sticks.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(
                branch.map((_, j) => [0.48, 0.24, 0.14][j % 3]),
                3
            )
        );
        sticks.computeVertexNormals();
        batch(7, sticks, mat);
        for (const [j, t] of layers.entries()) {
            const geo = new THREE.BufferGeometry();
            geo.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(t.p, 3)
            );
            geo.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
            batch(j + 1, geo, leafMat);
        }
    }
    for (let v = 0; v < 4; v++) shape(v);
    return shapes;
}
