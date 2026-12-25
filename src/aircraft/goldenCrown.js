import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    createGoldenCrownSerial,
    goldenCrownSerial
} from './goldenCrownSerial.js';
import { createGoldenCrownNumber } from './goldenCrownNumber.js';
import { goldenCrownPaint } from './goldenCrownPaint.js';
import { createPhantomCrew } from './phantomCrew.js';
import { arc, surface } from './loft.js';
import { splitSurface } from './hingedSurface.js';

// F-5E, T.O. 1F-5E-1, §1. Overall length 48 ft 2 in including pitot,
// 26 ft 8 in across the bare rails. Metres, +X forward, +Y up, +Z starboard.
// X, centre, half beam, rise, depth. The ridge grows out of the aft body
// and runs continuously into the single-seat hood.
const stations = [
    [-6.15, 1.56, 0.674, 0.418, 0.388],
    [-5.74, 1.56, 0.694, 0.46, 0.428],
    [-5.2, 1.57, 0.72, 0.5, 0.47],
    [-4.5, 1.58, 0.745, 0.54, 0.517],
    [-3.6, 1.59, 0.786, 0.6, 0.58],
    [-2.65, 1.6, 0.84, 0.64, 0.615],
    [-1.76, 1.6, 0.78, 0.71, 0.63],
    [-0.65, 1.6, 0.685, 0.82, 0.635],
    [0.46, 1.6, 0.623, 0.958, 0.636],
    [1.26, 1.6, 0.584, 1.06, 0.63],
    [1.66, 1.6, 0.558, 1.083, 0.616],
    [1.87, 1.6, 0.55, 1.091, 0.605],
    [2.14, 1.6, 0.541, 1.082, 0.597],
    [2.5, 1.6, 0.532, 1.038, 0.59],
    [2.76, 1.59, 0.525, 0.966, 0.572],
    [3.02, 1.58, 0.516, 0.841, 0.55],
    [3.31, 1.557, 0.504, 0.665, 0.514],
    [3.565, 1.53, 0.498, 0.494, 0.47],
    [4.29, 1.51, 0.474, 0.451, 0.439],
    [4.9, 1.47, 0.443, 0.393, 0.373],
    [5.43, 1.428, 0.389, 0.335, 0.3],
    [5.92, 1.395, 0.323, 0.269, 0.245],
    [6.45, 1.37, 0.181, 0.17, 0.157],
    [7.01, 1.345, 0.035, 0.04, 0.035],
    [7.31, 1.34, 0.017, 0.014, 0.014]
];
const tau = 2 * Math.PI,
    ink = 0x202c33,
    alloy = 0xb0b9bb,
    slate = 0x667077,
    green = 0x005939,
    white = 0xfaf9f2;
const hoodStart = 10,
    hoodEnd = 17;
const hood = stations.slice(hoodStart, hoodEnd + 1);
const sillAngle = Math.PI / 4;
/** @param {number[]} s @param {number} a @param {number} side */
function hull([x, y, w, up, down], a, side) {
    // Round the foot of the windscreen into the nose. The skin, glass
    // and hoop all take their positions from this station.
    if (a > 0) {
        const edge = 1 - Math.abs(Math.cos(2 * a));
        const forward = T.MathUtils.smoothstep(
            x,
            hood[4][0],
            stations[hoodEnd][0]
        );
        if (x <= stations[hoodEnd][0]) x -= 0.49 * forward * edge;
        if (x === hood[0][0]) x += 0.07 * edge;
    }
    const t = Math.sin(a),
        round = Math.min(up, 0.606);
    // Flatten the aft upper/lower skin around the side-by-side engines.
    const blend = T.MathUtils.smoothstep(-x, 1.4, 5.6);
    const h = T.MathUtils.lerp(t, Math.sign(t) * Math.abs(t) ** 0.68, blend);
    const z = Math.cos(a);
    return [
        x,
        y + (t < 0 ? down * h : round * h + (up - round) * t ** 4),
        side *
            w *
            T.MathUtils.lerp(z, Math.sign(z) * Math.abs(z) ** 0.68, blend),
        (x + 7) / 15,
        a / Math.PI + 0.5
    ];
}

