import * as THREE from 'three';
import { inFeature, segmentDistance } from './geography.js';
/** @typedef {{id:string,cut:[number,number[][][][]][]}} SeineCut */
/** @param {import('./geography.js').GeoData} data @param {number} base
 * @param {(x:number,z:number)=>number} upper */
export function createParisQuays(data, base, upper) {
    const cut = data.centralSeine;
    const source = cut && data.features.find((f) => f.id === cut.id);
    if (!source || !cut) return null;
    const rings = [source.points, ...source.holes];
    /** @type {Map<string,number[][][]>} */ const edges = new Map();
    for (const ring of rings)
        for (let i = 1; i < ring.length; i++) {
            const a = ring[i - 1],
                b = ring[i];
            for (
                let x = Math.floor((Math.min(a[0], b[0]) - 6) / 100);
                x <= Math.floor((Math.max(a[0], b[0]) + 6) / 100);
                x++
            )
                for (
                    let z = Math.floor((Math.min(a[1], b[1]) - 6) / 100);
                    z <= Math.floor((Math.max(a[1], b[1]) + 6) / 100);
                    z++
                ) {
                    const k = x + ',' + z,
                        list = edges.get(k) || [];
                    list.push([a, b]);
                    edges.set(k, list);
                }
        }
    const xs = source.points.map((p) => p[0]),
        zs = source.points.map((p) => p[1]);
    const bounds = [
        Math.min(...xs),
        Math.min(...zs),
        Math.max(...xs),
        Math.max(...zs)
    ];
    /** Blend back to regional terrain at each end of the modeled reach. */
    const blend = (/** @type {number} */ x, /** @type {number} */ z) =>
        Math.min(
            THREE.MathUtils.smoothstep(x, bounds[0] + 100, bounds[0] + 900),
            1 - THREE.MathUtils.smoothstep(x, bounds[2] - 600, bounds[2]),
            1 - THREE.MathUtils.smoothstep(z, bounds[3] - 550, bounds[3])
        );
    const water = (/** @type {number} */ x, /** @type {number} */ z) => {
        const h = upper(x, z);
        return THREE.MathUtils.lerp(
            h,
            Math.min(h - 1.6, 27.92 - base),
            blend(x, z)
        );
    };
    return {
        cut,
        rings,
        water,
        upper,
        blend,
        /** @param {number} x @param {number} z */
        height(x, z) {
            if (
                x < bounds[0] ||
                x > bounds[2] ||
                z < bounds[1] ||
                z > bounds[3] ||
                !inFeature(x, z, source)
            )
                return upper(x, z);
            const level = water(x, z);
            for (const [a, b] of edges.get(
                Math.floor(x / 100) + ',' + Math.floor(z / 100)
            ) || [])
                if (segmentDistance(x, z, a, b) < 3.5)
                    return Math.min(upper(x, z), level + 1.35 * blend(x, z));
            return level;
        }
    };
}
/** @param {THREE.PlaneGeometry} terrain @param {import('./geography.js').Geography} world @param {THREE.Group} group */
export function addParisQuays(terrain, world, group) {
    const q = world.quays;
    if (!q) return;
    const p = Array.from(terrain.attributes.position.array),
        uv = Array.from(terrain.attributes.uv.array);
    const index = terrain.index;
    if (!index) return;
    const cuts = new Map(q.cut.cut),
        indices = [];
    /** @param {number[][][]} rings */
    function triangles(rings) {
        const vs = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
        const ids = THREE.ShapeUtils.triangulateShape(vs[0], vs.slice(1));
        const pts = rings.flat();
        return ids.flatMap(([a, b, c]) => [pts[c], pts[b], pts[a]]);
    }
    for (let i = 0; i < index.count; i += 3) {
        const polygons = cuts.get(i / 3);
        if (!polygons) {
            indices.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
            continue;
        }
        for (const polygon of polygons)
            for (const [x, z] of triangles(polygon)) {
                indices.push(p.length / 3);
                p.push(x, q.upper(x, z), z);
                uv.push(
                    (x - world.minX) / world.width,
                    1 - (z - world.minZ) / world.depth
                );
            }
    }
    terrain.deleteAttribute('normal');
    terrain.setIndex(indices);
    terrain.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    terrain.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    /** @type {number[]} */ const water = [];
    /** @type {number[]} */ const walls = [];
    /** @type {number[]} */ const paving = [];
    for (const [x, z] of triangles(q.rings.map((r) => r.slice(0, -1))))
        water.push(x, q.water(x, z), z);
    for (const ring of q.rings) {
        const verts = ring.slice(0, -1);
        // All the offset points lie on the water side, including around islands.
        const orientation =
            Math.sign(
                THREE.ShapeUtils.area(
                    verts.map(([x, z]) => new THREE.Vector2(x, z))
                )
            ) * (ring === q.rings[0] ? 1 : -1);
        const inset = verts.map(([x, z], i) => {
            const a = verts[(i + verts.length - 1) % verts.length],
                b = verts[(i + 1) % verts.length];
            const normal = new THREE.Vector2(a[1] - b[1], b[0] - a[0])
                .normalize()
                .multiplyScalar(3.5 * orientation);
            return [x + normal.x, z + normal.y];
        });
        for (let i = 0; i < verts.length; i++) {
            const j = (i + 1) % verts.length;
            const section = (/** @type {number} */ k) => {
                const [x, z] = verts[k],
                    [u, v] = inset[k],
                    h = q.upper(x, z),
                    w = q.water(x, z);
                const quay = Math.min(h, w + 1.35 * q.blend(x, z));
                return [
                    [x, h, z],
                    [x, quay, z],
                    [u, quay, v],
                    [u, q.water(u, v) - 0.25, v]
                ];
            };
            const a = section(i),
                b = section(j);
            for (let k = 0; k < 3; k++)
                (k === 1 ? paving : walls).push(
                    ...a[k],
                    ...b[k],
                    ...a[k + 1],
                    ...b[k],
                    ...b[k + 1],
                    ...a[k + 1]
                );
        }
    }
    // Mapped bridge decks keep the street elevation while the channel passes below.
    const decks = [],
        parapets = [];
    for (const f of world.data.features) {
        if (
            !f.line ||
            !f.bridge ||
            f.bridge === 'no' ||
            !['road', 'rail'].includes(f.kind)
        )
            continue;
        if (
            !f.points.some(
                ([x, z], i) =>
                    i &&
                    q.height(
                        (x + f.points[i - 1][0]) / 2,
                        (z + f.points[i - 1][1]) / 2
                    ) <
                        q.upper(
                            (x + f.points[i - 1][0]) / 2,
                            (z + f.points[i - 1][1]) / 2
                        ) -
                            1
            )
        )
            continue;
        for (let i = 1; i < f.points.length; i++) {
            const [x, z] = f.points[i - 1],
                [u, v] = f.points[i],
                len = Math.hypot(u - x, v - z) || 1;
            const width = (f.width || 9) / 2,
                nx = (-(v - z) / len) * width,
                nz = ((u - x) / len) * width;
            const a = q.upper(x, z) + 0.15,
                b = q.upper(u, v) + 0.15;
            const c = [
                [x + nx, a, z + nz],
                [u + nx, b, v + nz],
                [u - nx, b, v - nz],
                [x - nx, a, z - nz]
            ];
            decks.push(...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]);
            for (const [m, n] of [
                [0, 1],
                [3, 2]
            ]) {
                const [sx, sy, sz] = c[m],
                    [ex, ey, ez] = c[n];
                parapets.push(
                    sx,
                    sy - 1.1,
                    sz,
                    ex,
                    ey - 1.1,
                    ez,
                    ex,
                    ey + 0.65,
                    ez,
                    sx,
                    sy - 1.1,
                    sz,
                    ex,
                    ey + 0.65,
                    ez,
                    sx,
                    sy + 0.65,
                    sz
                );
            }
        }
    }
    for (const [
        name,
        positions,
        color
    ] of /** @type {[string,number[],number][]} */ ([
        ['Seine', water, 0x487e88],
        ['Quay walls', walls, 0xa69883],
        ['Lower quays', paving, 0xb6aca0],
        ['Seine bridge decks', decks, 0x93918c],
        ['Bridge parapets', parapets, 0xb6afa4]
    ])) {
        const g = new THREE.BufferGeometry();
        g.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3)
        );
        g.computeVertexNormals();
        const material =
            name === 'Seine'
                ? new THREE.MeshStandardMaterial({
                      color,
                      side: THREE.DoubleSide
                  })
                : new THREE.MeshLambertMaterial({
                      color,
                      side: THREE.DoubleSide
                  });
        if (name === 'Seine')
            g.setAttribute(
                'waterCharacter',
                new THREE.Float32BufferAttribute(
                    new Float32Array(g.attributes.position.count).fill(1),
                    1
                )
            );
        const mesh = new THREE.Mesh(g, material);
        mesh.name = name;
        group.add(mesh);
    }
}
