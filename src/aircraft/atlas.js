import * as THREE from 'three';
import { exhibitBuilder, skinMarkings, windscreen } from './exhibitGeometry.js';

const grey = 0x8c969b,
    trim = 0x717e86;
function atlasPropeller(/** @type {number} */ hand) {
    const b = exhibitBuilder();
    // Thin curved scimitar blades; mirror the twist as well as shaft rotation.
    for (let i = 0; i < 8; i++) {
        const shape = new THREE.Shape();
        shape.moveTo(-0.1, 0.22);
        shape.quadraticCurveTo(-0.28, 1.08, -0.14, 1.68);
        shape.quadraticCurveTo(0.03, 2.25, 0.43, 2.62);
        shape.quadraticCurveTo(0.51, 2.69, 0.55, 2.57);
        shape.quadraticCurveTo(0.19, 1.78, 0.3, 1.09);
        shape.lineTo(0.12, 0.22);
        shape.closePath();
        const blade = new THREE.ExtrudeGeometry(shape, {
            curveSegments: 4,
            depth: 0.046,
            bevelEnabled: false
        }).scale(hand, 1, 1);
        blade.rotateY(hand * 0.19);
        blade.rotateZ((i * Math.PI) / 4);
        b.add(blade, 0x293137);
        const tip = new THREE.Shape([
            new THREE.Vector2(0.29, 2.46),
            new THREE.Vector2(0.45, 2.62),
            new THREE.Vector2(0.53, 2.57),
            new THREE.Vector2(0.46, 2.44)
        ]);
        const tipGeo = new THREE.ShapeGeometry(tip)
            .translate(0, 0, 0.06)
            .scale(hand, 1, 1)
            .rotateY(hand * 0.19)
            .rotateZ((i * Math.PI) / 4);
        b.add(tipGeo, 0xcacbc1);
    }
    b.oval([0, 0, 0.09], [0.43, 0.43, 0.65], 0x758087);
    return b.finish('Atlas · eight-bladed propeller');
}
export function createAtlas() {
    const b = exhibitBuilder();
    // Flight model is centred about the fuselage. Local +Z points forward.
    const stations = [
        [-22.55, 2.38, 0.05, 0.1],
        [-20, 2.1, 0.78, 0.85],
        [-16, 1.36, 1.65, 1.55],
        [-11.8, 0.4, 2.34, 2.3],
        [-7.6, 0, 2.74, 2.72],
        [0, 0, 2.82, 2.77],
        [8, 0, 2.77, 2.75],
        [13.2, -0.08, 2.57, 2.58],
        [16.9, -0.16, 2.51, 2.35],
        [19.4, -0.39, 2.07, 1.91],
        [21.1, -0.61, 1.6, 1.41],
        [22.08, -0.8, 0.98, 0.85],
        [22.55, -0.89, 0.06, 0.06]
    ];
    b.body(stations, grey);
    windscreen(b, stations, 20.2, 18.3, 3.8);
    b.fin(
        [
            [-8.5, 2.45],
            [-15.15, 10.32],
            [-19.9, 10.54],
            [-21.45, 9.78],
            [-18.15, 2.72]
        ],
        0.51,
        grey
    );
    const props = [];
    for (const s of [-1, 1]) {
        b.oval([s * 2.35, -1.47, -2.36], [1.08, 1.25, 6.65], trim);
        b.wing(
            [
                [1.7, 1.76, 6.58, -4.62, 1.55],
                [7.3, 1.85, 4.78, -3.82, 1.06],
                [15.4, 1.58, 2.17, -3.88, 0.65],
                [21.2, 1.19, -0.12, -4.12, 0.18]
            ],
            grey,
            s
        );
        b.wing(
            [
                [0.17, 9.28, -13.95, -20.47, 0.72],
                [8.95, 9.36, -18.48, -21.5, 0.2]
            ],
            grey,
            s
        );
        for (const [x, z] of [
            [6.0, 5.75],
            [13.12, 3.72]
        ]) {
            b.body(
                [
                    [z - 6.1, 1.46, 0.3, 0.39],
                    [z - 5.22, 1.28, 0.72, 0.72],
                    [z - 3.05, 0.69, 1.01, 1.12],
                    [z - 1.1, 0.36, 1.01, 1.03],
                    [z - 0.4, 0.35, 0.82, 0.83],
                    [z, 0.38, 0.55, 0.63]
                ],
                trim,
                s * x
            );
            b.oval([s * x, -0.23, z - 0.58], [0.59, 0.47, 0.3], 0x3c474c);
            const hand = (x < 8 ? -1 : 1) * s;
            props.push({ x: s * x, y: 0.38, z: z + 0.12, hand });
        }
        // French roundel on each fuselage flank and tricolour flash on the fin.
        for (const [radius, color, off] of [
            [0.45, 0xac4241, 0],
            [0.3, 0xddddcf, 0.012],
            [0.165, 0x2d5178, 0.024]
        ])
            b.cylinder(
                [s * (2.823 + off), 0.1, 3.4],
                radius,
                radius,
                0.045,
                color,
                [0, 0, Math.PI / 2]
            );
        for (let i = 0; i < 3; i++)
            b.fin(
                [
                    [-17.9 - i * 0.34, 8.05],
                    [-18.12 - i * 0.34, 8.95],
                    [-18.44 - i * 0.34, 8.95],
                    [-18.22 - i * 0.34, 8.05]
                ],
                0.024,
                [0x2b4a75, 0xe6e4da, 0xb34346][i],
                s * 0.267
            );
    }
    const root = b.finish('Airbus A400M Atlas');
    skinMarkings(root, stations, [3, 21.5, -0.2, 1], (ctx, s) => {
        ctx.fillStyle = '#414c54';
        ctx.font = 'bold 23px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ARMÉE DE L’AIR ET DE L’ESPACE', s > 0 ? 570 : 454, 119);
    });
    const blades = props.map((p) => {
        const mesh = atlasPropeller(p.hand);
        mesh.position.set(p.x, p.y, p.z);
        root.add(mesh);
        return { mesh, hand: p.hand };
    });
    return { root, blades };
}