/** @param {T.Group} airplane */
function tigerParts(airplane) {
    const details = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.48,
        metalness: 0.18
    });
    /** @param {T.BufferGeometry} geometry @param {T.Material} mat @param {T.Group} [parent] */
    function add(geometry, mat, parent = airplane) {
        const m = new T.Mesh(geometry, mat);
        m.castShadow = !mat.transparent;
        m.receiveShadow = true;
        parent.add(m);
        return m;
    }
    /** @param {T.BufferGeometry} geometry @param {number} tint @param {T.Group} [parent] @param {T.Material} [mat] */
    function solid(geometry, tint, parent = airplane, mat = details) {
        const colors = new Float32Array(geometry.attributes.position.count * 3);
        const color = new T.Color(tint);
        for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
        geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
        return add(geometry, mat, parent);
    }
    /** @param {number[]} a @param {number[]} b @param {number} r @param {number} tint @param {T.Group} [parent] @param {number} [end] @param {number} [n] */
    function rod(a, b, r, tint, parent = airplane, end = r, n = 10) {
        const from = new T.Vector3().fromArray(a),
            to = new T.Vector3().fromArray(b);
        const dir = to.clone().sub(from);
        const g = new T.CylinderGeometry(end, r, dir.length(), n);
        g.applyQuaternion(
            new T.Quaternion().setFromUnitVectors(
                new T.Vector3(0, 1, 0),
                dir.normalize()
            )
        );
        g.translate(...from.lerp(to, 0.5).toArray());
        solid(g, tint, parent);
    }
    return { details, add, solid, rod };
}

/** The apron uses the same legs without instantiating the display team. */
export function createTigerGear(parts = tigerParts(new T.Group())) {
    const { solid, rod } = parts;
    const gear = new T.Group();
    gear.name = 'Landing gear';
    for (const [x, z] of [
        [3.46, 0],
        [-1.696, -1.905],
        [-1.696, 1.905]
    ]) {
        const r = z ? 0.313 : 0.218,
            w = z ? 0.19 : 0.132,
            s = Math.sign(z) || 1;
        const leg = z - s * (w * 0.5 + 0.035);
        rod([x + 0.15, 1.4, leg], [x + 0.035, 0.67, leg], 0.062, alloy, gear);
        rod([x + 0.035, 0.69, leg], [x, r, leg], 0.04, slate, gear);
        rod(
            [x - 0.47, 1.36, z - s * 0.26],
            [x + 0.035, 0.61, leg],
            0.029,
            alloy,
            gear
        );
        rod([x + 0.13, 1.24, leg], [x - 0.23, 1.02, leg], 0.029, slate, gear);
        rod([x, r, leg], [x, r, z], 0.05, ink, gear);
        solid(
            new T.TorusGeometry(r - w * 0.51, w * 0.51, 10, 24).translate(
                x,
                r,
                z
            ),
            0x1e2224,
            gear
        );
        for (const side of [-1, 1]) {
            rod(
                [x, r, z],
                [x, r, z + side * w * 0.43],
                r * 0.54,
                alloy,
                gear,
                r * 0.54,
                20
            );
            rod(
                [x, r, z + side * w * 0.43],
                [x, r, z + side * w * 0.45],
                r * 0.399,
                slate,
                gear,
                r * 0.399,
                16
            );
            rod(
                [x, r, z + side * w * 0.45],
                [x, r, z + side * w * 0.49],
                r * 0.21,
                alloy,
                gear
            );
        }
        solid(
            new T.BoxGeometry(z ? 0.49 : 0.54, z ? 0.71 : 0.48, 0.034)
                .rotateZ(0.125)
                .translate(x - 0.058, 1.055, leg - s * 0.105),
            white,
            gear
        );
        for (const y of [0.84, 1.18])
            rod(
                [x - 0.174, y, leg],
                [x + 0.105, y, leg - s * 0.095],
                0.023,
                slate,
                gear
            );
    }
    return gear;
}

/** Golden Crown leader. The display shares materials and geometry across
 * the team and gives each aircraft its own hinges and bilingual decals. */
