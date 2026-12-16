import { Group, ShapeUtils, Vector2 } from 'three';
import { Batch, layeredModel } from './parisArchitecture.js';
import { offsetLine } from './scenerySurfaces.js';
import { clipToTerrain } from './groundDetail.js';
import { inRing, segmentDistance } from './geography.js';

// Metres from the north gate (+z towards the Esplanade). Simplified paired
// outlines from OpenStreetMap ways 103214067/069 and their retaining walls
// 103214075/088/094 and 541889762. The depth is an estimate, not a survey.
const depth = 3.8,
    outerCurb = 0.35;
const inner = [
    [2.3, 0.3],
    [6.9, 0.3],
    [6.9, 0.85],
    [11.8, 0.85],
    [11.8, -0.4],
    [41, -0.4],
    [41, -5.8],
    [100, -15.6],
    [100, -108],
    [104.4, -108],
    [104.4, -110],
    [108, -111.1],
    [111.3, -113.2],
    [114, -116.5],
    [115.7, -121.4],
    [115.7, -124.4],
    [117.8, -124.4],
    [117.8, -130]
];
const outer = [
    [127, -130],
    [127, -115.3],
    [124, -115.3],
    [122, -111.6],
    [118.7, -107.9],
    [113.6, -104],
    [113.6, -99],
    [109.2, -99],
    [109.2, -7.9],
    [50.3, 1.9],
    [50.3, 10],
    [6.7, 10]
];
// Splayed abutments narrow to the opening between the gate piers.
const bridge = [
    outer[outer.length - 1],
    [6.7, 8.3],
    [5.3, 7.5],
    [4.2, 6.4],
    [3.4, 4.7],
    [3.4, 3.3],
    [2.3, 3.3],
    inner[0]
];
const lawns = [
    [
        [8, -96.5],
        [8.3, -33.8],
        [53, -113.6],
        [52.4, -114.8],
        [24.4, -114.8],
        [22, -108.7],
        [18.3, -103.5],
        [14, -99.6]
    ],
    [
        [18, -30.1],
        [19.7, -29],
        [89, -105.6],
        [89, -115],
        [65, -115]
    ],
    [
        [24.5, -24.9],
        [30, -17.5],
        [89, -27.3],
        [89, -94.5],
        [88, -95.2]
    ]
];

/** @param {import('./parisGates.js').Gate} gate
 * @param {(x:number,z:number)=>number} grade */
export function invalidesPlan(gate, grade) {
    const { x, z, cos, sin } = gate;
    /** @param {number[][]} path */
    const project = (path, side = 1) =>
        path.map(([u, v]) => [
            x + cos * side * u + sin * v,
            z - sin * side * u + cos * v
        ]);
    const mask = project([
        [-131, -131],
        [131, -131],
        [111, -6],
        [51, 11],
        [-51, 11],
        [-111, -6]
    ]);
    const beds = [-1, 1].map((side) =>
        project([...inner, ...outer, ...bridge.slice(1, -1)], side)
    );
    const walls = [-1, 1].flatMap((side) => [
        { path: project(inner.slice(0, 5), side), rise: 0 },
        { path: project([...inner.slice(4), outer[0]], side), rise: 1.15 },
        { path: project(outer, side), rise: outerCurb },
        { path: project(bridge, side), rise: 0.95 }
    ]);
    /** @param {number} wx @param {number} wz */
    function inside(wx, wz) {
        return (
            Math.abs(wx - x) < 145 &&
            Math.abs(wz - z) < 145 &&
            inRing(wx, wz, mask)
        );
    }
    /** @param {number} wx @param {number} wz */
    function height(wx, wz) {
        if (!inside(wx, wz)) return;
        return (
            grade(wx, wz) -
            (beds.some((bed) => inRing(wx, wz, bed)) ? depth : 0)
        );
    }
    /** @param {number} wx @param {number} wz @param {number} y */
    function obstacle(wx, wz, y) {
        if (!inside(wx, wz)) return false;
        const h = y - grade(wx, wz);
        if (h > 1.3 || h < -depth) return false;
        for (const { path, rise } of walls) {
            if (h > (rise === outerCurb ? 1.1 : rise)) continue;
            for (let i = 1; i < path.length; i++)
                if (segmentDistance(wx, wz, path[i - 1], path[i]) < 0.36)
                    return true;
        }
        return false;
    }
    return { gate, mask, beds, walls, project, height, obstacle };
}

/** @param {ReturnType<typeof invalidesPlan>} plan
 * @param {import('./geography.js').Geography} world
 * @param {import('three').MeshLambertMaterial} paint */
