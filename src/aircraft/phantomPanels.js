import * as THREE from 'three';

/**
 * Panel stations are [front x, rear x, top y, distance from centreline, maximum thickness].
 * The shaded strips are part of the top skin, so a seam cannot leave the
 * surface when the wing rises or the stabilator slopes downward.
 * @param {number[][]} stations
 * @param {number[]} seams Chord fractions measured from the front.
 * @param {boolean} closeTip
 * @param {number} side
 */
export function phantomPanelGeometry(stations, seams, side, closeTip) {
    /** @type {number[]} */
    const positions = [];
    const shades = [];
    /** @type {number[]} */
    const bottom = [];
    const [root, tip] = stations;
    const bands = [0, ...seams.flatMap((s) => [s - 0.003, s + 0.003]), 1];

    function point(
        /** @type {number[]} */ station,
        /** @type {number} */ u,
        depth = 0
    ) {
        const [front, back, y, z] = station;
        return [THREE.MathUtils.lerp(front, back, u), y - depth, side * z];
    }
    function quad(
        /** @type {number[]} */ out,
        /** @type {number[][]} */ points
    ) {
        for (const i of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])
            out.push(...points[i]);
    }
    for (let i = 1; i < bands.length; i++) {
        const a = bands[i - 1],
            b = bands[i];
        quad(positions, [
            point(root, a),
            point(root, b),
            point(tip, b),
            point(tip, a)
        ]);
        shades.push(...Array(18).fill(i % 2 ? 1 : 0.43));
    }
    // Taper the underside into the leading and trailing edges. Both wing
    // panels use the same section at the fold, without a gap or an end cap.
    const sections = [
        [0, 0.12],
        [0.12, 0.76],
        [0.32, 1],
        [0.76, 0.52],
        [1, 0.1]
    ];
    for (let i = 1; i < sections.length; i++) {
        const [a, da] = sections[i - 1],
            [b, db] = sections[i];
        const ra = point(root, a, da * root[4]),
            rb = point(root, b, db * root[4]);
        const ta = point(tip, a, da * tip[4]),
            tb = point(tip, b, db * tip[4]);
        quad(bottom, [ta, tb, rb, ra]);
        if (closeTip) quad(bottom, [point(tip, a), point(tip, b), tb, ta]);
    }
    for (const [u, d] of [sections[0], sections[sections.length - 1]]) {
        const edge = [
            point(root, u),
            point(tip, u),
            point(tip, u, d * tip[4]),
            point(root, u, d * root[4])
        ];
        quad(bottom, u === 0 ? edge : edge.reverse());
    }
    function geometry(/** @type {number[]} */ coords) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
        g.computeVertexNormals();
        return g;
    }
    const top = geometry(positions);
    top.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    return { top, lower: geometry(bottom) };
}
