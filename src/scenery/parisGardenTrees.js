import { IcosahedronGeometry } from 'three';
const sides = [-1, 1];
/** Seeded clusters share one set of crown vertices per garden.
 * @param {import('./parisArchitecture.js').Batch} base
 * @param {(x:number,z:number)=>number} ground @param {number} seed */
export function gardenTrees(base, ground, seed) {
    const greens = [
        0x536942, 0x71834d, 0x687746, 0x466044, 0x84985f, 0x4b563e, 0x536737
    ];

    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const crown = new IcosahedronGeometry(1);
    const vertices = crown.getAttribute('position');
    const normals = Array.from(vertices.array);
    const tree = (
        /** @type {number} */ x,
        /** @type {number} */ z,
        scale = 1
    ) => {
        const y = ground(x, z),
            h = (9 + random() * 11) * scale,
            w = (5 + random() * 5) * scale;
        base.column(x, y - 1, z, 0.53, h * 0.55, 0x635444, 3);
        // Two offset lobes break up repeated silhouettes at low altitude.
        const tint = greens[Math.floor(random() * greens.length)];
        for (const sign of sides) {
            const radius = w * (0.69 + random() * 0.23),
                u = x + sign * w * 0.36,
                v = z + sign * w * 0.23;
            const cy = y + h * (0.6 + sign * 0.055);
            base.smooth(base.positions.length, normals);
            const color = base.color.setHex(tint);
            for (let k = 0; k < vertices.count; k++) {
                const dy = vertices.getY(k);
                base.positions.push(
                    u + vertices.getX(k) * radius,
                    cy + dy * h * 0.412,
                    v + vertices.getZ(k) * radius
                );
                const shade = 0.88 + dy * 0.24;
                base.colors.push(
                    color.r * shade,
                    color.g * shade,
                    color.b * shade
                );
            }
        }
    };

    return { tree, random, dispose: () => crown.dispose() };
}
