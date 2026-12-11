import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Metric model coordinates: +Z nose, +Y up, X across the wings. Bake solid
// parts once so a detailed exhibit costs one opaque draw per aircraft.
export function exhibitBuilder() {
    /** @type {THREE.BufferGeometry[]} */ const parts = [];
    /** @param {THREE.BufferGeometry} g @param {number} color @param {number[]} [pos] @param {number[]} [rotation] */
    function add(g, color, pos = [0, 0, 0], rotation = [0, 0, 0]) {
        g.rotateX(rotation[0]);
        g.rotateY(rotation[1]);
        g.rotateZ(rotation[2]);
        g.translate(pos[0], pos[1], pos[2]);
        const geom = g.index ? g.toNonIndexed() : g;
        if (geom !== g) g.dispose();
        geom.deleteAttribute('uv');
        if (!geom.attributes.normal) geom.computeVertexNormals();
        const colors = new Float32Array(geom.attributes.position.count * 3),
            c = new THREE.Color(color);
        for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
        geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        parts.push(geom);
    }
    /** @param {number[]} pos @param {number[]} dims @param {number} color @param {number[]} [rot] */
    function box(pos, dims, color, rot) {
        add(new THREE.BoxGeometry(...dims), color, pos, rot);
    }
    /** @param {number[]} pos @param {number[]} dims @param {number} color */
    function oval(pos, dims, color) {
        add(
            new THREE.SphereGeometry(1, 16, 10).scale(
                dims[0],
                dims[1],
                dims[2]
            ),
            color,
            pos
        );
    }
    /** @param {number[]} pos @param {number} bottom @param {number} top @param {number} height @param {number} color @param {number[]} [rot] */
    function cylinder(pos, bottom, top, height, color, rot) {
        add(
            new THREE.CylinderGeometry(
                top,
                bottom,
                height,
                Math.max(top, bottom) > 0.9 ? 24 : 12
            ),
            color,
            pos,
            rot
        );
    }
    /** Cross sections [z, centre Y, half width, half height]. @param {number[][]} rings @param {number} color @param {number} [cx] */
    function body(rings, color, cx = 0) {
        const verts = [],
            indices = [],
            n = rings.some((r) => r[2] > 1.35) ? 32 : 20;
        for (const [z, y, w, h] of rings) {
            for (let j = 0; j < n; j++) {
                const a = (j * Math.PI * 2) / n;
                verts.push(cx + w * Math.cos(a), y + h * Math.sin(a), z);
            }
        }
        for (let i = 0; i < rings.length - 1; i++)
            for (let j = 0; j < n; j++) {
                const a = i * n + j,
                    b = i * n + ((j + 1) % n);
                indices.push(a, b, b + n, a, b + n, a + n);
            }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        add(g, color);
    }
    /** Airfoil stations [span, height, leading edge Z, trailing edge Z, thickness].
     * @param {number[][]} stations @param {number} color @param {number} [side] */
    function wing(stations, color, side = 1) {
        const v = [],
            idx = [];
        for (const [x, y, le, te, h] of stations) {
            for (const [ch, dy] of [
                [0, 0],
                [0.24, 0.55],
                [1, 0],
                [0.25, -0.45]
            ])
                v.push(side * x, y + dy * h, le + (te - le) * ch);
        }
        for (let i = 0; i < stations.length - 1; i++)
            for (let j = 0; j < 4; j++) {
                const a = i * 4 + j,
                    b = i * 4 + ((j + 1) % 4);
                idx.push(a, b, b + 4, a, b + 4, a + 4);
            }
        const e = (stations.length - 1) * 4;
        idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
        if (side < 0) idx.reverse();
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        add(g, color);
    }
    /** Side silhouette, specified as [z,y] pairs. @param {number[][]} outline @param {number} width @param {number} color @param {number} [x] @param {number} [cant] */
    function fin(outline, width, color, x = 0, cant = 0) {
        const shape = new THREE.Shape(
            outline.map(([z, y]) => new THREE.Vector2(-z, y))
        );
        const g = new THREE.ExtrudeGeometry(shape, {
            depth: width,
            bevelEnabled: false
        })
            .translate(0, 0, -width / 2)
            .rotateY(Math.PI / 2);
        add(g, color, [x, 0, 0], [0, 0, cant]);
    }
    /** @param {string} name */
    function finish(name) {
        const g = mergeGeometries(parts);
        for (const p of parts) p.dispose();
        const m = new THREE.Mesh(
            g,
            new THREE.MeshLambertMaterial({
                vertexColors: true,
                side: THREE.DoubleSide
            })
        );
        m.name = name;
        m.castShadow = true;
        m.receiveShadow = true;
        return m;
    }
    return { add, box, oval, cylinder, body, wing, fin, finish };
}

