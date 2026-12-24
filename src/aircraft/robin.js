import * as THREE from 'three';
import { exhibitBuilder } from './exhibitGeometry.js';
import { loft, fuselage, airfoil, hinge, rod } from './robinGeometry.js';
import { createRobinPanel } from './robinPanel.js';

const mainGearX = -0.16;
const ivory = 0xf3ebd8,
    blue = 0x16496d,
    red = 0xc74832,
    rubber = 0x24292a,
    alloy = 0x999e98;
const hull = [
    [-3.61, 0.57, 0.65, 0.045],
    [-3.34, 0.49, 0.73, 0.11],
    [-2.65, 0.39, 0.86, 0.23],
    [-1.68, 0.22, 0.93, 0.41],
    [-0.88, 0.12, 0.91, 0.57],
    [0.05, 0.1, 0.9, 0.625],
    [0.76, 0.13, 0.9, 0.62],
    [1.24, 0.19, 1.0, 0.585],
    [1.53, 0.27, 1.01, 0.555],
    [2.26, 0.36, 0.95, 0.5],
    [2.65, 0.4, 0.91, 0.435],
    [2.84, 0.49, 0.85, 0.32],
    [2.86, 0.52, 0.82, 0.29]
];
// Sections of the sliding canopy [longitudinal position, sill, crown, half width].
const glazing = [
    [-1.42, 0.84, 0.96, 0.4],
    [-1.1, 0.85, 1.25, 0.51],
    [-0.68, 0.86, 1.54, 0.56],
    [-0.18, 0.87, 1.65, 0.59],
    [0.35, 0.88, 1.67, 0.59],
    [0.62, 0.9, 1.62, 0.575],
    [0.92, 0.92, 1.48, 0.55],
    [1.24, 0.96, 1.2, 0.5],
    [1.4, 0.98, 1.01, 0.47]
];
/** @param {number[]} station @param {number} angle */
function arch([x, base, top, w], angle) {
    return [
        x,
        base + (top - base) * Math.max(0, Math.sin(angle)) ** 0.81,
        w * Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.84
    ];
}
/** @param {number[][]} points @param {number} width */
function fin(points, width) {
    const shape = new THREE.Shape(
        points.map(([x, y]) => new THREE.Vector2(x, y))
    );
    return new THREE.ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: false
    }).translate(0, 0, -width / 2);
}
/** @param {number} color */
const finish = (color) =>
    new THREE.MeshPhongMaterial({
        color,
        shininess: 42,
        side: THREE.DoubleSide
    });
/** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {string} name */
function part(geometry, material, name) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    return mesh;
}

/** Interpolate a cross section at a given longitudinal position.
 * @param {number[][]} rows @param {number} x */
function sectionAt(rows, x) {
    const j = rows.findIndex((row) => row[0] >= x);
    if (j <= 0) return rows[j === 0 ? 0 : rows.length - 1];
    const a = rows[j - 1],
        b = rows[j],
        t = (x - a[0]) / (b[0] - a[0]);
    return a.map((v, k) => THREE.MathUtils.lerp(v, b[k], t));
}

// The upper skin opens at the canopy sills. This also keeps the coaming
// and instruments clear of the exterior skin when seen from the left seat.
function cabinHull() {
    const sections = [];
    const xs = [...new Set([...hull, ...glazing].map((r) => r[0]))].sort(
        (a, b) => a - b
    );
    for (const x of xs) {
        const [, bottom, top, width] = sectionAt(hull, x);
        const [, base, , rim] = sectionAt(glazing, x);
        const opening =
            THREE.MathUtils.smoothstep(x, -1.68, -1.42) *
            (1 - THREE.MathUtils.smoothstep(x, 1.4, 1.53));
        const points = [];
        for (let i = 0; i <= 32; i++) {
            const angle = (i * Math.PI) / 16,
                c = Math.cos(angle),
                s = Math.sin(angle);
            const y =
                (bottom + top) / 2 +
                ((top - bottom) / 2) * Math.sign(c) * Math.abs(c) ** 0.74;
            const z = width * Math.abs(s) ** 0.74;
            const lip = opening * THREE.MathUtils.smoothstep(c, 0.18, 1);
            points.push([
                x,
                y + (base - top) * lip,
                (i <= 16 ? 1 : -1) * (z + (rim - z) * lip)
            ]);
        }
        sections.push(points);
    }
    return loft(sections, false);
}

