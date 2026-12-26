import { distanceToLine } from './surfaceFeatures.js';
import * as THREE from 'three';
import { inRing } from './geography.js';

/** @typedef {number[][]} Ring */
/** @typedef {Ring[]} Polygon */
/** @typedef {{id:string,x:number,z:number,angle:number, pitch?:{sport:string,marked:boolean,w:number,h:number,ground:Polygon[]}, tracks:Ring[], strips?:[number,number[],number[]][],stands:{shape:Polygon[],rise:number,tiers:Polygon[][]}[]}} Venue */
/** @typedef {(x:number,z:number)=>number} Height */
/** @param {Polygon} poly @param {number} a @param {number} b */
function inside(poly, a, b) {
    return inRing(a, b, poly[0]) && !poly.slice(1).some((h) => inRing(a, b, h));
}

/** Plan in local field coordinates. The pad follows the local grade to
 * avoid a tall plinth on hillside sites. Physics uses the same plane.
 * @param {Venue} v @param {Height} height */
function layout(v, height) {
    const { x, z, angle, pitch, stands, tracks } = v,
        c = Math.cos(angle),
        s = Math.sin(angle);
    const surface = (/** @type {number} */ a, /** @type {number} */ b) =>
        height(x + a * c + b * s, z + b * c - a * s);
    const dx = (surface(43, 0) - surface(-43, 0)) / 86,
        dz = (surface(0, 58) - surface(0, -58)) / 116;
    const grade = (/** @type {number} */ a, /** @type {number} */ b) =>
        a * dx + b * dz;
    let base = surface(0, 0),
        radius = 0;
    const rings = [
        ...stands.flatMap((t) => t.shape.map((p) => p[0])),
        ...(pitch ? pitch.ground.map((p) => p[0]) : []),
        ...tracks
    ];
    for (const [, p, q] of v.strips ?? [])
        rings.push([p, q].map((t) => [t[0] * t[3], t[1] * t[3]]));
    for (const ring of rings)
        for (const [a, b] of ring) {
            radius = Math.max(radius, Math.hypot(a, b) + 3);
            base = Math.max(base, surface(a, b) - grade(a, b));
        }
    // Include interior ridges, not just perimeter vertices.
    for (let a = -radius; a < radius; a += 10)
        for (let b = -radius; b < radius; b += 10) {
            if (pitch?.ground.some((poly) => inside(poly, a, b)))
                base = Math.max(base, surface(a, b) - grade(a, b));
        }
    const plane = (/** @type {number} */ a, /** @type {number} */ b) =>
        base + grade(a, b);
    const strips = new Map(v.strips?.map(([i, p, q]) => [i, [p, q]]));
    const near = (/** @type {number} */ X, /** @type {number} */ Z) =>
        Math.abs(X - x) < radius && Math.abs(Z - z) < radius;
    const local = (/** @type {number} */ X, /** @type {number} */ Z) => [
        (X - x) * c - (Z - z) * s,
        (X - x) * s + (Z - z) * c
    ];
    return {
        v,
        plane,
        surface,
        near,
        radius,
        local,
        /** @param {number} a @param {number} b */
        standHeight(a, b) {
            const u = ((Math.atan2(a, b) * 120) / Math.PI + 240) % 240;
            const pair = strips.get(Math.floor(u));
            if (pair) {
                const [p, q] = pair,
                    t = u % 1,
                    r = Math.hypot(a, b);
                const lo = p[2] + t * (q[2] - p[2]),
                    hi = p[3] + t * (q[3] - p[3]);
                if (lo <= r && r <= hi)
                    return (
                        plane(a, b) +
                        1.45 +
                        (Math.ceil(((r - lo) / (hi - lo)) * 10) *
                            Math.min(10, (hi - lo) * 0.51)) /
                            10
                    );
            }
            for (const st of stands)
                if (st.shape.some((p) => inside(p, a, b))) {
                    let i = st.tiers.findIndex((row) =>
                        row.some((p) => inside(p, a, b))
                    );
                    return (
                        plane(a, b) +
                        1.08 +
                        (st.rise * (i + 1)) / st.tiers.length
                    );
                }
            return -Infinity;
        }
    };
}