/** Fit separate port/starboard markings to the curved body skin. The canvas
 * can carry cockpit panes, lettering and window rows without extra meshes per window.
 * @param {THREE.Object3D} root @param {number[][]} stations
 * @param {number[]} bounds [aft Z, nose Z, lower angle, upper angle]
 * @param {(ctx:CanvasRenderingContext2D,side:number)=>void} paint */
export function skinMarkings(root, stations, bounds, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const v = [],
        uv = [],
        idx = [];
    const zs = [
        bounds[0],
        ...stations
            .map((r) => r[0])
            .filter((z) => z > bounds[0] && z < bounds[1]),
        bounds[1]
    ];
    for (const side of [-1, 1]) {
        const band = side > 0 ? 1 : 0;
        ctx.save();
        ctx.translate(0, band * 192);
        paint(ctx, side);
        ctx.restore();
        const start = v.length / 3;
        for (let i = 0; i < zs.length; i++) {
            const z = zs[i],
                j = stations.findIndex((r, k) => k > 0 && z <= r[0]),
                a = stations[j - 1],
                b = stations[j],
                t = (z - a[0]) / (b[0] - a[0]);
            const y = THREE.MathUtils.lerp(a[1], b[1], t),
                w = THREE.MathUtils.lerp(a[2], b[2], t),
                h = THREE.MathUtils.lerp(a[3], b[3], t);
            for (let k = 0; k <= 8; k++) {
                const angle = THREE.MathUtils.lerp(bounds[2], bounds[3], k / 8);
                v.push(
                    side * (w + 0.025) * Math.cos(angle),
                    y + (h + 0.025) * Math.sin(angle),
                    z
                );
                const u = (z - bounds[0]) / (bounds[1] - bounds[0]);
                uv.push(side > 0 ? 1 - u : u, (1 - band + k / 8) / 2);
                if (i && k) {
                    const n = start + i * 9 + k;
                    idx.push(n - 10, n - 1, n, n - 10, n, n - 9);
                }
            }
        }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    root.add(
        new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
                map,
                alphaTest: 0.3,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -2
            })
        )
    );
}

/** Windshield panels draped over the crown and taper of the actual nose.
 * @param {ReturnType<typeof exhibitBuilder>} b @param {number[][]} stations
 * @param {number} front @param {number} back @param {number} sweep
 * @param {number} [rows] Subdivide panes along a curved nose. */
export function windscreen(b, stations, front, back, sweep, rows = 1) {
    function point(/** @type {number} */ angle, /** @type {number} */ z) {
        const i = stations.findIndex((r, k) => k > 0 && z <= r[0]),
            a = stations[i - 1],
            q = stations[i],
            t = (z - a[0]) / (q[0] - a[0]);
        return [
            Math.sin(angle) * (THREE.MathUtils.lerp(a[2], q[2], t) + 0.07),
            THREE.MathUtils.lerp(a[1], q[1], t) +
                Math.cos(angle) * (THREE.MathUtils.lerp(a[3], q[3], t) + 0.07),
            z
        ];
    }
    for (let n = 0; n < 6; n++) {
        const a = (n - 3) * 0.215 + 0.012,
            e = a + 0.194,
            v = [],
            idx = [];
        for (let i = 0; i < 5; i++) {
            const angle = THREE.MathUtils.lerp(a, e, i / 4) * 1.76,
                side = Math.abs(Math.sin(angle));
            for (let row = 0; row <= rows; row++) {
                const z = THREE.MathUtils.lerp(front, back, row / rows);
                v.push(...point(angle, z - sweep * side * side));
                if (i && row) {
                    const j = v.length / 3 - 1;
                    const prev = j - rows - 1;
                    idx.push(prev - 1, prev, j, prev - 1, j, j - 1);
                }
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        b.add(g, 0x263e50);
    }
}