function buildBody() {
    const builder = exhibitBuilder();
    builder.add(cabinHull(), ivory);
    // Flat decks close the ends of the cockpit opening under the windshield and aft fairing.
    for (const rows of [
        [
            [-1.68, 0.928, 0.01],
            [-1.42, 0.84, 0.4],
            [-1.1, 0.85, 0.51]
        ],
        [
            [0.93, 0.921, 0.55],
            [1.24, 0.96, 0.5],
            [1.4, 0.98, 0.47],
            [1.53, 1.01, 0.01]
        ]
    ]) {
        builder.add(
            loft(
                rows.map(([x, y, w]) => [
                    [x, y, w],
                    [x, y - 0.025, w],
                    [x, y - 0.025, -w],
                    [x, y, -w]
                ])
            ),
            ivory
        );
    }
    // Fuselage stripes follow the same cross sections as the skin.
    for (const side of [-1, 1]) {
        for (const [lower, upper, color] of [
            [0.013, 0.16, blue],
            [-0.11, -0.064, red]
        ]) {
            const rings = hull.map(([x, b, t, w]) => {
                const points = [];
                for (const k of [lower, upper]) {
                    const cos = k + 0.15 * Math.max(0, -x - 1);
                    const y =
                        (b + t) / 2 +
                        ((t - b) / 2) * Math.sign(cos) * Math.abs(cos) ** 0.74;
                    const z = w * (1 - cos * cos) ** 0.37;
                    points.push([x, y, side * (z + 0.004)]);
                }
                return points;
            });
            // A two-point section makes a ribbon; emit each quad once.
            const positions = [];
            for (let i = 1; i < rings.length; i++)
                positions.push(
                    ...rings[i - 1][0],
                    ...rings[i][0],
                    ...rings[i][1],
                    ...rings[i - 1][0],
                    ...rings[i][1],
                    ...rings[i - 1][1]
                );
            const g = new THREE.BufferGeometry();
            g.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(positions, 3)
            );
            g.computeVertexNormals();
            builder.add(g, color);
        }
        // Recessed cooling inlets flank the spinner on the sloped nose face.
        builder.oval(
            [2.833, 0.758, side * 0.259],
            [0.038, 0.064, 0.125],
            rubber
        );
        builder.oval(
            [2.844, 0.759, side * 0.262],
            [0.035, 0.04, 0.098],
            0x121c20
        );
        for (let i = 0; i < 3; i++)
            builder.add(
                rod(
                    [1.54 + i * 0.085, 0.44, side * 0.508],
                    [1.49 + i * 0.085, 0.57, side * 0.545],
                    0.014
                ),
                rubber
            );
    }
    builder.add(rod([1.57, 0.3, -0.31], [1.39, 0.16, -0.37], 0.042), 0x554b41);
    // The aft fairing meets the rear edge of the canopy.
    builder.add(
        fuselage([
            [-2.85, 0.64, 0.76, 0.14],
            [-2.19, 0.67, 0.95, 0.29],
            [-1.5, 0.75, 1.15, 0.42],
            [-1.1, 0.83, 1.25, 0.51]
        ]),
        ivory
    );
    builder.add(
        fin(
            [
                [-1.99, 0.79],
                [-2.43, 0.99],
                [-2.94, 1.67],
                [-3.05, 1.72],
                [-3.25, 1.71],
                [-3.05, 0.73]
            ],
            0.092
        ),
        ivory
    );
    builder.add(
        fin(
            [
                [-2.82, 1.5],
                [-3.02, 1.7],
                [-3.24, 1.69],
                [-3.21, 1.55]
            ],
            0.095
        ),
        red
    );
    for (const s of [-1, 1]) {
        builder.add(
            rod([-0.02, 0.34, s * 0.48], [mainGearX, -0.205, s * 1.29], 0.057),
            alloy
        );
        builder.oval([mainGearX, -0.29, s * 1.29], [0.21, 0.21, 0.091], rubber);
        builder.oval(
            [mainGearX, -0.29, s * 1.29],
            [0.098, 0.098, 0.097],
            alloy
        );
        builder.oval([-0.18, -0.204, s * 1.29], [0.383, 0.167, 0.126], ivory);
        builder.oval([-0.18, -0.2, s * 1.29], [0.357, 0.037, 0.13], blue);
    }
    builder.add(rod([1.96, 0.44, 0], [1.89, -0.21, 0], 0.044), alloy);
    builder.oval([1.91, -0.325, 0], [0.175, 0.175, 0.064], rubber);
    builder.oval([1.91, -0.245, 0], [0.3, 0.135, 0.099], ivory);
    builder.oval([1.91, -0.231, 0], [0.266, 0.034, 0.101], blue);
    return builder;
}