/** @param {Venue[]} venues @param {Height} height */
export function sportsLayout(venues, height) {
    const sites = venues.map((v) => layout(v, height));
    // Height queries run for every ground sample. Index the same bounds
    // as near(), preserving source order wherever two venues overlap.
    /** @type {Map<number, Map<number, typeof sites>>} */
    const columns = new Map();
    const cell = (/** @type {number} */ m) => Math.floor(m / 500);
    for (const site of sites) {
        const {
            v: { x, z },
            radius
        } = site;
        for (let i = cell(x - radius); i <= cell(x + radius); i++) {
            const column = columns.get(i) ?? new Map();
            columns.set(i, column);
            for (let j = cell(z - radius); j <= cell(z + radius); j++) {
                const bucket = column.get(j) ?? [];
                bucket.push(site);
                column.set(j, bucket);
            }
        }
    }
    /** @type {typeof sites} */
    const empty = [];
    /** @param {number} x @param {number} z */
    const nearby = (x, z) => columns.get(cell(x))?.get(cell(z)) ?? empty;
    return {
        sites,
        /** @param {number} x @param {number} z */
        field(x, z) {
            for (const site of nearby(x, z))
                if (site.near(x, z)) {
                    const [a, b] = site.local(x, z),
                        p = site.v.pitch;
                    if (
                        site.v.tracks.some(
                            (t) => distanceToLine(a, b, t) < 1.75
                        )
                    )
                        return site.plane(a, b) + 0.91;
                    if (p?.ground.some((poly) => inside(poly, a, b)))
                        return (
                            site.plane(a, b) +
                            (Math.abs(a) <= p.w / 2 && Math.abs(b) <= p.h / 2
                                ? 0.66
                                : 0.54)
                        );
                }
        },
        /** @param {number} x @param {number} z @param {number} y */
        obstacle(x, z, y) {
            return nearby(x, z).some(
                (site) =>
                    site.near(x, z) &&
                    site.standHeight(
                        .../** @type {[number,number]} */ (site.local(x, z))
                    ) > y
            );
        }
    };
}

