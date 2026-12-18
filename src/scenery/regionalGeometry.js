import * as THREE from 'three';

// Site walls, windows and bridge decks consist mostly of consecutive pairs
// of triangles. Reuse shared corners within a face, never across a crease.
// Keep positions at full precision, especially on long world-space spans.
// Linear colours need more than eight bits for dark glass and dusk lighting.
/** @param {import('./parisArchitecture.js').Batch} batch */
export function regionalGeometry(batch) {
    const geometry = batch.geometry();
    const { position, normal, color } = geometry.attributes;
    const xyz = position.array,
        n = normal.array,
        rgb = color.array;
    const count = position.count;
    const indices = new Uint32Array(count);
    const normals = new Int16Array(n.length);
    const colors = new Uint16Array(rgb.length);
    let used = 0;
    for (let i = 0; i < count; i++) {
        const k = i * 3;
        // A,B,C / A,C,D. Test both position and shading before welding.
        const prev = i % 3 === 0 ? i - 3 : i % 3 === 1 ? i - 2 : -1;
        if (prev >= 0) {
            const j = indices[prev] * 3;
            let same = true;
            for (let c = 0; c < 3; c++) {
                if (
                    xyz[k + c] !== xyz[j + c] ||
                    Math.round(n[k + c] * 32767) !== normals[j + c] ||
                    Math.round(rgb[k + c] * 65535) !== colors[j + c]
                ) {
                    same = false;
                    break;
                }
            }
            if (same) {
                indices[i] = indices[prev];
                continue;
            }
        }
        indices[i] = used;
        for (let c = 0; c < 3; c++) {
            xyz[used * 3 + c] = xyz[k + c];
            normals[used * 3 + c] = Math.round(n[k + c] * 32767);
            colors[used * 3 + c] = Math.round(rgb[k + c] * 65535);
        }
        used++;
    }
    geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(xyz.slice(0, used * 3), 3)
    );
    geometry.setAttribute(
        'normal',
        new THREE.BufferAttribute(normals.slice(0, used * 3), 3, true)
    );
    geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(colors.slice(0, used * 3), 3, true)
    );
    geometry.setIndex(
        new THREE.BufferAttribute(
            used < 65536 ? new Uint16Array(indices) : indices,
            1
        )
    );
    return geometry;
}
