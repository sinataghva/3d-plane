import { arc, surface } from './loft.js';
import { splitSurface } from './hingedSurface.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { miragePaint, paintColor } from './miragePaint.js';

// Local metres, +X forward. Each section describes x, centre height,
// half-width and the upper/lower radii. The curved spine meets the canopy.
const sections = [
    [-5.58, 1.54, 0.65, 0.64, 0.64],
    [-5.15, 1.53, 0.72, 0.69, 0.69],
    [-4.3, 1.5, 0.78, 0.75, 0.72],
    [-3, 1.47, 0.79, 0.79, 0.73],
    [-1.65, 1.43, 0.78, 0.81, 0.72],
    [0, 1.4, 0.74, 0.81, 0.68],
    [1.6, 1.37, 0.67, 0.82, 0.65],
    [2.75, 1.35, 0.61, 0.86, 0.62],
    [3.45, 1.33, 0.59, 0.91, 0.6],
    [3.85, 1.31, 0.58, 0.96, 0.58],
    [4.25, 1.29, 0.57, 0.97, 0.56],
    [4.56, 1.27, 0.56, 0.91, 0.54],
    [4.82, 1.25, 0.55, 0.81, 0.52],
    [5.55, 1.2, 0.51, 0.5, 0.48],
    [6.08, 1.16, 0.45, 0.43, 0.42],
    [6.58, 1.12, 0.36, 0.35, 0.34],
    [7.09, 1.07, 0.25, 0.24, 0.24],
    [7.57, 1.03, 0.128, 0.125, 0.125],
    [7.99, 0.99, 0.002, 0.002, 0.002]
];
const firstGlass = 8,
    lastGlass = 13;
const tau = Math.PI * 2;
const ink = 0x253440,
    alloy = 0x9ca9af,
    slate = 0x647c8b;
const nozzleY = 1.54;
export const mirageFlamePosition = new T.Vector3(-6.36, nozzleY, 0);

/** @typedef {number[]} Point */
/** @param {Point} p */
const vec = (p) => new T.Vector3(p[0], p[1], p[2]);

