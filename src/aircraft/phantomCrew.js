import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The pilot and rear crew member share one coloured geometry and material. */
export function createPhantomCrew() {
    /** @type {THREE.BufferGeometry[]} */
    const pieces = [];
    /** @param {THREE.BufferGeometry} g @param {number} color */
    function add(g, color) {
        const c = new THREE.Color(color);
        const colors = new Float32Array(g.getAttribute('position').count * 3);
        for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        pieces.push(g);
    }
    function oval(
        /** @type {number[]} */ p,
        /** @type {number[]} */ r,
        /** @type {number} */ color
    ) {
        const [x, y, z] = p,
            [a, b, c] = r;
        add(
            new THREE.SphereGeometry(1, 16, 12)
                .scale(a, b, c)
                .translate(x, y, z),
            color
        );
    }
    function box(
        /** @type {number[]} */ p,
        /** @type {number[]} */ r,
        /** @type {number} */ color,
        tilt = 0
    ) {
        const [x, y, z] = p,
            [a, b, c] = r;
        add(
            new THREE.BoxGeometry(a, b, c).rotateZ(tilt).translate(x, y, z),
            color
        );
    }
    // Local origin is the centre of the helmet. The seat sits behind the shoulders.
    box([-0.18, -0.265, 0], [0.105, 0.48, 0.41], 0x383e3c, 0.12);
    box([-0.19, -0.038, 0], [0.13, 0.14, 0.245], 0x343b3c, 0.12);
    oval([-0.015, -0.283, 0], [0.148, 0.211, 0.209], 0x637052);
    for (const side of [-1, 1]) {
        oval([0.063, -0.32, 0.178 * side], [0.102, 0.158, 0.061], 0x5b674d);
        box(
            [0.087, -0.225, 0.097 * side],
            [0.047, 0.209, 0.035],
            0xb0a17b,
            0.19
        );
        box([0.1, -0.249, 0.097 * side], [0.045, 0.031, 0.048], 0x606966, 0.19);
    }
    oval([0, 0, 0], [0.148, 0.15, 0.142], 0xd5d4bf);
    oval([0.094, 0.012, 0], [0.089, 0.066, 0.139], 0x222f3a);
    oval([0.123, -0.072, 0], [0.072, 0.063, 0.078], 0x566258);
    for (const side of [-1, 1])
        oval([-0.005, -0.032, side * 0.132], [0.061, 0.064, 0.022], 0x84897d);
    const tube = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.169, -0.08, 0),
        new THREE.Vector3(0.202, -0.16, 0.025),
        new THREE.Vector3(0.157, -0.24, 0.106),
        new THREE.Vector3(0.11, -0.32, 0.135)
    ]);
    add(new THREE.TubeGeometry(tube, 10, 0.017, 6, false), 0x363f39);
    const geometry = mergeGeometries(pieces);
    pieces.forEach((p) => p.dispose());
    return new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })
    );
}
