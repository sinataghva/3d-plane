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
        const distance = (/** @type {number[]} */ p) =>
            p[0] - hinge.position.x - sweep * (p[1] - hinge.position.y);
        for (const [side, out] of halves.entries()) {
            const poly = [];
            for (let j = 0; j < 3; j++) {
                const a = tri[j],
                    b = tri[(j + 1) % 3],
                    da = distance(a),
                    db = distance(b);
                if (side ? da <= 0 : da >= 0) poly.push(a);
                if (da * db < 0)
                    poly.push(
                        a.map((v, k) => v + ((b[k] - v) * da) / (da - db))
                    );
            }
            for (let j = 1; j + 1 < poly.length; j++)
                for (const p of [poly[0], poly[j], poly[j + 1]]) {
                    out.p.push(p[0], p[1], p[2]);
                    out.uv.push(p[3], p[4]);
                    out.n.push(p[5], p[6], p[7]);
                }
        }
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
