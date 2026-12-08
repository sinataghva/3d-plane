// Original metric DR400 geometry. Flight coordinates are +X forward, +Y up, +Z starboard.
import * as THREE from 'three';

/** Join corresponding points of closed cross sections, retaining smooth normals.
 * @param {number[][][]} sections @param {boolean} [closed] */
export function loft(sections, closed = true) {
    const n = sections[0].length;
    const indices = [];
    for (let i = 0; i < sections.length - 1; i++) {
        for (let j = 0; j < (closed ? n : n - 1); j++) {
            const a = i * n + j,
                b = i * n + ((j + 1) % n);
            indices.push(a, b, b + n, a, b + n, a + n);
        }
    }
    const last = (sections.length - 1) * n;
    for (let j = 1; j < n - 1; j++)
        indices.push(0, j + 1, j, last, last + j, last + j + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(sections.flat(2), 3)
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

/** @param {number[][]} stations [x, bottom, top, half width]
 * @param {number} [power] */
export function fuselage(stations, power = 0.74) {
    return loft(
        stations.map(([x, bottom, top, width]) =>
            Array.from({ length: 32 }, (_, i) => {
                const a = (i * Math.PI) / 16,
                    c = Math.cos(a),
                    s = Math.sin(a);
                return [
                    x,
                    (top + bottom) / 2 +
                        ((top - bottom) / 2) *
                            Math.sign(c) *
                            Math.abs(c) ** power,
                    width * Math.sign(s) * Math.abs(s) ** power
                ];
            })
        )
    );
}

/** @param {number[][]} stations [span, height, leading edge, trailing edge, thickness]
 * @param {number} side @param {number} [from] @param {number} [to] */
export function airfoil(stations, side, from = 0, to = 1) {
    const chord = [
        from,
        ...[0.025, 0.07, 0.15, 0.28, 0.46, 0.66, 0.82, 0.94].filter(
            (x) => x > from && x < to
        ),
        to
    ];
    const sections = stations.map(([span, y, le, te, h]) => {
        const section = [];
        for (const face of [1, -1]) {
            for (const u of face === 1 ? chord : [...chord].reverse()) {
                const thickness =
                    5 *
                    (0.2969 * Math.sqrt(u) -
                        0.126 * u -
                        0.3516 * u * u +
                        0.2843 * u ** 3 -
                        0.1015 * u ** 4);
                section.push([
                    le + (te - le) * u,
                    y + h * (face * thickness + 0.12 * Math.sin(Math.PI * u)),
                    side * span
                ]);
            }
        }
        // The wing outline, seen from starboard, runs counterclockwise.
        return side > 0 ? section : section.reverse();
    });
    return loft(sections);
}

/** Rotate a surface about the actual line through its two hinge bearings.
 * The movable child always rotates about its local positive Z axis.
 * @param {THREE.Object3D} root @param {THREE.Mesh} surface
 * @param {number[]} start @param {number[]} end */
export function hinge(root, surface, start, end) {
    const frame = new THREE.Group(),
        moving = new THREE.Group();
    frame.position.fromArray(start);
    frame.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3().fromArray(end).sub(frame.position).normalize()
    );
    surface.geometry
        .translate(-start[0], -start[1], -start[2])
        .applyQuaternion(frame.quaternion.clone().invert());
    moving.name = surface.name;
    moving.add(surface);
    frame.add(moving);
    root.add(frame);
    return moving;
}

/** @param {number[]} a @param {number[]} b @param {number} radius */
export function rod(a, b, radius) {
    const p = new THREE.Vector3().fromArray(a),
        q = new THREE.Vector3().fromArray(b);
    const axis = q.clone().sub(p);
    const g = new THREE.CylinderGeometry(radius, radius, axis.length(), 8);
    g.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            axis.normalize()
        )
    );
    p.lerp(q, 0.5);
    return g.translate(p.x, p.y, p.z);
}
