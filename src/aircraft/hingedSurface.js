import * as THREE from 'three';

/** Split a painted airfoil at its physical hinge, interpolating the UVs and normals
 * at the cut so both pieces retain the same livery in neutral flight.
 * @param {THREE.BufferGeometry} geometry @param {THREE.Group} hinge
 * @param {number} [sweep] change in hinge X per metre of height */
export function splitSurface(geometry, hinge, sweep = 0) {
    const pos = geometry.getAttribute('position'),
        uv = geometry.getAttribute('uv'),
        normal = geometry.getAttribute('normal');
    const index = geometry.index;
    const halves = [
        {
            p: /** @type {number[]} */ ([]),
            uv: /** @type {number[]} */ ([]),
            n: /** @type {number[]} */ ([])
        },
        {
            p: /** @type {number[]} */ ([]),
            uv: /** @type {number[]} */ ([]),
            n: /** @type {number[]} */ ([])
        }
    ];
    /** @param {number[][]} poly @param {typeof halves[number]} out */
    function emit(poly, out) {
        for (let j = 1; j + 1 < poly.length; j++)
            for (const p of [poly[0], poly[j], poly[j + 1]]) {
                out.p.push(p[0], p[1], p[2]);
                out.uv.push(p[3], p[4]);
                out.n.push(p[5], p[6], p[7]);
            }
    }
    // A finite rudder uses its rotation axis for both the procedural
    // airframe and the imported skins. Other surfaces use a single cut.
    const top = /** @type {number|undefined} */ (hinge.userData.hingeTop);
    if (top !== undefined) {
        const axis = /** @type {THREE.Vector3} */ (hinge.userData.axis);
        sweep = axis.x / axis.y;
    }
    const distance = (/** @type {number[]} */ p) =>
        p[0] - hinge.position.x - sweep * (p[1] - hinge.position.y);
    // Close the hinge and end cuts to the centreline. Each painted skin
    // supplies its own half, including on the procedural extrusion.
    /** @param {number[]} a @param {number[]} b @param {number} nx @param {number} ny */
    function closeEdge(a, b, nx, ny) {
        const winding =
            ((b[0] - a[0]) * ny - (b[1] - a[1]) * nx) * (a[2] + b[2]);
        if (!winding) return;
        for (const [i, out] of halves.entries()) {
            const sign = i ? 1 : -1;
            const ring = [a, b, b, a].map(([x, y, z, u, v], j) => [
                x,
                y,
                j < 2 ? z : 0,
                u,
                v,
                nx * sign,
                ny * sign,
                0
            ]);
            emit(winding * sign > 0 ? ring : ring.reverse(), out);
        }
    }
    const norm = 1 / Math.hypot(1, sweep);
    /** @param {number[][]} panel @param {number} upper */
    function seal(panel, upper) {
        if (panel.length < 3 || geometry instanceof THREE.ExtrudeGeometry)
            return;
        for (let j = 0; j < panel.length; j++) {
            const a = panel[j],
                b = panel[(j + 1) % panel.length];
            // Only close edges remaining after all three cuts. A slanted
            // hinge can meet both stops inside one source triangle.
            if (Math.abs(distance(a)) < 1e-8 && Math.abs(distance(b)) < 1e-8)
                closeEdge(a, b, norm, -sweep * norm);
            else if (Math.abs(a[1] - b[1]) < 1e-8) {
                if (Math.abs(a[1] - upper) < 1e-8) closeEdge(a, b, 0, 1);
                else if (Math.abs(a[1] - hinge.position.y) < 1e-8)
                    closeEdge(a, b, 0, -1);
            }
        }
    }
    // Clip the trailing polygon against the ends of a finite hinge.
    // Send each offcut back to the fixed skin before the next cut.
    /** @param {number[][]} poly @param {(p:number[])=>number} distance */
    function cut(poly, distance) {
        const fixed = [],
            moving = [];
        for (let j = 0; j < poly.length; j++) {
            const a = poly[j],
                b = poly[(j + 1) % poly.length],
                da = distance(a),
                db = distance(b);
            if (da >= 0) fixed.push(a);
            if (da <= 0) moving.push(a);
            if (da * db < 0) {
                const edge = a.map((v, k) => v + ((b[k] - v) * da) / (da - db));
                fixed.push(edge);
                moving.push(edge);
            }
        }
        emit(fixed, halves[0]);
        return moving;
    }
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
        const tri = [0, 1, 2].map((j) => {
            const k = index?.getX(i + j) ?? i + j;
            return [
                pos.getX(k),
                pos.getY(k),
                pos.getZ(k),
                uv?.getX(k) ?? 0,
                uv?.getY(k) ?? 0,
                normal.getX(k),
                normal.getY(k),
                normal.getZ(k)
            ];
        });
        let panel = cut(tri, distance);
        if (top !== undefined && panel.length) {
            panel = cut(panel, (p) => hinge.position.y - p[1]);
            panel = cut(panel, (p) => p[1] - top);
            seal(panel, top);
        }
        emit(panel, halves[1]);
    }
    geometry.dispose();
    return halves.map((out) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(out.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(out.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
        return g;
    });
}
