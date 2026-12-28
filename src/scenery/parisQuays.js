import * as THREE from 'three';
import { segmentDistance } from './geography.js';
import { createSeineBridges } from './seineBridges.js';

/** @typedef {{id:string,cut:[number,number[][][][]][],rings?:number[][][],ids?:string[],boats?:string[],spans?:import('./seineBridges.js').Span[],replaced?:string[]}} SeineCut */

/** @param {number[][][]} rings */
function triangles(rings) {
    const vs = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
    const ids = THREE.ShapeUtils.triangulateShape(vs[0], vs.slice(1));
    const pts = vs.flat();
    return ids.flatMap(([a, b, c]) => [
        pts[c].toArray(),
        pts[b].toArray(),
        pts[a].toArray()
    ]);
}

/** @param {import('./geography.js').GeoData} data @param {number} base
 * @param {(x:number,z:number)=>number} upper */
export function createParisQuays(data, base, upper) {
    const cut = data.centralSeine;
    const source = cut && data.features.find((f) => f.id === cut.id);
    if (!source || !cut) return null;
    const rings = cut.rings?.map((r) => [...r, r[0]]) ?? [
        source.points,
        ...source.holes
    ];
    const boats = new Set(cut.boats);
    const replaced = new Set(cut.replaced);
    const channels = new Set(cut.ids ?? [source.id]);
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
    // Sample exactly the rendered surface, even where an earcut triangle
    // spans multiple DEM cells. Use the same height for boats and contact.
    const surface = triangles(rings.map((r) => r.slice(0, -1))).map(
        ([x, z]) =>
            new THREE.Vector3(x, Math.min(upper(x, z) - 2.4, 27.92 - base), z)
    );
    /** @type {Map<number,THREE.Triangle[]>} */
    const cells = new Map();
    const key = (/** @type {number} */ x, /** @type {number} */ z) =>
        x * 1024 + z;
    for (let i = 0; i < surface.length; i += 3) {
        const t = new THREE.Triangle(
            surface[i],
            surface[i + 1],
            surface[i + 2]
        );
        const { a, b, c } = t;
        for (
            let x = Math.floor(Math.min(a.x, b.x, c.x) / 200);
            x <= Math.floor(Math.max(a.x, b.x, c.x) / 200);
            x++
        )
            for (
                let z = Math.floor(Math.min(a.z, b.z, c.z) / 200);
                z <= Math.floor(Math.max(a.z, b.z, c.z) / 200);
                z++
            ) {
                const k = key(x, z),
                    list = cells.get(k) || [];
                list.push(t);
                cells.set(k, list);
            }
    }
    /** @param {number} x @param {number} z */
    function level(x, z) {
        const tris = cells.get(key(Math.floor(x / 200), Math.floor(z / 200)));
        if (!tris) return undefined;
        for (const { a, b, c } of tris) {
            const dx = b.x - a.x,
                dz = b.z - a.z,
                ex = c.x - a.x,
                ez = c.z - a.z;
            const det = dx * ez - dz * ex;
            if (Math.abs(det) < 1e-8) continue;
            const u = ((x - a.x) * ez - (z - a.z) * ex) / det,
                v = (dx * (z - a.z) - dz * (x - a.x)) / det;
            if (u >= -1e-7 && v >= -1e-7 && u + v <= 1.0000001)
                return a.y + u * (b.y - a.y) + v * (c.y - a.y);
        }
        return undefined;
    }
    /** @param {number} x @param {number} z */
    const water = (x, z) =>
        level(x, z) ?? Math.min(upper(x, z) - 2.4, 27.92 - base);
    const bridges = createSeineBridges(cut.spans ?? [], upper, level);
    return {
        cut,
        rings,
        water,
        upper,
        level,
        boats,
        replaced,
        channels,
        surface,
        bridges,
        /** @param {number} x @param {number} z */
        height(x, z) {
            const h = level(x, z);
            if (h === undefined) return upper(x, z);
            for (const [a, b] of edges.get(
                Math.floor(x / 100) + ',' + Math.floor(z / 100)
            ) || [])
                if (segmentDistance(x, z, a, b) < 3.5)
                    return Math.min(upper(x, z), h + 1.35);
            return h;
        }
    };
}
/** @param {THREE.PlaneGeometry} terrain @param {import('./geography.js').Geography} world @param {THREE.Group} group */
export function addParisQuays(terrain, world, group, ox = 0, oz = 0) {
    const q = world.quays;
    if (!q) return;
    const p = Array.from(terrain.attributes.position.array),
        uv = Array.from(terrain.attributes.uv.array);
    const index = terrain.index;
    if (!index) return;
    const cuts = new Map(q.cut.cut),
        indices = [];
    for (let i = 0; i < index.count; i += 3) {
        const polygons = cuts.get(i / 3);
        if (!polygons) {
            indices.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
            continue;
        }
        for (const polygon of polygons)
            for (const [x, z] of triangles(polygon)) {
                indices.push(p.length / 3);
                p.push(x - ox, q.upper(x, z), z - oz);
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
    for (const point of q.surface)
        water.push(point.x - ox, point.y, point.z - oz);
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
                const quay = Math.min(h, w + 1.35);
                return [
                    [x - ox, h, z - oz],
                    [x - ox, quay, z - oz],
                    [u - ox, quay, v - oz],
                    [u - ox, Math.min(w, q.water(u, v)) - 0.6, v - oz]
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
    if (q.bridges.mesh) group.add(q.bridges.mesh);
    for (const [
        name,
        positions,
        color
    ] of /** @type {[string,number[],number][]} */ ([
        ['Seine', water, 0x526966],
        ['Quay walls', walls, 0xa69883],
        ['Lower quays', paving, 0xb6aca0]
    ])) {
        const g = new THREE.BufferGeometry();
        g.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3)
        );
        if (name === 'Seine') {
            // River gradients are approximate. Faceted DEM normals would
            // produce false colour boundaries between adjacent triangles.
            const normals = new Float32Array(positions.length);
            for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
            g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        } else g.computeVertexNormals();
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
        mesh.position.set(ox, 0, oz);
        mesh.name = name;
        mesh.receiveShadow = true;
        group.add(mesh);
    }
}
