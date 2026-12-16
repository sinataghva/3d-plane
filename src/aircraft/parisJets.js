import { splitSurface } from './hingedSurface.js';
import * as THREE from 'three';
import { parisPaint, paintBounds } from './parisJetPaint.js';
import { createJetAfterburner } from './jetAfterburner.js';

const blue = 0x164586,
    white = 0xf2f1e9,
    grey = 0x8e999f,
    shadow = 0x27343b,
    metal = 0x616d72;
// Single-seat side and plan profiles, in metres with +X forward. The same
// stations cut the fuselage shoulder and form the glazing and its rails.
const rafaleGlazing = [
    // x, sill height, half-width, crown above sill
    [1.71, 2.45, 0, 0],
    [1.77, 2.27, 0.26, 0.19],
    [1.89, 2.12, 0.395, 0.36],
    [2.26, 2.1, 0.45, 0.44],
    [2.87, 2.09, 0.48, 0.54],
    [3.42, 2.08, 0.47, 0.61],
    [3.76, 2.08, 0.45, 0.62],
    [4.08, 2.07, 0.42, 0.58],
    [4.38, 2.04, 0.37, 0.46],
    [4.74, 1.99, 0.28, 0.3],
    [5.06, 1.95, 0.17, 0.17],
    [5.23, 1.98, 0, 0]
];
// The front-view lip rises outboard and wraps under the nose inboard.
const rafaleInlet = { x: 1.85, y: 1.09, width: 0.37, height: 0.32 };
const alphaInlet = { x: 1.16, y: 1.35, width: 0.305, height: 0.295 };
const alphaDuctOffset = 0.62;
// Position the side outlets just behind the main wing, ahead of the tailplanes.
const alphaNozzle = { x: -2.8, y: 1.25, offset: 0.5, radius: 0.21, cuff: 0.17 };
/** @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} angle @param {number} side */
function alphaInletSection(x, y, w, h, angle, side) {
    const outward = Math.sin(angle) * side;
    const blend = THREE.MathUtils.smoothstep(x, -2.7, 0.8);
    const across = THREE.MathUtils.lerp(
        outward,
        Math.max(-0.4, outward),
        blend
    );
    const offset = THREE.MathUtils.lerp(
        alphaNozzle.offset,
        alphaDuctOffset,
        THREE.MathUtils.smoothstep(x, alphaNozzle.x + alphaNozzle.cuff, -0.5)
    );
    return new THREE.Vector3(
        x - 0.06 * blend * outward,
        y + h * Math.cos(angle),
        side * (w * across + offset - alphaDuctOffset)
    );
}
// Traced around one opening, clockwise from its sloping upper edge.
const inletOutline = new THREE.CatmullRomCurve3(
    [
        [0.2, 0.72],
        [0.73, 1.0],
        [0.91, 1.03],
        [1.01, 0.53],
        [0.97, -0.02],
        [0.72, -0.62],
        [0.28, -0.92],
        [-0.28, -1.02],
        [-0.87, -0.97],
        [-0.84, -0.68],
        [-0.65, -0.08],
        [-0.36, 0.42]
    ].map(([z, y]) => new THREE.Vector3(0, y, z)),
    true
);
/** @param {number} x @param {number} y @param {number} width @param {number} height
 * @param {number} angle @param {number} side */
function inletSection(x, y, width, height, angle, side) {
    const cos = Math.cos(angle),
        sin = Math.sin(angle);
    const blend = THREE.MathUtils.clamp(
        (x + 2.3) / (rafaleInlet.x + 2.3),
        0,
        1
    );
    const u = THREE.MathUtils.euclideanModulo(
        (angle * side) / (2 * Math.PI),
        1
    );
    const rim = inletOutline.getPoint(u);
    return new THREE.Vector3(
        x + blend * (0.25 * cos - 0.14 * sin * side),
        y + height * THREE.MathUtils.lerp(cos, rim.y, blend),
        width * THREE.MathUtils.lerp(sin, side * rim.z, blend) -
            side * 0.03 * blend
    );
}
const nozzleFaceX = -6.48;
/** Individual fin numerals are separate from the shared eight-ship airframe.
 * @param {number} number */
export function athosNumber(number) {
    const group = new THREE.Group();
    group.name = 'Athos ' + number;
    group.userData.athosNumber = true;
    if (typeof document === 'undefined') return group;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (!ctx) return group;
    ctx.fillStyle = '#182941';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic bold 141px Arial';
    ctx.fillText(String(number), 63, 86, 118);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
    const geometry = new THREE.PlaneGeometry(0.32, 0.43);
    for (const side of [-1, 1]) {
        const face = new THREE.Mesh(geometry, mat);
        face.position.set(-4.8, 3.05, side * 0.075);
        if (side < 0) face.rotation.y = Math.PI;
        group.add(face);
    }
    return group;
}