export function createGoldenCrown() {
    const airplane = new T.Group();
    airplane.name = 'F-5E Tiger II · Golden Crown';
    airplane.pivot = new T.Vector3(0, 1.64, 0);
    const paint = goldenCrownPaint(airplane);
    const parts = tigerParts(airplane);
    const { details, add, solid, rod } = parts;
    const metal = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.43,
        metalness: 0.54
    });
    const lamps = new T.MeshBasicMaterial({ vertexColors: true });
    const gear = createTigerGear(parts);
    airplane.add(gear);
    /** @param {number[][]} points @param {number} r @param {number} color */
    function frame(points, r, color) {
        const curve = new T.CatmullRomCurve3(
            points.map((p) => new T.Vector3().fromArray(p))
        );
        solid(new T.TubeGeometry(curve, 18, r, 6, false), color);
    }
    /** @param {string} name @param {number} x @param {number} y */
    function hinge(name, x, y) {
        const group = new T.Group();
        group.position.set(x, y, 0);
        group.name = name;
        group.userData.f5Control = true;
        airplane.add(group);
        return group;
    }
    /** @param {T.BufferGeometry} g @param {T.Material} mat @param {T.Group} joint @param {number} [sweep] */
    function hinged(g, mat, joint, sweep = 0) {
        const [fixed, moving] = splitSurface(g, joint, sweep);
        add(fixed, mat);
        add(
            moving.translate(-joint.position.x, -joint.position.y, 0),
            mat,
            joint
        );
    }

    // Use the wing plan projection across the lower fuselage and intake
    // fairings too. Split the indices after computing normals so the paint
    // boundary never produces a crease in the skin.
    /** @param {T.BufferGeometry} skin @param {T.Material} finish */
    function paintLowerSkin(skin, finish) {
        const { position } = skin.attributes;
        /** @type {number[]} */
        const upper = [];
        /** @type {number[]} */
        const lower = [];
        if (!skin.index) throw Error('Expected an indexed F-5 loft');
        const index = skin.index.array;
        // A loft cell contains two triangles. Keep each complete cell
        // on one map, including the curved corners of the inlet lip.
        for (let i = 0; i < index.length; i += 6) {
            const a = index[i],
                d = index[i + 4];
            const x = (position.getX(a) + position.getX(d)) / 2;
            const y = (position.getY(a) + position.getY(d)) / 2;
            const underside = x < 1.26 && y < 1.395;
            (underside ? lower : upper).push(...index.subarray(i, i + 6));
        }
        const belly = skin.clone().setIndex(lower);
        for (let i = 0; i < position.count; i++)
            belly.attributes.uv.setXY(
                i,
                (position.getX(i) + 7) / 9,
                0.5 - Math.abs(position.getZ(i)) / 8.5
            );
        add(belly, paint.wings);
        return add(skin.setIndex(upper), finish);
    }

    for (const side of [-1, 1]) {
        const rows = stations.map((s) =>
            arc(24, (t) => hull(s, Math.PI * (t - 0.5), side))
        );
        // At station column 18 the body meets the 45-degree canopy sill.
        const upper = paintLowerSkin(
            surface(
                rows,
                side > 0,
                (i, j) => i > hoodStart && i <= hoodEnd && j > 18
            ),
            paint.body
        );
        // Two filler markings lie to port of the spine. Match the tangent
        // of the loft at each centre so the rings stay flush on the taper.
        if (side < 0) {
            const probe = new T.Raycaster();
            for (const x of [0.18, -0.62]) {
                probe.set(new T.Vector3(x, 3, -0.19), new T.Vector3(0, -1, 0));
                const hit = probe.intersectObject(upper, false)[0];
                if (!hit?.face) continue;
                const normal = hit.face.normal.clone();
                if (normal.y < 0) normal.negate();
                const rotation = new T.Quaternion().setFromUnitVectors(
                    new T.Vector3(0, 0, 1),
                    normal
                );
                const centre = hit.point.clone().addScaledVector(normal, 0.006);
                for (const [inner, outer, tint] of [
                    [0, 0.045, 0x9e1829],
                    [0.045, 0.069, white]
                ]) {
                    solid(
                        new T.RingGeometry(inner, outer, 20)
                            .applyQuaternion(rotation)
                            .translate(...centre.toArray()),
                        tint
                    );
                }
            }
        }
    }
    rod([7.2, 1.34, 0], [7.65, 1.34, 0], 0.017, slate, airplane, 0.008);
    rod([7.22, 1.34, 0], [7.32, 1.34, 0], 0.019, alloy);
    const windows = hood.map((s) =>
        arc(20, (t) => {
            const p = hull(s, sillAngle + t * (Math.PI - 2 * sillAngle), 1);
            p[1] += 0.008;
            return p;
        })
    );
    const glass = new T.MeshPhysicalMaterial({
        color: 0x91afba,
        roughness: 0.15,
        metalness: 0.06,
        clearcoat: 1,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: T.DoubleSide
    });
    glass.forceSinglePass = true;
    add(surface(windows), glass).name = 'Canopy glazing';
    solid(
        surface(
            windows.map((row) =>
                row.map(([x, , z]) => [x, row[0][1] + 0.006, z])
            )
        ),
        0x172129
    );
    // The cockpit liner follows the sloped forward coaming and aft bulkhead.
    // Keep the exterior paint out of the visible cockpit opening.
    for (const [end, inside] of [
        [0, 1],
        [7, 6]
    ]) {
        const rim = windows[end],
            next = windows[inside];
        solid(
            surface([
                rim.map(([x, y, z]) => [x, y - 0.003, z]),
                next.map(([x, , z]) => [x, next[0][1] + 0.015, z])
            ]),
            ink
        );
    }
    for (const i of [0, 4, 7])
        frame(windows[i], i === 4 ? 0.029 : 0.021, i === 4 ? green : ink);
    for (const i of [0, 20])
        frame(
            windows.map((row) => row[i]),
            0.025,
            green
        );
    const pilot = createPhantomCrew();
    pilot.name = 'Golden Crown pilot';
    pilot.position.set(2.04, 2.46, 0);
    pilot.castShadow = true;
    airplane.add(pilot);
    solid(
        new T.BoxGeometry(0.185, 0.39, 0.39)
            .rotateZ(0.155)
            .translate(1.8, 2.265, 0),
        ink
    );
    solid(
        new T.BoxGeometry(0.37, 0.15, 0.436)
            .rotateZ(-0.15)
            .translate(2.81, 2.113, 0),
        ink
    );
    solid(
        new T.SphereGeometry(1, 16, 10)
            .scale(0.275, 0.089, 0.215)
            .rotateZ(-0.28)
            .translate(2.953, 2.105, 0),
        0x283336
    );
    for (const s of [-1, 1]) {
        rod([2.79, 2.2, s * 0.087], [2.9, 2.37, s * 0.087], 0.012, ink);
        rod([2.19, 2.118, s * 0.18], [2.46, 2.147, s * 0.118], 0.05, 0x59644b);
        rod([2.45, 2.145, s * 0.118], [2.53, 2.15, s * 0.094], 0.046, ink);
    }
    // Fin thickness tapers toward the cap. A swept hinge keeps the white
    // number field on the fixed part of the fin.
    const rudder = hinge('Rudder', -5.96, 2);
    for (const s of [-1, 1]) {
        const finRows = [
            [1.97, -6.29, -3.04, 0.073],
            [2.17, -6.25, -3.43, 0.071],
            [2.29, -6.22, -3.69, 0.064],
            [2.48, -6.18, -3.89, 0.058],
            [3.79, -5.91, -4.88, 0.038],
            [4.04, -5.86, -5.08, 0.029],
            [4.066, -5.85, -5.12, 0.001]
        ];
        const fin = surface(
            finRows.map(([y, back, front, w]) =>
                arc(14, (t) => {
                    const x = back + t * (front - back);
                    return [
                        x,
                        y,
                        s * w * Math.sin(t * Math.PI) ** 0.45,
                        (x + 6.6) / 3.6,
                        (y - 1.8) / 2.6
                    ];
                })
            )
        );
        hinged(fin, paint.fin, rudder, 0.15);

        // Rounded rectangular intake. The lip rolls inward into a recessed
        // duct before the shadowed throat, clear of the white fuselage.
        const inlet = [
            [0.95, 0.736, 0.12, 0.246],
            [1.32, 0.745, 0.15, 0.298],
            [1.48, 0.745, 0.161, 0.323],
            [1.515, 0.745, 0.184, 0.35],
            [1.455, 0.745, 0.195, 0.365],
            [1.14, 0.745, 0.213, 0.38],
            [0.58, 0.735, 0.245, 0.411],
            [-0.52, 0.715, 0.26, 0.45],
            [-1.85, 0.67, 0.237, 0.471],
            [-2.93, 0.61, 0.228, 0.427],
            [-3.82, 0.52, 0.22, 0.345],
            [-4.22, 0.51, 0.18, 0.28]
        ];
        const duct = inlet.map(([x, z, w, h]) =>
            arc(24, (t) => {
                const a = t * tau,
                    sy = Math.sin(a),
                    sz = Math.cos(a);
                const y = 1.605 + h * Math.sign(sy) * Math.abs(sy) ** 0.55;
                // The splitter meets the fuselage ahead of the outer lip.
                const lateral = Math.sign(sz) * Math.abs(sz) ** 0.55;
                const lip =
                    x - 0.206 * lateral * T.MathUtils.smoothstep(x, 0.62, 1.32);
                return [
                    lip,
                    y,
                    s * (z + w * lateral),
                    (lip + 5) / 7,
                    (y - 1) / 1.4
                ];
            })
        );
        paintLowerSkin(surface(duct.slice(3)), paint.ducts[s < 0 ? 0 : 1]);
        solid(surface(duct.slice(2, 4)), 0xd7d8d1);
        solid(surface(duct.slice(0, 3)), 0x394147);
        solid(
            surface([duct[0], duct[0].map(() => [0.9, 1.605, s * 0.735])]),
            0x09131a
        );
        // Main wings and all-moving tailplanes. The leading radius is
        // rounded, the trailing edge sharp. Use independent UVs underneath.
        for (const tail of [false, true]) {
            const sections = tail
                ? [
                      [0.46, -4.25, -6.03, 0.078],
                      [0.73, -4.45, -6.01, 0.069],
                      [2.135, -5.39, -5.86, 0.029],
                      [2.15, -5.405, -5.84, 0.002]
                  ]
                : [
                      [0.54, 0.58, -3.01, 0.105],
                      [0.94, 1.025, -2.94, 0.1],
                      [1.015, 0.97, -2.925, 0.098],
                      [1.295, 0.51, -2.9, 0.094],
                      [1.48, -0.365, -2.885, 0.086],
                      [2.12, -0.765, -2.82, 0.073],
                      [3.3, -1.51, -2.69, 0.051],
                      [4.012, -1.96, -2.62, 0.032]
                  ];
            const y = tail ? 1.52 : 1.425;
            const pivot = tail
                ? hinge('Stabilator ' + s, -5.25, y)
                : hinge('Aileron ' + s, -2.22, y);
            if (!tail) {
                // The navigation lenses move with the outer trailing edge.
                const light = solid(
                    new T.SphereGeometry(1, 12, 8)
                        .scale(0.061, 0.039, 0.061)
                        .translate(-2.468 - pivot.position.x, 0, s * 3.566),
                    s < 0 ? 0xb81b23 : 0x009b8c,
                    pivot
                );
                light.name = 'Wingtip light ' + s;
            }
            for (const up of [-1, 1]) {
                const rows = sections.map(([z, le, te, h]) =>
                    arc(14, (t) => {
                        const f = 0.5 - 0.5 * Math.cos(Math.PI * t),
                            x = le + (te - le) * f;
                        const rise = h * 2.6 * Math.sqrt(f) * (1 - f);
                        return [
                            x,
                            y + up * rise,
                            s * z,
                            (x + 7) / 9,
                            0.5 + (up * z) / 8.5
                        ];
                    })
                );
                if (tail)
                    add(
                        surface(rows).translate(5.25, -y, 0),
                        paint.wings,
                        pivot
                    );
                else {
                    add(surface(rows.slice(0, 6)), paint.wings);
                    hinged(surface(rows.slice(5)), paint.wings, pivot);
                }
            }
        }
        // Empty tip launch rails have a long forward overhang and short
        // stepped aft shoe. Their outboard edge sets the 8.13 m span.
        const rail = [
            [-3.015, 0.028, 0.041],
            [-2.96, 0.048, 0.055],
            [-2.68, 0.056, 0.055],
            [-2.6, 0.084, 0.071],
            [-1.97, 0.084, 0.071],
            [-1.87, 0.078, 0.059],
            [-0.78, 0.078, 0.059],
            [-0.49, 0.046, 0.045],
            [-0.31, 0.028, 0.038]
        ];
        const sections = rail.map(([x, w, h]) =>
            arc(12, (t) => {
                const a = t * tau;
                const y = Math.sin(a),
                    z = Math.cos(a);
                return [
                    x,
                    1.425 + h * Math.sign(y) * Math.abs(y) ** 0.52,
                    s * (4.065 - w + w * Math.sign(z) * Math.abs(z) ** 0.52)
                ];
            })
        );
        // The white lower face sits inside the green rail flanges.
        solid(
            surface(sections, false, (_, j) => j > 7 && j <= 11),
            green
        );
        solid(surface(sections.map((row) => row.slice(7, 12))), white);
        for (const i of [0, rail.length - 1]) {
            const [x, w] = rail[i];
            solid(
                surface([
                    sections[i],
                    sections[i].map(() => [x, 1.425, s * (4.065 - w)])
                ]),
                green
            );
        }
        solid(
            new T.SphereGeometry(1, 10, 6)
                .scale(0.06, 0.025, 0.014)
                .translate(-1.89, 1.434, s * 4.052),
            s < 0 ? 0xff261e : 0x35ff83,
            airplane,
            lamps
        );

        // Twin J85s. The annular rim turns back into the nozzle, with a
        // recessed dark core and alternating petals around the exit.
        const rings = [
            [-6.148, 0.336],
            [-6.18, 0.336],
            [-6.59, 0.316],
            [-6.64, 0.314],
            [-6.67, 0.303],
            [-7.017, 0.265],
            [-7.03, 0.26],
            [-7.03, 0.237],
            [-6.66, 0.202],
            [-6.61, 0.176],
            [-6.5, 0]
        ];
        const barrel = rings.map(([x, r]) =>
            arc(32, (t) => [
                x,
                1.56 + Math.sin(t * tau) * r,
                s * 0.335 + Math.cos(t * tau) * r
            ])
        );
        const finishes = [
            0,
            slate,
            alloy,
            0x767875,
            0x404446,
            0x797470,
            0x424547,
            0x9a9286,
            0x342f2c,
            0x514b45,
            0x0e1115
        ];
        for (let i = 1; i < barrel.length; i++) {
            const strip = barrel.slice(i - 1, i + 1);
            if (i === 5 || i === 8) {
                for (let j = 0; j < 32; j++)
                    solid(
                        surface(strip.map((row) => row.slice(j, j + 2))),
                        j % 2 ? finishes[i] : i === 5 ? 0x565654 : 0x252327,
                        airplane,
                        metal
                    );
            } else solid(surface(strip), finishes[i], airplane, metal);
        }
        if (typeof document !== 'undefined') {
            const number = add(
                new T.PlaneGeometry(0.61, 0.96),
                createGoldenCrownNumber(1, s)
            );
            number.position.set(-5.312, 2.87, s * 0.061);
            if (s < 0) number.rotation.y = Math.PI;
            number.userData.displayNumber = s;
            // Match the exact hull stations, including their curvature. A
            // flat rectangle clips through the aft taper at grazing angles.
            const rows = stations.slice(1, 5).map((station) =>
                arc(5, (i) => {
                    const [x, y, z] = hull(station, (i * 5 * Math.PI) / 24, s);
                    return [
                        x,
                        y,
                        z + s * 0.005,
                        0.5 + (s * (x + 4.55)) / 0.815,
                        0.5 + (y - 1.752) / 0.2
                    ];
                })
            );
            const serial = add(surface(rows), createGoldenCrownSerial(1, s));
            serial.name = goldenCrownSerial(1, s);
            serial.userData.displaySerial = s;
        }
    }
    // Retracted arresting hook in the white channel between the stabilators.
    const hook = arc(10, (t) => [-3.54 - 1.49 * t, 0.995 + 0.081 * t, 0]);
    for (let i = 0; i < hook.length - 1; i++)
        rod(
            hook[i],
            hook[i + 1],
            0.029,
            i % 2 ? white : ink,
            airplane,
            0.029,
            6
        );
    rod(hook[10], [-4.97, 1.038, 0], 0.04, ink);

    // The white tail fairing bridges the gap above the two exhausts.
    const fairing = [
        [-5.59, 1.9, 0.12, 0.14],
        [-6.15, 1.853, 0.154, 0.141],
        [-6.64, 1.812, 0.15, 0.129],
        [-6.675, 1.81, 0.151, 0.13],
        [-6.726, 1.808, 0.145, 0.124],
        [-6.73, 1.808, 0.128, 0.109],
        [-6.728, 1.808, 0, 0]
    ].map(([x, y, w, h]) =>
        arc(16, (t) => [x, y + h * Math.sin(t * tau), w * Math.cos(t * tau)])
    );
    solid(surface(fairing.slice(0, 3)), white);
    solid(surface(fairing.slice(2, 4)), slate, airplane, metal);
    solid(surface(fairing.slice(3, 5)), white);
    solid(surface(fairing.slice(4, 6)), ink);
    solid(surface(fairing.slice(5)), alloy, airplane, metal);

    // Close the aft skin around the engine barrels.
    const bulkhead = arc(40, (t) => {
        const angle = t * tau - Math.PI / 2;
        return hull(stations[0], angle, 1);
    });
    solid(
        surface([bulkhead, bulkhead.map(() => [-6.15, 1.56, 0])]),
        slate,
        airplane,
        metal
    );

    // Collapse solid detail by material once, including all three legs.
    for (const parent of [
        gear,
        airplane,
        ...airplane.children.filter((o) => o.userData.f5Control)
    ]) {
        const materials = parent.userData.f5Control
            ? [paint.wings, paint.fin]
            : [details, metal, lamps, paint.wings];
        for (const mat of materials) {
            const pieces = parent.children.filter(
                (o) => o instanceof T.Mesh && o.material === mat
            );
            if (!pieces.length) continue;
            const geometries = pieces.map((o) => {
                const g = /** @type {T.Mesh} */ (o).geometry;
                parent.remove(o);
                return g.index ? g.toNonIndexed() : g;
            });
            const combined = mergeGeometries(geometries);
            if (!combined) throw Error('Incompatible F-5 geometry');
            const batch = new T.Mesh(combined, mat);
            batch.castShadow = batch.receiveShadow = mat !== lamps;
            parent.add(batch);
            geometries.forEach((g) => g.dispose());
        }
    }
    airplane.userData.gear = gear;
    return { airplane, gear };
}