/** @param {T.Group} airplane @param {boolean} parked */
function mirageParts(airplane, parked) {
    const solid = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.54,
        metalness: 0.16
    });
    /** @type {Map<T.Group,Map<T.Material,T.BufferGeometry[]>>} */
    const batches = new Map();
    /** Bake stationary details together in the coordinate frame of each hinge.
     * @param {T.BufferGeometry} geometry @param {T.Material|number} finish @param {T.Group} [parent] */
    function add(geometry, finish, parent = airplane) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        if (g !== geometry) geometry.dispose();
        const mat = typeof finish === 'number' ? solid : finish;
        if (typeof finish === 'number' || parked) {
            const p = g.getAttribute('position'),
                colors = new Float32Array(p.count * 3);
            const color = new T.Color();
            for (let i = 0; i < p.count; i++) {
                color.setHex(
                    typeof finish === 'number'
                        ? finish
                        : paintColor(p.getX(i), p.getY(i), p.getZ(i))
                );
                color.toArray(colors, i * 3);
            }
            g.setAttribute('color', new T.BufferAttribute(colors, 3));
        }
        if (parent !== airplane)
            g.translate(
                -parent.position.x,
                -parent.position.y,
                -parent.position.z
            );
        if (!batches.has(parent)) batches.set(parent, new Map());
        const bucket = batches.get(parent);
        if (!bucket?.has(mat)) bucket?.set(mat, []);
        bucket?.get(mat)?.push(g);
    }
    /** @param {string} name @param {Point} [origin] @param {T.Group} [root] */
    function group(name, origin = [0, 0, 0], root = airplane) {
        const g = new T.Group();
        g.name = name;
        g.position.copy(vec(origin));
        root.add(g);
        return g;
    }
    /** @param {Point} a @param {Point} b @param {number} radius @param {number} tint @param {T.Group} [parent] @param {number} [endRadius] @param {number} [n] */
    function rod(
        a,
        b,
        radius,
        tint,
        parent = airplane,
        endRadius = radius,
        n = parked ? 5 : 10
    ) {
        const dir = vec(b).sub(vec(a));
        const g = new T.CylinderGeometry(endRadius, radius, dir.length(), n);
        g.applyQuaternion(
            new T.Quaternion().setFromUnitVectors(
                new T.Vector3(0, 1, 0),
                dir.normalize()
            )
        );
        g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        add(g, tint, parent);
    }
    /** @param {number[][]} feet */
    function addGear(feet) {
        const gear = group('Landing gear');
        const gearLegs = feet.map(([x, z]) => {
            const leg = group('Gear leg', [x, 1, z], gear),
                side = Math.sign(z);
            leg.userData.side = side;
            const r = side ? 0.34 : 0.235,
                y = r - 0.5,
                w = side ? 0.215 : 0.155;
            rod([x + 0.12, 0.97, z], [x, y, z], 0.055, alloy, leg);
            rod(
                [x - 0.03, 0.42, z],
                [x + 0.31, 0.98, z - side * 0.27],
                0.034,
                slate,
                leg
            );
            rod(
                [x, y, z - w / 2],
                [x, y, z + w / 2],
                r,
                0x20252c,
                leg,
                r,
                parked ? 8 : 24
            );
            rod(
                [x, y, z - w * 0.52],
                [x, y, z + w * 0.52],
                r * 0.55,
                alloy,
                leg,
                r * 0.55,
                parked ? 8 : 16
            );
            if (!parked) {
                rod(
                    [x, y, z - w * 0.54],
                    [x, y, z + w * 0.54],
                    r * 0.21,
                    ink,
                    leg
                );
                rod(
                    [x + 0.04, 0.2, z],
                    [x + 0.12, 0.91, z],
                    0.081,
                    0xcdd1cf,
                    leg
                );
                if (side)
                    add(
                        new T.BoxGeometry(0.45, 0.75, 0.046)
                            .rotateZ(0.13)
                            .translate(x + 0.15, 0.59, z + side * 0.13),
                        0xb8c4cb,
                        leg
                    );
                else
                    rod(
                        [x + 0.02, 0.16, z],
                        [x + 0.18, 0.31, z],
                        0.022,
                        ink,
                        leg
                    );
            }
            return leg;
        });
        return { gear, gearLegs };
    }
    function finish() {
        for (const [parent, materials] of batches)
            for (const [material, parts] of materials) {
                const geo = mergeGeometries(parts);
                if (!geo) throw new Error('Invalid Mirage geometry');
                parts.forEach((g) => g.dispose());
                const mesh = new T.Mesh(geo, material);
                mesh.name = material.name || parent.name + ' details';
                mesh.castShadow = !material.transparent;
                if (material.transparent) mesh.renderOrder = 2;
                parent.add(mesh);
            }
    }
    return { add, group, rod, addGear, finish };
}

/** @param {number[][]} feet */
export function mirageLandingGear(feet) {
    const parts = mirageParts(new T.Group(), false);
    const { gear } = parts.addGear(feet);
    parts.finish();
    return gear.removeFromParent();
}

/** Build the player and a low-polygon version for the instanced apron fleet.
 * @param {T.Group} airplane @param {number[][]} feet @param {boolean} parked */