export function invalidesModel(plan, world, paint) {
    const { gate, mask, beds, walls, project } = plan;
    const group = new Group(),
        base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    group.name = 'Les Invalides – fossés et pont';
    group.position.set(gate.x, gate.y, gate.z);
    const stone = 0xc6b79c,
        cap = 0xe6d9bf,
        foot = 0x897e68,
        iron = 0x394244;
    /** @param {number[]} p */
    const point = ([x, z], h = 0) => [
        x - gate.x,
        world.terrainHeight(x, z) - gate.y + h,
        z - gate.z
    ];
    // Clip every face to the original terrain grid. This keeps the sloping
    // walkways flush with the street and the trench at a consistent depth.
    /** @param {number[][]} ring @param {number} h @param {number} color @param {number[][][]} [holes] */
    function pave(ring, h, color, holes = []) {
        const vectors = (/** @type {number[][]} */ path) =>
            path.map(([x, z]) => new Vector2(x, z));
        const points = [...ring, ...holes.flat()];
        for (const face of ShapeUtils.triangulateShape(
            vectors(ring),
            holes.map(vectors)
        )) {
            const row = clipToTerrain(
                face.map((i) => points[i]),
                world
            ).map((p) => point(p, h));
            for (let i = 0; i < row.length; i += 3)
                base.triangle(row[i], row[i + 1], row[i + 2], color);
        }
    }
    // Separate the gravel and the six grass panels along shared edges.
    // Overlaid coplanar faces flicker from altitude.
    const panels = [-1, 1].flatMap((side) =>
        lawns.map((lawn) => project(lawn, side))
    );
    // A single opening contains both ditches and the flared stone deck.
    const across = (/** @type {number[][]} */ path) => [
        ...project(path),
        ...project(path, -1).reverse()
    ];
    pave(mask, 0, 0xafa691, [across([...inner, ...outer]), ...panels]);
    pave(across(bridge), 0, 0x928a7c);
    for (const bed of beds) pave(bed, -depth, 0x697b45);
    for (const panel of panels) pave(panel, 0, 0x798a50);
    for (const { path, rise } of walls) {
        // Miter the parapets through the angled corners. Keep the cap and
        // both sides solid even after the railings and posts have faded out.
        const left = offsetLine(path, -0.34),
            right = offsetLine(path, 0.34);
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1],
                b = path[i];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const n = Math.ceil(length / 5);
            const at = (
                /** @type {number} */ t,
                /** @type {number} */ h,
                row = path
            ) => {
                const p = row[i - 1],
                    q = row[i];
                return point(
                    [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])],
                    h
                );
            };
            for (let j = 0; j < n; j++) {
                const u = j / n,
                    v = (j + 1) / n;
                const band = (
                    /** @type {number} */ low,
                    /** @type {number} */ high,
                    /** @type {number} */ color,
                    row = path
                ) =>
                    base.quad(
                        at(u, low, row),
                        at(v, low, row),
                        at(v, high, row),
                        at(u, high, row),
                        color
                    );
                band(-depth - 0.12, -depth + 0.32, foot);
                band(-depth + 0.32, 0.02, stone);
                if (!rise) continue;
                for (const row of [left, right]) {
                    band(-0.09, rise - 0.15, stone, row);
                    band(rise - 0.15, rise, cap, row);
                }
                base.quad(
                    at(u, rise, left),
                    at(v, rise, left),
                    at(v, rise, right),
                    at(u, rise, right),
                    cap
                );
                base.quad(
                    at(u, -0.09, right),
                    at(v, -0.09, right),
                    at(v, -0.09, left),
                    at(u, -0.09, left),
                    foot
                );
                for (const t of [u, v]) {
                    if (
                        (t === 0 && i === 1) ||
                        (t === 1 && i === path.length - 1)
                    )
                        base.quad(
                            at(t, 0, left),
                            at(t, 0, right),
                            at(t, rise, right),
                            at(t, rise, left),
                            stone
                        );
                }
                if (rise === outerCurb) {
                    mid.bar(at(u, 1.07), at(v, 1.07), 0.085, iron);
                    near.bar(at(u, 0.68), at(v, 0.68), 0.055, iron);
                    const posts = Math.ceil(length / n / 1.65);
                    for (let k = 0; k < posts; k++) {
                        const t = (j + k / posts) / n;
                        near.bar(at(t, 0.26), at(t, 1.09), 0.075, iron);
                    }
                } else if (j % 2 === 0 && (length > 3 || i === 1)) {
                    const [x, y, z] = at(u, 0);
                    mid.box(x, y - 0.15, z, 0.86, rise + 0.25, 0.86, stone);
                    mid.box(x, y + rise + 0.1, z, 0.99, 0.14, 0.99, cap);
                }
            }
        }
    }
    return layeredModel(group, [base, mid, near], paint, 145, 0.43);
}