/** @param {ReturnType<typeof layout>} site @param {boolean} detail */
function meshFor(site, detail) {
    const { v, surface, plane } = site;
    const { x, z, angle, pitch, stands, tracks } = v,
        c = Math.cos(angle),
        s = Math.sin(angle);
    /** @type {number[]} */ const pos = [];
    /** @type {number[]} */ const rgb = [];
    const colors = new Map();
    /** @param {number[]} p @param {number} col */
    function vert([a, b, y], col) {
        pos.push(
            x + a * c + b * s,
            y < 0 ? surface(a, b) - 0.7 : plane(a, b) + y,
            z + b * c - a * s
        );
        if (!colors.has(col)) colors.set(col, new THREE.Color(col).toArray());
        rgb.push(...colors.get(col));
    }
    /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number} k */
    function tri(a, b, c, k) {
        vert(a, k);
        vert(b, k);
        vert(c, k);
    }
    /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d @param {number} k */
    function quad(a, b, c, d, k) {
        tri(a, b, c, k);
        tri(a, c, d, k);
    }
    /** @param {number} x0 @param {number} z0 @param {number} x1 @param {number} z1 @param {number} y @param {number} k */
    function rect(x0, z0, x1, z1, y, k) {
        quad([x0, z0, y], [x0, z1, y], [x1, z1, y], [x1, z0, y], k);
    }
    /** @param {Polygon} rings @param {number|null} lo @param {number} hi @param {number} k @param {number} edge */
    function poly(rings, lo, hi, k, edge) {
        const paths = rings.map((p) =>
            p.slice(0, -1).map(([a, b]) => new THREE.Vector2(a, b))
        );
        const faces = THREE.ShapeUtils.triangulateShape(
                paths[0],
                paths.slice(1)
            ),
            points = paths.flat();
        for (const f of faces) {
            const t = f.map((i) => [points[i].x, points[i].y, hi]);
            tri(t[0], t[1], t[2], k);
        }
        for (const ring of rings)
            for (let i = 1; i < ring.length; i++) {
                if (lo === null) continue;
                const a = ring[i - 1],
                    b = ring[i];
                quad([...a, lo], [...b, lo], [...b, hi], [...a, hi], edge);
            }
    }
    const white = 0xfff9df;
    /** @param {number} x1 @param {number} z1 @param {number} x2 @param {number} z2 */
    function line(x1, z1, x2, z2, d = 0.23, y = 0.79, col = white) {
        const a = Math.atan2(z2 - z1, x2 - x1),
            dx = (Math.sin(a) * d) / 2,
            dz = (-Math.cos(a) * d) / 2;
        quad(
            [x1 - dx, z1 - dz, y],
            [x1 + dx, z1 + dz, y],
            [x2 + dx, z2 + dz, y],
            [x2 - dx, z2 - dz, y],
            col
        );
    }
    /** @param {number} a @param {number} b @param {number} r */
    function arc(a, b, r, start = 0, end = Math.PI * 2) {
        for (let j = 0; j < 52; j++) {
            const u = start + ((end - start) * j) / 52,
                t = u + (end - start) / 52;
            line(
                a + r * Math.cos(u),
                b + r * Math.sin(u),
                a + r * Math.cos(t),
                b + r * Math.sin(t)
            );
        }
    }
    if (pitch) {
        const tennis = pitch.sport === 'tennis',
            w = pitch.w,
            h = pitch.h / 2;
        for (const p of pitch.ground)
            poly(
                p,
                -1,
                0.54,
                v.tracks.length && v.strips
                    ? 0xaa6a51
                    : tennis
                      ? 0x407669
                      : 0x41733d,
                0x948975
            );
        if (tennis && detail) {
            rect(-w / 2, -h, w / 2, h, 0.66, 0x367796);
            for (const a of [-w / 2, -4.115, 4.115, w / 2])
                line(a, -h, a, h, 0.13);
            for (const b of [-h, -6.4, 6.4, h]) line(-w / 2, b, w / 2, b, 0.13);
            line(0, -6.4, 0, 6.4, 0.13);
            quad(
                [-6, 0, 0.7],
                [-6, 0, 1.66],
                [6, 0, 1.66],
                [6, 0, 0.7],
                0x384442
            );
            rect(-6, -0.06, 6, 0.06, 1.7, white);
        } else if (!tennis) {
            for (let i = 0; i < 16; i++)
                rect(
                    -w / 2,
                    -h + (i * h) / 8,
                    w / 2,
                    -h + ((i + 1) * h) / 8,
                    0.66,
                    i % 2 ? 0x4d873f : 0x599547
                );
            if (pitch.marked && detail) {
                line(-w / 2, 0, w / 2, 0);
                arc(0, 0, 9.15);
                rect(-0.28, -0.28, 0.28, 0.28, 0.79, white);
                for (const dir of [-1, 1]) {
                    const end = h * dir;
                    line(-w / 2, end, w / 2, end);
                    line((dir * w) / 2, -h, (dir * w) / 2, h);
                    for (const [a, d] of [
                        [20.16, 16.5],
                        [9.16, 5.5]
                    ]) {
                        const b = end - dir * d;
                        line(-a, b, a, b);
                        for (const q of [-a, a]) line(q, end, q, b);
                    }
                    rect(
                        -0.26,
                        end - 11 * dir - 0.26,
                        0.26,
                        end - 11 * dir + 0.26,
                        0.79,
                        white
                    );
                    arc(
                        0,
                        end - 11 * dir,
                        9.15,
                        -dir * 0.646,
                        -dir * (Math.PI - 0.646)
                    );
                    for (const q of [-3.66, 3.66])
                        quad(
                            [q - 0.11, end, 0.7],
                            [q + 0.11, end, 0.7],
                            [q + 0.11, end, 3.2],
                            [q - 0.11, end, 3.2],
                            white
                        );
                    rect(-3.78, end - 0.12, 3.78, end + 0.12, 3.2, white);
                }
            }
        }
    }
    for (const path of tracks) {
        const loop =
            Math.hypot(
                path[0][0] - path[path.length - 1][0],
                path[0][1] - path[path.length - 1][1]
            ) < 0.1;
        /** @param {number} i @param {number} r @param {number} y */
        const side = (i, r, y) => {
            const a = path[i - 1] || (loop ? path[path.length - 2] : path[0]),
                b = path[i + 1] || (loop ? path[1] : path[path.length - 1]);
            const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
            return [
                path[i][0] + r * Math.sin(t),
                path[i][1] - r * Math.cos(t),
                y
            ];
        };
        for (let i = 1; i < path.length; i++) {
            /** @param {number} l @param {number} r @param {number} y @param {number} k */
            const band = (l, r, y, k) =>
                quad(
                    side(i - 1, l, y),
                    side(i, l, y),
                    side(i, r, y),
                    side(i - 1, r, y),
                    k
                );
            band(-1.75, 1.75, 0.91, 0xac644c);
            if (detail)
                for (const r of [-1.57, -0.52, 0.52, 1.57])
                    band(r - 0.045, r + 0.045, 1.02, 0xf6d8b8);
            for (const r of [-1.75, 1.75])
                quad(
                    side(i - 1, r, -1),
                    side(i, r, -1),
                    side(i, r, 0.91),
                    side(i - 1, r, 0.91),
                    0x97795f
                );
        }
    }
    for (const st of stands) {
        for (const p of st.shape)
            poly(
                p,
                -1,
                detail ? 1.08 : 1.08 + st.rise,
                detail ? 0xbfb490 : 0x50728a,
                0xafa38c
            );
        if (!detail) continue;
        const n = st.tiers.length,
            edges = new Map();
        for (const [i, tier] of st.tiers.entries())
            for (const p of tier) {
                poly(
                    p,
                    null,
                    1.08 + (st.rise * (i + 1)) / n,
                    i === n - 1 || i === Math.floor(n / 2)
                        ? 0xe8dbc4
                        : i % 3 === 0
                          ? 0x537f92
                          : 0x406879,
                    0x707c7c
                );
                for (const ring of p)
                    for (let t = 1; t < ring.length; t++) {
                        const a = ring[t - 1],
                            b = ring[t],
                            key = [a.join(','), b.join(',')].sort().join('|');
                        const adjacent = edges.get(key);
                        const top = 1.08 + (st.rise * (i + 1)) / n;
                        if (adjacent) {
                            quad(
                                [...a, adjacent.top],
                                [...b, adjacent.top],
                                [...b, top],
                                [...a, top],
                                0x707c7c
                            );
                            edges.delete(key);
                        } else edges.set(key, { a, b, top });
                    }
            }
        for (const { a, b, top } of edges.values())
            quad(
                [...a, 1.08],
                [...b, 1.08],
                [...b, top],
                [...a, top],
                0xb4a68f
            );
    }
    // Radial cross sections leave genuine entrances open.
    for (const [i, p, q] of v.strips ?? []) {
        const n = detail ? 10 : 1;
        /** @param {number[]} u @param {number} t @param {number} h */
        const at = (u, t, h) => [
            u[0] * (u[2] + (u[3] - u[2]) * t),
            u[1] * (u[2] + (u[3] - u[2]) * t),
            h < 0 ? -1 : 1.45 + h * Math.min(10, (u[3] - u[2]) * 0.51)
        ];
        quad(
            at(p, 1, -1),
            at(q, 1, -1),
            at(q, 1, 1),
            at(p, 1, 1),
            i % 20 < 2 ? 0x454947 : 0xb8a587
        );
        quad(at(p, 0, -1), at(q, 0, -1), at(q, 0, 0), at(p, 0, 0), 0xb8a587);
        for (let j = 0; j < n; j++) {
            const lo = j / n,
                hi = (j + 1) / n;
            const k =
                i % 10 === 0 || j === 5
                    ? 0xddd4bd
                    : i % 30 < 10
                      ? 0x58849b
                      : 0x406879;
            if (detail)
                quad(
                    at(p, lo, lo),
                    at(q, lo, lo),
                    at(q, lo, hi),
                    at(p, lo, hi),
                    0x637481
                );
            quad(
                at(p, lo, detail ? hi : lo),
                at(q, lo, detail ? hi : lo),
                at(q, hi, hi),
                at(p, hi, hi),
                k
            );
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        })
    );
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.name = 'Sports ground ' + v.id;
    return mesh;
}

/** @param {ReturnType<typeof sportsLayout>} plan */
export function sportsMeshes(plan) {
    const group = new THREE.Group();
    for (const site of plan.sites) {
        const lod = new THREE.LOD();
        lod.position.set(site.v.x, site.plane(0, 0), site.v.z);
        for (const detail of [true, false]) {
            const mesh = meshFor(site, detail);
            mesh.position.copy(lod.position).negate();
            mesh.castShadow = detail;
            lod.addLevel(mesh, detail ? 0 : 1600, 0.08);
        }
        lod.addLevel(new THREE.Group(), 10000);
        group.add(lod);
    }
    group.name = 'Mapped sports grounds';
    return group;
}