const alphaGlazing = [
    [-0.6, 2.24, 0.12, 0.02],
    [-0.22, 1.89, 0.4, 0.41],
    [0.68, 1.77, 0.47, 0.56],
    [1.28, 1.74, 0.47, 0.59],
    [1.77, 1.71, 0.45, 0.61],
    [2.28, 1.68, 0.44, 0.6],
    [2.89, 1.66, 0.43, 0.52],
    [3.6, 1.6, 0.4, 0.38],
    [4.16, 1.53, 0.3, 0.23],
    [4.57, 1.51, 0.12, 0.025]
];
/** Preserve the original projected wingspan in level flight as the lens narrows.
 * @param {THREE.Object3D} airplane @param {60 | 65 | 75} [fov] */
export function configureRafaleChase(airplane, fov = 60) {
    // The chase camera sits at (-23, 8), looking at (2, 0). Move back
    // along that axis in proportion to the depth of the swept wingtips.
    const axis = new THREE.Vector2(25, -8).normalize();
    const depth = new THREE.Vector2(23 - 5.02, 1.53 - 8).dot(axis);
    const zoom =
        Math.tan((75 * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360);
    const shift = depth * (zoom - 1);
    airplane.userData.chaseFov = fov;
    airplane.userData.chaseDistance = 23 + shift * axis.x;
    airplane.userData.chaseHeight = 8 - shift * axis.y;
}

/** Original display models, in metres with +X forward. Body stations describe
 * longitudinal position, height, half-width and half-height.
 * @param {'rafale'|'alpha-jet'} type @param {number} [number] */
export function createParisJet(type, number = 1) {
    const alpha = type === 'alpha-jet',
        airplane = new THREE.Group(),
        gear = new THREE.Group(),
        canopy = new THREE.Group(),
        propeller = new THREE.Group();
    airplane.name = alpha
        ? 'Alpha Jet E · Patrouille de France'
        : 'Rafale C · Le Bourget';
    airplane.userData.jet = true;
    if (!alpha) configureRafaleChase(airplane);
    airplane.pivot = new THREE.Vector3(0, alpha ? 1.4 : 1.55, 0);
    const intake = alpha ? alphaInlet : rafaleInlet;
    const intakeSection = alpha ? alphaInletSection : inletSection;
    const windows = alpha ? alphaGlazing : rafaleGlazing;
    airplane.userData.cockpitPosition = alpha
        ? [3.05, 2.21, 0]
        : [3.63, 2.49, 0];
    airplane.add(gear, canopy, propeller);
    /** @param {THREE.Mesh} mesh @param {THREE.Group} pivot @param {number} [sweep] */
    function hinge(mesh, pivot, sweep = 0) {
        mesh.updateMatrix();
        const [fixed, moving] = splitSurface(
            mesh.geometry.applyMatrix4(mesh.matrix),
            pivot,
            sweep
        );
        mesh.position.set(0, 0, 0);
        mesh.geometry = fixed;
        moving.translate(
            -pivot.position.x,
            -pivot.position.y,
            -pivot.position.z
        );
        const flap = new THREE.Mesh(moving, mesh.material);
        flap.castShadow = flap.receiveShadow = true;
        pivot.add(flap);
    }
    const paints = new Map();
    /** @param {number} color */
    function paint(color) {
        if (!paints.has(color))
            paints.set(
                color,
                new THREE.MeshStandardMaterial({
                    color,
                    roughness: 0.48,
                    metalness: color === metal ? 0.55 : 0.14,
                    side: THREE.DoubleSide
                })
            );
        return paints.get(color);
    }
    /** @param {THREE.BufferGeometry} g @param {number} color @param {number[]} [xyz] @param {THREE.Group} [parent] */
    function piece(g, color, xyz = [0, 0, 0], parent = airplane) {
        const m = new THREE.Mesh(g, paint(color));
        m.position.fromArray(xyz);
        m.castShadow = m.receiveShadow = true;
        parent.add(m);
        return m;
    }
    /** @param {number[][]} stations @param {number} color @param {number} [z] @param {THREE.Group} [parent] @param {boolean} [openCockpit] */
    function loft(
        stations,
        color,
        z = 0,
        parent = airplane,
        openCockpit = false
    ) {
        const pos = [],
            indices = [],
            uv = [],
            bellyUv = [],
            n = 36,
            segments = openCockpit ? n + 1 : n;
        for (const [x, y, w, h] of stations) {
            const window = openCockpit && windows.find((row) => row[0] === x);
            const cut = window ? Math.asin(window[2] / w) : 0;
            const upperHeight = window ? (window[1] - y) / Math.cos(cut) : h;
            for (let i = 0; i <= segments; i++) {
                // Duplicate the top vertex so each half can end at its own sill.
                const right = openCockpit && i > n / 2;
                const angle = ((i - Number(right)) / n - 0.5) * 2 * Math.PI;
                const t = angle * (1 - cut / Math.PI) + (right ? cut : -cut);
                const cos = Math.cos(t),
                    sin = Math.sin(t);
                if (z)
                    pos.push(
                        ...intakeSection(x, y, w, h, t, Math.sign(z)).toArray()
                    );
                else
                    pos.push(x, y + (cos > 0 ? upperHeight : h) * cos, w * sin);
                uv.push((x + 8) / 16, t / (2 * Math.PI) + 0.5);
                if (!alpha && color === grey)
                    bellyUv.push(
                        (pos[pos.length - 3] + 8) / 16,
                        (pos[pos.length - 1] + z + 6) / 12
                    );
            }
        }
        for (let j = 1; j < stations.length; j++)
            for (let i = 0; i < segments; i++) {
                if (openCockpit && i === n / 2) continue;
                const a = (j - 1) * (segments + 1) + i,
                    b = a + segments + 1;
                indices.push(a, a + 1, b, a + 1, b + 1, b);
            }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(indices);
        g.computeVertexNormals();
        if (bellyUv.length)
            g.setAttribute('uv1', new THREE.Float32BufferAttribute(bellyUv, 2));
        const mesh = piece(g, color, [0, 0, z], parent);
        if (color === blue || color === grey)
            mesh.material = parisPaint(alpha, z ? 'duct' : 'body');
        return mesh;
    }
    /** @param {number[]} a @param {number[]} b @param {number} radius @param {number} color @param {THREE.Group} [parent] */
    function rod(a, b, radius, color, parent = airplane) {
        const start = new THREE.Vector3(...a),
            end = new THREE.Vector3(...b),
            dir = end.clone().sub(start);
        const mesh = piece(
            new THREE.CylinderGeometry(radius, radius, dir.length(), 8),
            color,
            start.lerp(end, 0.5).toArray(),
            parent
        );
        mesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            dir.normalize()
        );
    }
    /** Solid airfoil with a rounded leading edge, camber and a thin trailing edge.
     * Each row gives the span, leading edge, trailing edge and vertical offset.
     * @param {number} side @param {number} wingY */
    function mainWing(side, wingY) {
        const elevon = new THREE.Group();
        elevon.name = 'Elevon';
        elevon.position.set(alpha ? -1.4 : -4.23, wingY, 0);
        airplane.add(elevon);
        elevons.push(elevon);
        const ribs = alpha
            ? [
                  [0.42, 1.3, -2.14, 0],
                  [1.22, 0.96, -2.07, 0.03],
                  [3.25, -0.13, -1.85, -0.04],
                  [4.5, -0.83, -1.66, -0.13],
                  [4.55, -0.92, -1.58, -0.14]
              ]
            : [
                  [0.7, 1.7, -5.28, 0],
                  [1.45, 0.65, -5.24, 0.055],
                  [2.46, -0.37, -5.18, 0.04],
                  [4.85, -3.05, -4.96, 0],
                  [5.41, -3.56, -4.91, -0.035],
                  [5.45, -3.63, -4.88, -0.04]
              ];
        const chord = [0, 0.035, 0.23, 0.62, 1],
            heights = [0, 0.068, 0.12, 0.073, -0.015];
        const [u, v, w, h] = paintBounds('wing');
        for (const face of [-1, 1]) {
            const verts = [],
                uv = [],
                indices = [];
            for (const [span, le, te, dy] of ribs)
                for (const [i, t] of chord.entries()) {
                    const x = le + (te - le) * t,
                        z = side * span;
                    verts.push(
                        x,
                        wingY +
                            dy +
                            face * heights[i] * (0.23 + (le - te) * 0.11),
                        z
                    );
                    uv.push((x - u) / w, (z - v) / h);
                }
            for (let j = 1; j < ribs.length; j++)
                for (let i = 0; i < chord.length - 1; i++) {
                    const a = (j - 1) * chord.length + i,
                        b = a + chord.length;
                    const cell = [a, a + 1, b, a + 1, b + 1, b];
                    indices.push(...(face * side > 0 ? cell : cell.reverse()));
                }
            const g = new THREE.BufferGeometry();
            g.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(verts, 3)
            );
            g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            g.setIndex(indices);
            g.computeVertexNormals();
            const skin = piece(g, white);
            skin.material = parisPaint(alpha, face === 1 ? 'wing' : 'belly');
            hinge(skin, elevon);
        }
    }
    /** @param {number[][]} points @param {number} color @param {number} y @param {THREE.Group} [parent] @param {number} [thickness] */
    function plate(points, color, y, parent = airplane, thickness = 0.048) {
        const shape = new THREE.Shape(
            points.map(([x, z]) => new THREE.Vector2(x, -z))
        );
        const g = new THREE.ExtrudeGeometry(shape, {
            depth: thickness,
            bevelEnabled: false
        });
        g.rotateX(-Math.PI / 2);
        return piece(g, color, [0, y, 0], parent);
    }
    /** @param {number[][]} points @param {number} color @param {number} z @param {number} [depth] */
    function fin(points, color, z, depth = 0.03) {
        const g = new THREE.ExtrudeGeometry(
            new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))),
            { depth, bevelEnabled: false }
        );
        return piece(g, color, [0, 0, z]);
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d @param {number} color @param {THREE.Group} [parent] */
    function oval(x, y, z, w, h, d, color, parent = airplane) {
        const m = piece(
            new THREE.SphereGeometry(1, 20, 12),
            color,
            [x, y, z],
            parent
        );
        m.scale.set(w, h, d);
        return m;
    }
    if (alpha) {
        loft(
            [
                [-5.98, 1.43, 0.04, 0.05],
                [-4.8, 1.53, 0.36, 0.33],
                [-3.7, 1.57, 0.4, 0.35],
                [alphaNozzle.x, 1.6, 0.44, 0.39],
                [-2.2, 1.46, 0.62, 0.59],
                [-0.86, 1.5, 0.64, 0.76],
                ...alphaGlazing.map(([x]) => [
                    x,
                    1.4 - 0.018 * x,
                    0.68 - 0.064 * Math.max(0, x),
                    0.69 - 0.064 * Math.max(0, x)
                ]),
                [5.33, 1.28, 0.235, 0.2],
                [5.83, 1.27, 0.09, 0.075],
                [5.98, 1.3, 0.025, 0.025]
            ],
            blue,
            0,
            airplane,
            true
        );
        for (const side of [-1, 1]) {
            loft(
                [
                    [
                        alphaNozzle.x + alphaNozzle.cuff,
                        alphaNozzle.y,
                        alphaNozzle.radius,
                        alphaNozzle.radius
                    ],
                    [-2.25, 1.28, 0.26, 0.25],
                    [-1.45, 1.325, 0.35, 0.33],
                    [-0.5, 1.34, 0.36, 0.34],
                    [0.28, 1.35, 0.35, 0.335],
                    [0.85, 1.35, 0.33, 0.315],
                    [
                        alphaInlet.x,
                        alphaInlet.y,
                        alphaInlet.width,
                        alphaInlet.height
                    ]
                ],
                blue,
                side * alphaDuctOffset
            );
        }
    } else {
        loft(
            [
                [-6.74, 1.92, 0.12, 0.1],
                [-6.36, 1.91, 0.35, 0.15],
                [-6.0, 1.62, 1.03, 0.49],
                [-5.64, 1.59, 1.16, 0.58],
                [-4.25, 1.61, 1.24, 0.65],
                [-2.45, 1.6, 1.33, 0.69],
                [-0.85, 1.55, 1.3, 0.75],
                [0.2, 1.55, 1.08, 0.77],
                [0.96, 1.55, 0.85, 0.82],
                [1.38, 1.55, 0.74, 0.86],
                [1.71, 1.55, 0.7, 0.72],
                [1.77, 1.55, 0.7, 0.72],
                [1.89, 1.55, 0.69, 0.71],
                [2.26, 1.55, 0.67, 0.7],
                [2.87, 1.55, 0.64, 0.68],
                [3.42, 1.55, 0.61, 0.65],
                [3.76, 1.55, 0.59, 0.63],
                [4.08, 1.54, 0.57, 0.6],
                [4.38, 1.53, 0.55, 0.57],
                [4.74, 1.51, 0.52, 0.52],
                [5.06, 1.49, 0.48, 0.47],
                [5.23, 1.48, 0.46, 0.44],
                [5.88, 1.43, 0.37, 0.39]
            ],
            grey,
            0,
            airplane,
            true
        );
        loft(
            [
                [5.88, 1.43, 0.37, 0.39],
                [6.36, 1.39, 0.3, 0.31],
                [6.92, 1.32, 0.19, 0.19],
                [7.64, 1.23, 0.01, 0.01]
            ],
            0x777e81
        );
        for (const side of [-1, 1]) {
            loft(
                [
                    [-6.02, 1.46, 0.53, 0.5],
                    [-5.72, 1.46, 0.56, 0.53],
                    [-5.04, 1.44, 0.59, 0.57],
                    [-2.3, 1.48, 0.63, 0.6],
                    [-0.75, 1.36, 0.53, 0.49],
                    [0.48, 1.21, 0.43, 0.39],
                    [
                        rafaleInlet.x,
                        rafaleInlet.y,
                        rafaleInlet.width,
                        rafaleInlet.height
                    ]
                ],
                grey,
                side * 0.72
            );
        }
    }
    const body = alpha ? blue : grey,
        wingY = alpha ? 1.83 : 1.55;
    /** @type {THREE.Group[]} */ const elevons = [];
    /** @type {THREE.Group[]} */ const brakes = [];
    for (const side of [-1, 1]) {
        /** @param {number[][]} p */
        const mirror = (p) => p.map(([x, z]) => [x, z * side]);
        mainWing(side, wingY);
        if (alpha) {
            const corners = [
                [-3.56, 0.25],
                [-4.58, 2.18],
                [-5.29, 2.25],
                [-4.88, 0.18]
            ];
            const at = (
                /** @type {number[]} */ a,
                /** @type {number[]} */ b,
                /** @type {number} */ t
            ) => a.map((v, i) => v + (b[i] - v) * t);
            for (const [i, tint] of [0x0c82c7, 0xf6f7ed, 0xe52343].entries())
                plate(
                    mirror([
                        at(corners[0], corners[3], i / 3),
                        at(corners[1], corners[2], i / 3),
                        at(corners[1], corners[2], (i + 1) / 3),
                        at(corners[0], corners[3], (i + 1) / 3)
                    ]),
                    tint,
                    1.37
                );
        } else {
            const pivot = new THREE.Group();
            pivot.position.set(1.38, 1.96, side * 0.73);
            airplane.add(pivot);
            brakes.push(pivot);
            const canard = plate(
                mirror([
                    [2.62, 0.67],
                    [2.41, 1.16],
                    [1.28, 2.35],
                    [1.16, 2.45],
                    [1.0, 2.5],
                    [0.62, 2.5],
                    [0.86, 1.45],
                    [0.84, 0.76]
                ]).map(([x, z]) => [x - 1.38, z - side * 0.73]),
                side < 0 ? 0x236b95 : 0xb62939,
                0,
                pivot
            );
            // Sample the canard artwork in its neutral position; the UVs then
            // move with the hinged surface during flight.
            const g = canard.geometry;
            const { position, normal, uv } = g.attributes;
            canard.material = [
                parisPaint(false, 'wing'),
                parisPaint(false, 'belly'),
                canard.material
            ];
            g.clearGroups();
            for (let i = 0; i < position.count; i++) {
                uv.setXY(
                    i,
                    (position.getX(i) + pivot.position.x + 8) / 16,
                    (position.getZ(i) + pivot.position.z + 6) / 12
                );
            }
            for (let i = 0; i < normal.count; i += 3) {
                const y = normal.getY(i);
                const index = y > 0.9 ? 0 : y < -0.9 ? 1 : 2;
                const prev = g.groups[g.groups.length - 1];
                if (prev && prev.materialIndex === index) prev.count += 3;
                else g.addGroup(i, 3, index);
            }
            // The slender fixed refuelling probe follows the starboard canopy rail.
            if (side > 0) {
                rod([4.94, 1.77, 0.48], [5.54, 2.19, 0.74], 0.073, 0x646e6d);
                rod([5.54, 2.19, 0.74], [6.04, 2.3, 0.7], 0.063, 0x798486);
                rod([6.04, 2.3, 0.7], [6.3, 2.31, 0.69], 0.085, shadow);
            }
            rod(
                [-5.02, wingY - 0.02, side * 5.36],
                [-3.32, wingY + 0.01, side * 5.36],
                0.059,
                0x535f64
            );
        }
        const lipY = intake.y,
            lipZ = side * (alpha ? alphaDuctOffset : 0.72);
        const mouth = [],
            throat = [];
        for (let i = 0; i < 36; i++) {
            const t = (i * Math.PI) / 18;
            const rim = intakeSection(
                intake.x,
                lipY,
                intake.width,
                intake.height,
                t,
                side
            );
            rim.z += lipZ;
            mouth.push(rim);
            throat.push(
                new THREE.Vector3(
                    rim.x - 0.44,
                    lipY + (rim.y - lipY) * 0.76,
                    lipZ + (rim.z - lipZ) * 0.74
                )
            );
        }
        const shell = [],
            tri = [];
        for (const [i, v] of mouth.entries()) {
            shell.push(...v.toArray(), ...throat[i].toArray());
            const a = i * 2,
                b = ((i + 1) % 36) * 2;
            tri.push(a, b, a + 1, b, b + 1, a + 1);
        }
        const duct = new THREE.BufferGeometry();
        duct.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(shell, 3)
        );
        duct.setIndex(tri);
        duct.computeVertexNormals();
        piece(duct, 0x39464d);
        const back = new THREE.BufferGeometry().setFromPoints(throat);
        const faces = [];
        for (let i = 1; i < throat.length - 1; i++) faces.push(0, i, i + 1);
        back.setIndex(faces);
        back.computeVertexNormals();
        piece(back, 0x121a20);
        const rim = new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(mouth, true),
            72,
            alpha ? 0.012 : 0.016,
            6,
            true
        );
        const rimMesh = piece(rim, alpha ? white : 0xc2c5bd);
        if (alpha) {
            const colors = [],
                positions = rim.attributes.position;
            for (let i = 0; i < positions.count; i++) {
                const y = positions.getY(i);
                colors.push(
                    ...new THREE.Color(
                        y < lipY - 0.34 * intake.height
                            ? 0xcf243a
                            : y < lipY - 0.15 * intake.height
                              ? white
                              : 0x1169b4
                    ).toArray()
                );
            }
            rim.setAttribute(
                'color',
                new THREE.Float32BufferAttribute(colors, 3)
            );
            rimMesh.material = new THREE.MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.46
            });
        }
        const faceX = alpha ? alphaNozzle.x : nozzleFaceX,
            nozzleY = alpha ? alphaNozzle.y : 1.46,
            nozzleZ = alpha ? side * alphaNozzle.offset : lipZ,
            cuff = alpha ? alphaNozzle.cuff : 0.5,
            depth = cuff / 2,
            r = alpha ? alphaNozzle.radius : 0.5;
        const ring = piece(
            new THREE.CylinderGeometry(r * 0.87, r, cuff, 24, 1, true),
            metal,
            [faceX + cuff / 2, nozzleY, nozzleZ]
        );
        ring.name = 'Exhaust rim';
        ring.rotation.z = Math.PI / 2;
        const lining = piece(
            new THREE.CylinderGeometry(r * 0.86, r * 0.62, depth, 24, 1, true),
            0x403e3a,
            [faceX + depth / 2, nozzleY, nozzleZ]
        );
        lining.rotation.z = Math.PI / 2;
        const bore = piece(new THREE.CircleGeometry(r * 0.64, 24), shadow, [
            faceX + depth,
            nozzleY,
            nozzleZ
        ]);
        bore.rotation.y = -Math.PI / 2;
        // A single mesh carries the alternating overlapping exhaust petals.
        const petals = new THREE.CylinderGeometry(
            r * 0.92,
            r * 1.04,
            cuff + 0.01,
            20,
            1,
            true
        ).toNonIndexed();
        petals.rotateZ(Math.PI / 2);
        const colours = [];
        for (let k = 0; k < petals.attributes.position.count; k++) {
            const c = new THREE.Color(
                Math.floor(k / 6) % 2 ? 0x615e58 : 0x848078
            );
            colours.push(c.r, c.g, c.b);
        }
        petals.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(colours, 3)
        );
        const petalMesh = piece(petals, metal, [
            faceX + (cuff + 0.01) / 2,
            nozzleY,
            nozzleZ
        ]);
        petalMesh.material = new THREE.MeshStandardMaterial({
            vertexColors: true,
            metalness: 0.6,
            roughness: 0.48,
            side: THREE.DoubleSide
        });
        oval(
            alpha ? -1.1 : -4.26,
            wingY + (alpha ? -0.122 : 0.01),
            side * (alpha ? 4.53 : 5.43),
            0.09,
            0.037,
            0.04,
            side > 0 ? 0x3cd387 : 0xec4e37
        );
    }
    if (!alpha) {
        oval(5.36, 1.96, -0.14, 0.2, 0.14, 0.16, 0x676f6c);
        oval(5.46, 1.98, -0.14, 0.12, 0.099, 0.12, 0x394f59);
        oval(5.24, 1.94, 0.23, 0.22, 0.11, 0.13, 0xa3a59b);
    }
    if (!alpha) {
        loft(
            [
                [-7.64, 4.32, 0, 0],
                [-7.62, 4.32, 0.074, 0.093],
                [-7.55, 4.33, 0.12, 0.125],
                [-7.29, 4.33, 0.135, 0.14],
                [-6.27, 4.32, 0.13, 0.14],
                [-5.79, 4.32, 0.1, 0.13],
                [-5.73, 4.32, 0.07, 0.095],
                [-5.71, 4.32, 0, 0]
            ],
            0x818b93
        );
        loft(
            [
                [-6.81, 1.97, 0, 0],
                [-6.8, 1.97, 0.09, 0.12],
                [-6.52, 1.99, 0.17, 0.15],
                [-5.9, 2.01, 0.25, 0.17],
                [-5.25, 2.04, 0.3, 0.17]
            ],
            0x929897
        );
    }
    const rudder = new THREE.Group();
    rudder.name = 'Rudder';
    rudder.position.set(-5.87, 2.1, 0);
    rudder.userData.axis = new THREE.Vector3(-0.54, 1, 0).normalize();
    if (!alpha) airplane.add(rudder);
    const finPoints = alpha
        ? [
              [-2.81, 1.68],
              [-3.23, 1.94],
              [-4.56, 3.65],
              [-4.67, 3.71],
              [-5.22, 3.68],
              [-5.3, 3.61],
              [-4.99, 1.62],
              [-5.12, 1.48]
          ]
        : [
              [-1.85, 2.27],
              [-2.49, 2.39],
              [-3.02, 2.58],
              [-3.68, 2.87],
              [-5.9, 4.22],
              [-6.36, 4.51],
              [-6.7, 4.74],
              [-6.91, 4.8],
              [-7.12, 4.78],
              [-7.37, 4.65],
              [-7.52, 4.52],
              [-7.54, 4.36],
              [-6.4, 2.11],
              [-6.06, 1.99]
          ];
    const stabilizer = fin(finPoints, alpha ? blue : white, -0.055, 0.11);
    const tail = new THREE.Group();
    tail.name = 'Vertical stabilizer';
    airplane.add(tail);
    tail.add(stabilizer);
    if (!alpha) tail.add(rudder);
    if (!alpha) hinge(stabilizer, rudder, -0.54);
    for (const side of [-1, 1]) {
        const shape = new THREE.Shape(
            finPoints.map(([x, y]) => new THREE.Vector2(x, y))
        );
        const g = new THREE.ShapeGeometry(shape),
            p = g.attributes.position,
            uv = [];
        // Shear the display stripes with the swept fin.
        for (let i = 0; i < p.count; i++)
            uv.push(
                (p.getX(i) + 8 + (alpha ? 0 : 0.26 * (p.getY(i) - 1) + 0.05)) /
                    8,
                p.getY(i) / 6
            );
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        const face = piece(g, white, [0, 0, side * 0.061]);
        face.material = parisPaint(alpha, 'fin', alpha ? 1 : side);
        if (!alpha) hinge(face, rudder, -0.54);
    }
    if (alpha) airplane.add(athosNumber(number));
    const seats = alpha
        ? [
              [3.0, 1.51, 1.21],
              [0.91, 1.69, 1.17]
          ]
        : [[3.59, 1.96, 1.48]];
    for (const [x, y, l] of seats) {
        oval(x, y + 0.02, 0, l, 0.16, 0.465, 0x24333c, canopy);
        const seat = piece(
            new THREE.BoxGeometry(0.32, 0.47, 0.36),
            0x363e3e,
            [x - 0.31, y + 0.16, 0],
            canopy
        );
        seat.rotation.z = 0.14;
        oval(x - 0.18, y + 0.26, 0, 0.21, 0.23, 0.18, 0x505751, canopy);
        oval(x - 0.19, y + 0.45, 0, 0.147, 0.165, 0.144, 0xc0c6b8, canopy);
        oval(x - 0.1, y + 0.465, 0, 0.083, 0.073, 0.135, 0x263542, canopy);
        oval(x - 0.065, y + 0.38, 0, 0.075, 0.062, 0.088, 0x6a726a, canopy);
        oval(x + l * 0.62, y + 0.17, 0, 0.26, 0.14, 0.31, 0x303b40, canopy);
        for (const side of [-1, 1])
            rod(
                [x - 0.25, y + 0.28, side * 0.13],
                [x - 0.08, y + 0.03, side * 0.11],
                0.03,
                0xa5a18e,
                canopy
            );
    }
    // A continuous glazing shell follows the sill, with a raised rear cockpit
    // on the trainer. The bows and rails use the same section coordinates.
    const glazing = [],
        faces = [],
        segments = 20;
    /** Both the hoops and the glass follow the rake of the windscreen.
     * @param {number} row @param {number} t */
    function glassPoint(row, t) {
        const [x, y, w, h] = windows[row];
        const rise = h * Math.sin(t);
        const rake = alpha
            ? -0.28
            : THREE.MathUtils.clamp((x - 3.45) * 0.48, -0.32, 0.32);
        return new THREE.Vector3(x + rise * rake, y + rise, w * Math.cos(t));
    }
    for (let row = 0; row < windows.length; row++) {
        for (let i = 0; i <= segments; i++)
            glazing.push(
                ...glassPoint(row, (i * Math.PI) / segments).toArray()
            );
    }
    for (let j = 1; j < windows.length; j++)
        for (let i = 0; i < segments; i++) {
            const a = (j - 1) * (segments + 1) + i,
                b = a + segments + 1;
            faces.push(a, b, a + 1, a + 1, b, b + 1);
        }
    const glass = new THREE.BufferGeometry();
    glass.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(glazing, 3)
    );
    glass.setIndex(faces);
    glass.computeVertexNormals();
    const glazingMesh = piece(glass, shadow, [0, 0, 0], canopy);
    glazingMesh.name = 'Canopy glazing';
    glazingMesh.material = new THREE.MeshPhysicalMaterial({
        color: 0x7697a5,
        roughness: 0.16,
        metalness: 0.12,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        clearcoat: 1,
        side: THREE.DoubleSide
    });
    glazingMesh.material.forceSinglePass = true;
    for (const i of alpha ? [4, 8] : [4, 7]) {
        const arc = [];
        for (let j = 0; j <= 16; j++) {
            const t = (j * Math.PI) / 16;
            arc.push(glassPoint(i, t));
        }
        piece(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(arc),
                18,
                alpha ? 0.021 : 0.023,
                6,
                false
            ),
            alpha ? 0xe0e0d9 : 0x4a5355,
            [0, 0, 0],
            canopy
        );
    }
    for (const side of [-1, 1]) {
        const rail = windows.map(
            ([x, y, w]) => new THREE.Vector3(x, y, side * w)
        );
        piece(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(rail),
                36,
                alpha ? 0.023 : 0.025,
                6,
                false
            ),
            alpha ? 0xf2f1e9 : 0x445159,
            [0, 0, 0],
            canopy
        );
    }
    const gearLegs = [];
    for (const [x, z, r] of [
        [alpha ? 2.8 : 3.3, 0, 0.3],
        [-1.8, -1.2, 0.39],
        [-1.8, 1.2, 0.39]
    ]) {
        const leg = new THREE.Group();
        leg.position.set(x, 1.1, z);
        leg.userData.side = Math.sign(z);
        gear.add(leg);
        gearLegs.push(leg);
        piece(
            new THREE.CylinderGeometry(0.065, 0.08, 1.5 - r, 10),
            metal,
            [0, (-1.5 + r) / 2, 0],
            leg
        );
        rod([-0.02, -0.05, 0], [0.27, -0.48, 0.06], 0.055, 0xb8bec0, leg);
        rod([0.27, -0.48, 0.06], [0, r - 1.6, 0], 0.042, metal, leg);
        const tire = piece(
            new THREE.CylinderGeometry(r, r, 0.21, 16),
            shadow,
            [0, r - 1.6, 0],
            leg
        );
        tire.rotation.x = Math.PI / 2;
        const hub = piece(
            new THREE.CylinderGeometry(r * 0.49, r * 0.49, 0.218, 16),
            metal,
            [0, r - 1.6, 0],
            leg
        );
        hub.rotation.x = Math.PI / 2;
        piece(
            new THREE.BoxGeometry(0.8, 0.045, 0.36),
            body,
            [0, -0.12, 0.18],
            leg
        );
    }
    const flame = new THREE.Group();
    airplane.add(flame);
    flame.visible = false;
    const animatePlume = alpha
        ? undefined
        : createJetAfterburner(
              flame,
              [
                  new THREE.Vector3(nozzleFaceX, 1.46, -0.72),
                  new THREE.Vector3(nozzleFaceX, 1.46, 0.72)
              ],
              0.78
          );
    airplane.userData.jetParts = {
        gear,
        gearLegs,
        elevons,
        brakes: [],
        canards: brakes,
        rudder: alpha ? undefined : rudder,
        canopy,
        flame,
        animatePlume
    };
    return { airplane, gear, propeller };
}
