import * as THREE from 'three';

/** A continuous outer lip and recessed inner lining for the exterior model.
 * Local X is measured forward from the visible nozzle exit.
 */
export function createPhantomNozzle() {
    // Each station has axial position, radius and base colour. Traversing the
    // rolled rim brings the surface back inside the nozzle to a dark recess.
    const rings = [
        [0.85, 0.654, 0x7d7a70],
        [0.72, 0.667, 0x96948a],
        [0.66, 0.659, 0x605e58],
        [0.57, 0.655, 0x878378],
        [0.22, 0.614, 0x88857c],
        [0, 0.579, 0xaba598],
        [0.016, 0.544, 0x7e776c],
        [0.17, 0.534, 0x514b44],
        [0.53, 0.506, 0x393631],
        [0.64, 0.466, 0x20201f],
        [0.68, 0, 0x171819]
    ];
    const positions = [],
        colors = [],
        indices = [];
    const petals = 24;
    for (let petal = 0; petal < petals; petal++) {
        const first = positions.length / 3;
        for (const [x, radius, tint] of rings) {
            for (const fraction of [0, 0.12, 0.55, 1]) {
                const angle = (2 * Math.PI * (petal + fraction)) / petals;
                const raised = fraction === 0.12 || fraction === 0.55;
                const r = radius + (radius && raised && x < 0.66 ? 0.012 : 0);
                positions.push(x, r * Math.sin(angle), r * Math.cos(angle));
                const color = new THREE.Color(tint).multiplyScalar(
                    (raised ? 1 : 0.66) * (0.95 + 0.05 * Math.cos(2.4 * petal))
                );
                colors.push(color.r, color.g, color.b);
            }
        }
        for (let row = 1; row < rings.length; row++)
            for (let j = 0; j < 3; j++) {
                const a = first + (row - 1) * 4 + j;
                indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
            }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
            vertexColors: true,
            metalness: 0.36,
            roughness: 0.56
        })
    );
}