export function mirageExterior(airplane, feet, parked) {
    const paint = miragePaint(parked);
    const resolution = parked ? 12 : 40;
    const { add, group, rod, addGear, finish } = mirageParts(airplane, parked);
    /** @param {Point} pos @param {Point} scale @param {number} tint @param {T.Group} parent */
    function oval(pos, scale, tint, parent) {
        const g = new T.SphereGeometry(1, 12, 8);
        g.scale(scale[0], scale[1], scale[2]).translate(pos[0], pos[1], pos[2]);
        add(g, tint, parent);
    }
    // The canopy and the forward fuselage share a sill. Lower the skin under
    // the transparent segment so the seat is visible from either side.
    /** @param {Point} s @param {number} angle */
    function hull(s, angle) {
        const [x, cy, width, up, down] = s;
        const h = Math.sin(angle),
            z = width * Math.cos(angle);
        const normalRise =
            Math.min(0.62, up) * h +
            (up - Math.min(0.62, up)) * Math.max(0, h) ** 4;
        return [
            x,
            cy + (h < 0 ? down * h : normalRise),
            z,
            (x + 6) / 14,
            (angle + Math.PI / 2) / tau
        ];
    }
    const rim = Math.PI / 5;
    const glazing = sections.slice(firstGlass, lastGlass + 1);
    const bodyRows = parked
        ? sections.filter((_, i) => ![1, 4, 6, 9, 11, 15, 17].includes(i))
        : sections;
    add(
        surface(
            bodyRows.map((s) =>
                arc(resolution, (t) => {
                    const p = hull(s, t * tau - Math.PI / 2);
                    if (
                        s[0] > glazing[0][0] &&
                        s[0] < glazing[glazing.length - 1][0]
                    )
                        p[1] = Math.min(p[1], hull(s, rim)[1]);
                    return p;
                })
            )
        ),
        paint.body
    );
    const canopy = group('Single-seat cockpit');
    /** @param {Point} s @param {number} t */
    function windowPoint(s, t) {
        const angle = rim + t * (Math.PI - 2 * rim);
        const p = hull(s, angle);
        // Stand proud of the rear spine and windscreen join.
        p[1] += 0.014;
        return p;
    }
    const windowRows = glazing.map((s) =>
        arc(parked ? 6 : 20, (t) => windowPoint(s, t))
    );
    add(surface(windowRows), parked ? 0x35505d : paint.glass, canopy);
    if (!parked) {
        const floor = glazing.map((s, i) =>
            arc(12, (t) => {
                const p = windowPoint(s, t);
                if (i && i < glazing.length - 1) p[1] = hull(s, rim)[1] + 0.012;
                else p[1] -= 0.007;
                return p;
            })
        );
        add(surface(floor), 0x192430, canopy);
        /** @param {Point[]} points @param {number} width @param {number} tint */
        function frame(points, width, tint) {
            const path = new T.CatmullRomCurve3(points.map(vec));
            add(new T.TubeGeometry(path, 16, width, 6, false), tint, canopy);
        }
        for (const i of [0, 4, 5])
            frame(windowRows[i], i === 4 ? 0.034 : 0.025, slate);
        for (const t of [0, 1])
            frame(
                glazing.map((s) => windowPoint(s, t)),
                0.028,
                slate
            );
        add(
            new T.BoxGeometry(0.18, 0.32, 0.37)
                .rotateZ(0.15)
                .translate(3.91, 1.92, 0),
            ink,
            canopy
        );
        add(
            new T.BoxGeometry(0.105, 0.105, 0.235).translate(3.925, 2.087, 0),
            0x374453,
            canopy
        );
        oval([4.1, 1.79, 0], [0.165, 0.17, 0.225], 0x4b5842, canopy);
        for (const side of [-1, 1]) {
            const z = 0.102 * side;
            frame(
                [
                    [4.025, 1.916, z],
                    [4.11, 1.936, z],
                    [4.215, 1.88, z],
                    [4.26, 1.72, z]
                ],
                0.016,
                0xb5b69d
            );
            rod(
                [4.11, 1.79, 0.19 * side],
                [4.3, 1.7, 0.21 * side],
                0.053,
                0x515b46,
                canopy
            );
            rod(
                [4.113, 2.011, 0.115 * side],
                [4.113, 2.011, 0.135 * side],
                0.045,
                slate,
                canopy
            );
        }
        oval([4.13, 2.035, 0], [0.134, 0.151, 0.13], 0xcbd1d1, canopy);
        oval([4.205, 2.045, 0], [0.089, 0.067, 0.126], 0x17263a, canopy);
        oval([4.25, 1.985, 0], [0.06, 0.061, 0.078], 0x465459, canopy);
        frame(
            [
                [4.285, 1.986, 0],
                [4.32, 1.916, 0.03],
                [4.31, 1.77, 0.07]
            ],
            0.018,
            0x27352e
        );
        add(
            new T.BoxGeometry(0.34, 0.17, 0.48)
                .rotateZ(-0.24)
                .translate(4.99, 1.72, 0),
            ink,
            canopy
        );
    }
    // The fixed probe on the starboard shoulder is deliberately asymmetric.
    rod([5.5, 1.56, 0.33], [6.28, 2.09, 0.5], 0.047, ink, canopy);
    rod([6.28, 2.09, 0.5], [6.58, 2.09, 0.51], 0.044, ink, canopy);
    if (!parked)
        rod([6.56, 2.09, 0.51], [6.66, 2.09, 0.51], 0.039, alloy, canopy);

    const rudder = group('Rudder', [-4.72, 2.35, 0]);
    const sweep = -0.26;
    rudder.userData.axis = new T.Vector3(sweep, 1, 0).normalize();
    /** @param {T.BufferGeometry} g @param {T.Material|number} finish */
    function addFin(g, finish) {
        if (parked) {
            add(g, finish);
            return;
        }
        const [fixed, moving] = splitSurface(g, rudder, sweep);
        if (fixed.attributes.position.count) add(fixed, finish);
        if (moving.attributes.position.count) add(moving, finish, rudder);
    }
    const elevons = [],
        brakes = [];
    for (const side of [-1, 1]) {
        const sideIndex = side < 0 ? 0 : 1;
        const wingPaint = paint.wings[sideIndex];
        // D-shaped intake with a dark recessed front and a rolled lip.
        const mouth = [3.52, 1.24, 0.62, 0.53, 0.51];
        /** @param {Point} row */
        function intake([x, y, z, w, h]) {
            return arc(parked ? 6 : 20, (t) => {
                const a = (t - 0.5) * Math.PI;
                const zz = z + w * Math.cos(a),
                    yy = y + h * Math.sin(a);
                return [x, yy, side * zz, (x + 2) / 5.6, t];
            });
        }
        const ducts = [
            [-2, 1.32, 0.54, 0.22, 0.4],
            [-0.72, 1.28, 0.56, 0.48, 0.48],
            [1.15, 1.24, 0.56, 0.65, 0.53],
            [2.76, 1.24, 0.59, 0.62, 0.55],
            mouth
        ];
        add(surface(ducts.map(intake), side < 0), paint.ducts[sideIndex]);
        const lip = intake([3.53, 1.24, 0.62, 0.47, 0.46]);
        const back = intake([3.2, 1.24, 0.62, 0.47, 0.46]);
        add(surface([intake(mouth), lip]), slate);
        add(surface([lip, back]), ink);
        add(
            surface([back, back.map((p) => [p[0], p[1], side * 0.59])]),
            0x0e1923
        );
        add(
            new T.BoxGeometry(0.46, 0.98, 0.052).translate(
                3.33,
                1.24,
                0.607 * side
            ),
            slate
        );
        rod(
            [3.25, 1.24, 0.64 * side],
            [3.89, 1.24, 0.64 * side],
            0.22,
            0x495967,
            airplane,
            0.013
        );
        add(
            surface([
                [
                    [2.35, 1.46, side * 1.1],
                    [3.19, 1.46, side * 1.03]
                ],
                [
                    [2.44, 1.47, side * 1.48],
                    [2.63, 1.47, side * 1.48]
                ]
            ]),
            slate
        );
        // Cambered leading edge, clipped tips and a separate hinged trailing edge.
        const hinge = -3.45;
        const wing = [
            [0.45, 2.86, -4.55],
            [1.11, 2.12, -4.4],
            [1.65, 1.23, -4.37],
            [2.8, -0.46, -4.33],
            [4.36, -2.81, -4.26],
            [4.565, -3.16, -4.22]
        ];
        const elevon = group('Elevon', [hinge, 1, 0]);
        elevons.push(elevon);
        /** @param {Point[]} rows @param {boolean} movable @param {T.Group} parent */
        function panel(rows, movable, parent) {
            const halves = [1, -1].map((sign) =>
                rows.map(([z, le, te]) => {
                    const thick = 0.13 - 0.021 * z;
                    const chord = le - hinge;
                    const path = movable
                        ? [
                              [te, 0.012],
                              [hinge, thick * 0.6]
                          ]
                        : [
                              [hinge, thick * 0.6],
                              [hinge + chord * 0.66, thick],
                              [le - chord * 0.12, thick * 0.6],
                              [le, 0.007]
                          ];
                    return path.map(([x, dy]) => [
                        x,
                        1 + sign * dy,
                        z * side,
                        (x + 5) / 8,
                        (5 + sign * z) / 10
                    ]);
                })
            );
            halves.forEach((r, i) =>
                add(surface(r, (i === 0) === side < 0), wingPaint, parent)
            );
            for (const end of [0, rows.length - 1])
                add(surface(halves.map((r) => r[end])), slate, parent);
            for (const edge of [0, halves[0][0].length - 1])
                add(
                    surface(halves.map((r) => r.map((s) => s[edge]))),
                    slate,
                    parent
                );
        }
        panel(wing, false, airplane);
        panel(wing.slice(0, 2), true, airplane);
        panel(wing.slice(1), true, elevon);
        const brake = group('Airbrake', [0.02, 1.1, 1.45 * side]);
        brakes.push(brake);
        const flap = [
            [
                [-0.81, 1.106, 1.25],
                [0.02, 1.103, 1.25]
            ],
            [
                [-0.76, 1.102, 1.66],
                [-0.12, 1.1, 1.66]
            ]
        ];
        add(
            surface(
                flap.map((row) =>
                    row.map(([x, y, z]) => [
                        x,
                        y,
                        z * side,
                        (x + 5) / 8,
                        (5 + z) / 10
                    ])
                ),
                side < 0
            ),
            wingPaint,
            brake
        );
        if (!parked) {
            add(
                surface(
                    flap.map((row) =>
                        row.map(([x, y, z]) => [x, y - 0.012, z * side])
                    )
                ),
                0x8f3431,
                brake
            );
            oval(
                [-3.23, 1, 4.51 * side],
                [0.087, 0.04, 0.055],
                side > 0 ? 0x34af87 : 0xda4841,
                airplane
            );
        }
        // A long, low dorsal fillet flows into the swept leading edge of the fin.
        const fin = [
            [1.96, -5.39, 0.52, 0.16],
            [2.22, -5.41, -0.17, 0.14],
            [2.34, -5.43, -1.08, 0.132],
            [2.55, -5.47, -1.74, 0.12],
            [2.82, -5.51, -2.22, 0.108],
            [4.13, -5.71, -4.03, 0.06],
            [4.62, -5.78, -4.74, 0.045],
            [4.7, -5.7, -4.89, 0.012]
        ];
        const finSide = fin.map(([y, a, b, w]) =>
            [0, 0.23, 0.68, 1].map((t, i) => {
                const x = a + (b - a) * t;
                return [
                    x,
                    y,
                    side * w * [0.1, 0.85, 1, 0.08][i],
                    (x + 6) / 7,
                    (y - 1.9) / 3
                ];
            })
        );
        addFin(
            surface(finSide, side > 0),
            side > 0 ? paint.fin : paint.finLeft
        );
        if (side > 0) {
            /** @param {Point[]} points */
            const close = (points) =>
                addFin(
                    surface([points, points.map(([x, y, z]) => [x, y, -z])]),
                    slate
                );
            close(finSide[finSide.length - 1]);
            for (const i of [0, 3]) close(finSide.map((row) => row[i]));
        }
        if (parked) {
            // Simplified fin flash. Leave individual aircraft codes off the fleet.
            for (const [i, tint] of [0xc43435, 0xf9faf4, 0x174887].entries()) {
                const stripe = [
                    [-5.03, 4, 0.07],
                    [-3.91, 2.57, 0.125]
                ].map(([x, y, z]) =>
                    [0, 1].map((j) => [x + (i + j) * 0.074, y, side * z])
                );
                add(surface(stripe), tint);
            }
            // Opaque insignia remain visible when baked into the fleet vertex colours.
            for (const [r, color, i] of [
                [0.222, 0xcf4239, 0],
                [0.15, 0xecece5, 1],
                [0.085, 0x235790, 2]
            ]) {
                add(
                    new T.CircleGeometry(r, 12)
                        .rotateX(-Math.PI / 2)
                        .translate(-2.65, 1.077 + i * 0.004, side * 2.86),
                    color
                );
                add(
                    new T.CircleGeometry(r, 12).translate(
                        -4.81,
                        1.56,
                        side * (0.763 + i * 0.004)
                    ),
                    color
                );
            }
        }
    }
    rod([-5.83, 4.06, 0], [-3.92, 4.06, 0], 0.104, slate, airplane, 0.076);
    rod([-5.98, 2.29, 0], [-4.71, 2.29, 0], 0.095, slate, airplane, 0.16);
    // Recessed interior, overlapping petal colours and a rolled metal rim.
    const rings = [
        [-5.54, 0.655],
        [-5.74, 0.657],
        [-5.81, 0.645],
        [-6.33, 0.54],
        [-6.35, 0.53],
        [-6.35, 0.478],
        [-5.73, 0.4],
        [-5.69, 0.001]
    ];
    const segments = parked ? 12 : 32;
    const rims = rings.map(([x, r]) =>
        arc(segments, (t) => [
            x,
            nozzleY + r * Math.sin(t * tau),
            r * Math.cos(t * tau)
        ])
    );
    for (let i = 1; i < rims.length; i++) {
        const band = [rims[i - 1], rims[i]];
        if (i === 3 && !parked) {
            for (let j = 0; j < segments; j++)
                add(
                    surface(
                        band.map((r) => r.slice(j, j + 2)),
                        true
                    ),
                    j % 2 ? 0x655f5a : 0x817c75
                );
        } else
            add(
                surface(band, true),
                [0, alloy, slate, 0x635f5c, 0xa5987e, ink, 0x2b2729, 0x090d10][
                    i
                ]
            );
    }
    const { gear, gearLegs } = addGear(feet);
    finish();
    return { canopy, gear, gearLegs, elevons, brakes, rudder };
}