/** Estimate deflections from the local rotation between simulation ticks.
 * This works during scripted and player flight, including inverted passes.
 * @param {T.Group} jet */
export function goldenCrownControls(jet) {
    const left = jet.getObjectByName('Aileron -1'),
        right = jet.getObjectByName('Aileron 1');
    const port = jet.getObjectByName('Stabilator -1'),
        starboard = jet.getObjectByName('Stabilator 1');
    const rudder = jet.getObjectByName('Rudder');
    if (!left || !right || !port || !starboard || !rudder)
        throw new Error('Missing F-5 control surface');
    const axis = new T.Vector3(0.15, 1, 0).normalize();
    const relative = new T.Quaternion(),
        previous = new T.Quaternion();
    const limit = T.MathUtils.clamp;
    let yaw = 0;
    /** @param {T.Quaternion} orientation @param {number} dt @param {number} [pedal] */
    return function update(orientation, dt, pedal = 0) {
        relative.copy(previous).invert().multiply(orientation);
        previous.copy(orientation);
        const rate = dt ? (2 * Math.sign(relative.w)) / dt : 0;
        const blend = dt ? 1 - Math.exp(-dt * 12) : 1;
        // Positive roll lowers the right wing, so its trailing edge rises.
        const roll = limit(-rate * relative.x * 0.19, -0.36, 0.36);
        const pitch = limit(-rate * relative.z * 0.58, -0.32, 0.32);
        right.rotation.z += (roll - right.rotation.z) * blend;
        left.rotation.z = -right.rotation.z;
        port.rotation.z += (pitch - port.rotation.z) * blend;
        starboard.rotation.z = port.rotation.z;
        yaw +=
            (limit(rate * relative.y * 0.5 + pedal * 0.33, -0.4, 0.4) - yaw) *
            blend;
        rudder.quaternion.setFromAxisAngle(axis, -yaw);
    };
}