/** Apply original club lettering to the curved rear fuselage.
 * @param {THREE.Group} airplane */
function addTitles(airplane) {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 144;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#153f5d';
    ctx.font = 'italic 750 72px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('OPEN SKIES', 384, 80);
    ctx.fillStyle = '#9e4234';
    ctx.font = '600 28px system-ui';
    ctx.fillText('S A I N T - C Y R', 384, 123);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
        const v = [],
            uv = [],
            indices = [];
        for (let i = 0; i <= 16; i++) {
            const t = i / 16,
                x = -2.68 + t * 1.36;
            const [, bot, top, width] = sectionAt(hull, x);
            for (const h of [0.22, 0.86]) {
                const z = width * (1 - h ** (2 / 0.74)) ** 0.37;
                v.push(
                    x,
                    (bot + top) / 2 + ((top - bot) * h) / 2,
                    side * (z + 0.012)
                );
                uv.push(side > 0 ? t : 1 - t, h === 0.22 ? 0 : 1);
            }
            if (i) {
                const n = i * 2;
                indices.push(n - 2, n - 1, n, n - 1, n + 1, n);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(indices);
        const title = new THREE.Mesh(g, material);
        title.userData.originalSkin = true;
        airplane.add(title);
    }
}

/** @param {boolean} [parked] */
export function createRobin(parked = false) {
    const airplane = new THREE.Group(),
        body = buildBody();
    airplane.pivot = new THREE.Vector3(0, 0.5, 0);
    airplane.userData.mainGearX = mainGearX;
    airplane.userData.chaseReference = [-0.45, 0.728];
    airplane.name = 'Robin DR400/140B Dauphin 4';
    const white = finish(ivory),
        trim = finish(blue);
    const surface = new THREE.Group();
    airplane.add(surface);
    /** @type {Record<string,THREE.Group>} */
    const moving = {};
    const breakSpan = 2.64,
        angle = Math.tan(THREE.MathUtils.degToRad(14));
    /** @param {number} z */
    const station = (z) => [
        z,
        0.31 + Math.max(0, z - breakSpan) * angle,
        0.99 - Math.max(0, z - breakSpan) * 0.285,
        -0.72 + Math.max(0, z - breakSpan) * 0.135,
        0.19 - Math.max(0, z - breakSpan) * 0.038
    ];
    for (const side of [-1, 1]) {
        const hand = side < 0 ? 'left' : 'right';
        for (const [start, end, role] of [
            [0.29, 0.62, 'root'],
            [0.62, breakSpan, 'Flap'],
            [breakSpan, 4.24, 'Aileron']
        ]) {
            const a = station(Number(start)),
                b = station(Number(end));
            if (role === 'root') {
                body.add(airfoil([a, b], side), ivory);
                continue;
            }
            const cut = role === 'Flap' ? 0.735 : 0.75;
            body.add(airfoil([a, b], side, 0, cut - 0.003), ivory);
            const g = airfoil([a, b], side, cut + 0.003, 1);
            const panel = part(g, white, hand + role);
            const bearing = (/** @type {number[]} */ v) => [
                THREE.MathUtils.lerp(v[2], v[3], cut),
                v[1],
                side * v[0]
            ];
            moving[hand + role] = hinge(
                surface,
                panel,
                .../** @type {[number[],number[]]} */ (
                    side > 0
                        ? [bearing(a), bearing(b)]
                        : [bearing(b), bearing(a)]
                )
            );
        }
        // Red and blue flashes wrap around the outer airfoil, ahead of the hinge.
        for (const [a, b, color] of [
            [3.86, 3.9, blue],
            [3.96, 4.24, red]
        ]) {
            const stations = [station(a), station(b)].map(
                ([z, y, le, te, h]) => [
                    z,
                    y + 0.0008,
                    le + 0.0015,
                    te,
                    h + 0.006
                ]
            );
            body.add(airfoil(stations, side, 0, 0.745), color);
        }
        const outer = station(4.24);
        body.add(
            airfoil(
                [
                    outer,
                    [4.31, outer[1] + 0.018, 0.44, -0.45, 0.095],
                    [4.36, outer[1] + 0.025, 0.32, -0.32, 0.045]
                ],
                side
            ),
            red
        );
        body.oval(
            [0.01, outer[1] + 0.01, side * 4.344],
            [0.083, 0.029, 0.026],
            side < 0 ? 0xc93530 : 0x357c62
        );
    }
    const tail = exhibitBuilder();
    for (const s of [-1, 1]) {
        tail.add(
            airfoil(
                [
                    [0.075, 0.73, -2.62, -3.48, 0.09],
                    [1.39, 0.735, -2.82, -3.59, 0.07]
                ],
                s
            ),
            ivory
        );
        tail.add(
            airfoil(
                [
                    [1.39, 0.735, -2.82, -3.59, 0.07],
                    [1.6, 0.736, -2.89, -3.55, 0.045]
                ],
                s
            ),
            red
        );
    }
    moving.stabilator = hinge(
        surface,
        tail.finish('stabilator'),
        [-2.92, 0.73, 0],
        [-2.92, 0.73, 1]
    );
    const rudder = part(
        fin(
            [
                [-3.067, 0.736],
                [-3.267, 1.708],
                [-3.48, 1.68],
                [-3.62, 0.78],
                [-3.55, 0.68]
            ],
            0.067
        ),
        trim,
        'rudder'
    );
    moving.rudder = hinge(
        surface,
        rudder,
        [-3.066, 0.73, 0],
        [-3.265, 1.71, 0]
    );
    const bladeMaterial = finish(rubber);
    bladeMaterial.transparent = !parked;
    airplane.userData.bladeMaterial = bladeMaterial;
    const propeller = new THREE.Group();
    propeller.position.set(2.94, 0.681, 0);
    for (const side of [-1, 1]) {
        const blade = loft(
            [
                [0.08, 0.044, -0.01],
                [0.23, 0.079, -0.012],
                [0.52, 0.083, 0.01],
                [0.81, 0.06, 0.044],
                [0.89, 0.025, 0.055]
            ].map(([r, w, sweep]) => [
                [-0.022, side * r, side * (sweep - w)],
                [0.018, side * r, side * (sweep - w * 0.35)],
                [0.016, side * r, side * (sweep + w)],
                [-0.012, side * r, side * (sweep + w * 0.2)]
            ])
        );
        const prop = part(blade, bladeMaterial, 'Propeller blade');
        propeller.add(prop);
    }
    body.add(
        fuselage(
            [
                [2.89, 0.49, 0.872, 0.191],
                [2.99, 0.49, 0.872, 0.191],
                [3.1, 0.52, 0.842, 0.165],
                [3.24, 0.61, 0.752, 0.071],
                [3.3, 0.677, 0.685, 0.005]
            ],
            0.98
        ),
        red
    );
    airplane.add(propeller);
    const canopyRings = glazing.map((row) =>
        Array.from({ length: 25 }, (_, i) => arch(row, (i * Math.PI) / 24))
    );
    const pane = part(
        loft(canopyRings),
        new THREE.MeshPhongMaterial({
            color: parked ? 0x495f67 : 0x8db7c7,
            specular: 0xffffff,
            shininess: 95,
            transparent: !parked,
            opacity: parked ? 1 : 0.38,
            depthWrite: parked,
            side: THREE.FrontSide
        }),
        'Sliding canopy'
    );
    // Keep the glazing open at the sill for the cockpit interior.
    const gi = /** @type {THREE.BufferAttribute} */ (pane.geometry.getIndex()),
        open = [];
    for (let i = 0; i < glazing.length - 1; i++)
        for (let j = 0; j < 24; j++) {
            const face = (i * 25 + j) * 6;
            for (let k = 0; k < 6; k++) open.push(gi.getX(face + k));
        }
    pane.geometry.setIndex(open.reverse());
    pane.geometry.computeVertexNormals();
    pane.castShadow = false;
    airplane.add(pane);
    for (const row of [glazing[1], glazing[5], glazing[glazing.length - 1]]) {
        for (let i = 0; i < 16; i++)
            body.add(
                rod(
                    arch(row, (i * Math.PI) / 16),
                    arch(row, ((i + 1) * Math.PI) / 16),
                    0.017
                ),
                ivory
            );
    }
    for (const s of [-1, 1]) {
        for (let i = 1; i < glazing.length; i++)
            body.add(
                rod(
                    arch(glazing[i - 1], s > 0 ? 0 : Math.PI),
                    arch(glazing[i], s > 0 ? 0 : Math.PI),
                    0.019
                ),
                blue
            );
    }
    // An opaque aft canopy crown and narrow centre rail frame the glazing.
    const crown = glazing
        .slice(0, 4)
        .map((row) =>
            Array.from({ length: 11 }, (_, i) => arch(row, 0.92 + i * 0.13))
        );
    body.add(loft(crown), ivory);
    for (let i = 3; i < 5; i++)
        body.add(
            rod(
                arch(glazing[i], Math.PI / 2),
                arch(glazing[i + 1], Math.PI / 2),
                0.012
            ),
            ivory
        );
    const solid = body.finish('Airframe');
    airplane.add(solid);
    airplane.userData.propeller = propeller;
    solid.userData.originalSkin = pane.userData.originalSkin = true;
    airplane.userData.controlSurfaces = moving;
    if (!parked) {
        const interior = exhibitBuilder();
        interior.box([-0.05, 0.56, 0], [1.75, 0.065, 0.97], 0x384346);
        for (const row of glazing.slice(1, -2)) {
            for (const sign of [-1, 1])
                interior.add(
                    rod(
                        [row[0], row[1], sign * row[3]],
                        [row[0], 0.55, sign * 0.46],
                        0.014
                    ),
                    0x6a7372
                );
        }
        for (const s of [-1, 1]) {
            for (const x of [0.01, -0.67]) {
                interior.oval(
                    [x, 0.88, s * 0.29],
                    [0.243, 0.075, 0.208],
                    0x48575a
                );
                interior.oval(
                    [x - 0.2, 1.038, s * 0.29],
                    [0.085, 0.225, 0.206],
                    0x435356
                );
                interior.oval(
                    [x - 0.22, 1.245, s * 0.29],
                    [0.075, 0.08, 0.134],
                    0x39464a
                );
            }
        }
        interior.box([0.975, 0.91, 0], [0.14, 0.39, 1.125], 0x353c3e);
        interior.oval([0.985, 1.106, 0], [0.16, 0.032, 0.577], rubber);
        interior.add(
            rod([0.39, 0.81, -0.29], [0.3, 0.994, -0.29], 0.016),
            alloy
        );
        interior.oval([0.3, 0.99, -0.29], [0.036, 0.06, 0.027], rubber);
        const cabin = interior.finish('Four-seat cabin');
        cabin.userData.originalSkin = true;
        airplane.add(cabin);
        const panel = new THREE.Group();
        airplane.add(panel);
        airplane.userData.instrumentPanel = panel;
        airplane.userData.updatePanel = createRobinPanel(panel);
        addTitles(airplane);
        const pilot = exhibitBuilder();
        pilot.oval([0.015, 1.08, -0.275], [0.14, 0.2, 0.153], 0x526378);
        pilot.oval([0.045, 1.335, -0.275], [0.111, 0.143, 0.097], 0xcb997d);
        pilot.oval([0.022, 1.398, -0.275], [0.119, 0.1, 0.103], 0x413b36);
        for (const ear of [-1, 1]) {
            pilot.oval(
                [0.021, 1.352, -0.275 + ear * 0.1],
                [0.054, 0.058, 0.022],
                rubber
            );
            pilot.add(
                rod(
                    [0.04, 1.145, -0.275 + ear * 0.11],
                    [0.23, 0.99, -0.275 + ear * 0.047],
                    0.039
                ),
                0x526378
            );
        }
        const occupant = pilot.finish('Pilot');
        occupant.userData.originalSkin = true;
        airplane.add(occupant);
        airplane.userData.pilot = occupant;
        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(0.89, 56),
            new THREE.MeshBasicMaterial({
                color: 0x777e81,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.105,
                depthWrite: false
            })
        );
        disc.rotation.y = Math.PI / 2;
        disc.renderOrder = 3;
        disc.position.copy(propeller.position);
        disc.visible = false;
        airplane.add(disc);
        airplane.userData.propDisc = disc;
    }
    airplane.userData.glazing = pane;
    airplane.userData.cockpitPosition = [0.03, 1.48, -0.275];
    airplane.userData.cockpitLookDown = 1.35;
    return { airplane, propeller };
}
