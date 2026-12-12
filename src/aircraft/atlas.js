import * as THREE from 'three';
import { exhibitBuilder, skinMarkings } from './exhibitGeometry.js';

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
    b.oval([0, 0, 0.09], [0.43, 0.43, 0.65], 0x32383c);
    return b.finish('Atlas · eight-bladed propeller');
}
/**
 * Close the forward hull with a shaped radome seam. The grey lip extends
 * farther forward between the two upper shoulders below the pilot windows.
 * @param {ReturnType<typeof exhibitBuilder>} b
 * @param {number[]} ring
 */
function atlasRadome(b, [z, cy, width, height]) {
    const shell = new THREE.SphereGeometry(
        1,
        96,
        24,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2
    );
    const vertices = shell.getAttribute('position');
    const normals = shell.getAttribute('normal');
    const normal = new THREE.Vector3();
    const lip = [],
        indices = [];
    for (let j = 0; j <= 24; j++) {
        for (let i = 0; i <= 96; i++) {
            const a = (i / 96) * Math.PI * 2;
            const x = -Math.sin(a),
                y = Math.cos(a);
            const center =
                1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.25, 0.42);
            const cut = y > 0 ? 0.36 * center + 0.08 * y : 0;
            const phi = THREE.MathUtils.lerp(Math.PI / 2, cut, j / 24);
            const t = Math.sin(phi);
            const radius = Math.cos(phi) * (1 - 0.38 * t);
            const px = x * width * radius;
            const py = cy - 0.14 * t + y * height * radius;
            const pz = z + 1.67 * t;
            vertices.setXYZ(j * 97 + i, px, py, pz);
            // Analytic normals keep the highlight continuous across the seam and pole.
            const c = Math.cos(phi);
            const dr = -t * (1 - 0.38 * t) - 0.38 * c * c;
            normal
                .set(
                    1.67 * c * height * x,
                    1.67 * c * width * y,
                    width * (0.14 * c * y - height * dr)
                )
                .normalize();
            normals.setXYZ(j * 97 + i, normal.x, normal.y, normal.z);
            if (j === 24) {
                lip.push(x * width, cy + y * height, z, px, py, pz);
                if (i) {
                    const k = 2 * i;
                    indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
                }
            }
        }
    }
    shell.computeBoundingSphere();
    const collar = new THREE.BufferGeometry();
    collar.setAttribute('position', new THREE.Float32BufferAttribute(lip, 3));
    collar.setIndex(indices);
    collar.computeVertexNormals();
    b.add(collar, grey);
    const cap = new THREE.Mesh(
        shell,
        new THREE.MeshPhongMaterial({
            color: 0x202327,
            specular: 0x69717a,
            shininess: 38
        })
    );
    cap.name = 'Atlas · radome';
    cap.castShadow = cap.receiveShadow = true;
    return cap;
}

/**
 * Fit the glazing to the narrowing forward fuselage. Specify the pane outlines
 * in front elevation so the two pilot windows keep their straight centre post.
 * @param {ReturnType<typeof exhibitBuilder>} b
 * @param {number[][]} stations
 */
function atlasFlightDeck(b, stations) {
    const nose = stations.filter(([z]) => z >= 13.2);
    function surface(
        /** @type {number} */ x,
        /** @type {number} */ y,
        /** @type {number} */ lift
    ) {
        let start = nose[0];
        for (const end of nose.slice(1)) {
            if ((x / end[2]) ** 2 + ((y - end[1]) / end[3]) ** 2 >= 1) {
                let lo = 0,
                    hi = 1;
                for (let i = 0; i < 12; i++) {
                    const t = (lo + hi) / 2;
                    const cy = THREE.MathUtils.lerp(start[1], end[1], t);
                    const w = THREE.MathUtils.lerp(start[2], end[2], t);
                    const h = THREE.MathUtils.lerp(start[3], end[3], t);
                    if ((x / w) ** 2 + ((y - cy) / h) ** 2 > 1) hi = t;
                    else lo = t;
                }
                return (
                    THREE.MathUtils.lerp(start[0], end[0], (lo + hi) / 2) + lift
                );
            }
            start = end;
        }
        return start[0] + lift;
    }

    /** Corners are ordered around the pane, starting at its lower inboard corner.
     * @param {number[][]} corners @param {number} side @param {number} inset
     * @param {number} depth @param {number} color */
    function pane(corners, side, inset, depth, color) {
        const g = new THREE.PlaneGeometry(1, 1, 6, 5);
        const vertices = g.getAttribute('position');
        const uv = g.getAttribute('uv');
        for (let i = 0; i < vertices.count; i++) {
            const u = THREE.MathUtils.lerp(inset, 1 - inset, uv.getX(i));
            const v = THREE.MathUtils.lerp(inset, 1 - inset, uv.getY(i));
            const lerp = THREE.MathUtils.lerp;
            const x =
                side *
                lerp(
                    lerp(corners[0][0], corners[1][0], u),
                    lerp(corners[3][0], corners[2][0], u),
                    v
                );
            const y = lerp(
                lerp(corners[0][1], corners[1][1], u),
                lerp(corners[3][1], corners[2][1], u),
                v
            );
            vertices.setXYZ(i, x, y, surface(x, y, depth));
        }
        g.computeVertexNormals();
        b.add(g, color);
    }
    const panes = [
        [
            [0.04, 1.24],
            [0.98, 1.25],
            [0.86, 1.84],
            [0.06, 1.88]
        ],
        [
            [1.05, 1.24],
            [1.32, 1.18],
            [1.18, 1.82],
            [0.98, 1.83]
        ],
        [
            [1.42, 1.17],
            [1.77, 1.05],
            [1.51, 1.73],
            [1.27, 1.79]
        ]
    ];
    for (const side of [-1, 1]) {
        for (const [i, corners] of panes.entries()) {
            pane(corners, side, 0, 0.035, 0x323d44);
            pane(corners, side, 0.065, 0.051, i === 0 ? 0x25394b : 0x304b60);
        }
        const start = new THREE.Vector3(
            side * 0.12,
            1.22,
            surface(side * 0.12, 1.22, 0.085)
        );
        const end = new THREE.Vector3(
            side * 0.74,
            1.37,
            surface(side * 0.74, 1.37, 0.09)
        );
        tube(start, end, 0.018, 0.015, 0x20272c);
    }
    /** @param {THREE.Vector3} from @param {THREE.Vector3} to
     * @param {number} base @param {number} tip @param {number} color */
    function tube(from, to, base, tip, color) {
        const axis = to.clone().sub(from);
        const geom = new THREE.CylinderGeometry(tip, base, axis.length(), 12);
        geom.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                axis.normalize()
            )
        );
        b.add(geom, color, from.clone().lerp(to, 0.5).toArray());
    }
    // Offset to port, with a reinforced foot and a narrower coupling at the tip.
    const foot = new THREE.Vector3(0.94, 2.08, 16.9);
    const shoulder = new THREE.Vector3(1.09, 2.48, 17.65);
    const neck = new THREE.Vector3(1.33, 2.92, 20.0);
    const tip = new THREE.Vector3(1.38, 3.02, 20.49);
    tube(foot, shoulder, 0.23, 0.16, trim);
    tube(shoulder, neck, 0.145, 0.105, 0x65727a);
    tube(neck, tip, 0.125, 0.077, 0x434d52);
}

export function createAtlas() {
    const b = exhibitBuilder();
    // Flight model is centred about the fuselage. Local +Z points forward.
    const stations = [
        [-22.55, 2.32, 0.28, 0.32],
        [-20, 2.04, 0.88, 0.91],
        [-16, 1.3, 1.88, 1.68],
        [-11.8, 0.4, 2.34, 2.3],
        [-7.6, 0, 2.74, 2.72],
        [0, 0, 2.82, 2.77],
        [8, 0, 2.77, 2.75],
        [13.2, 0, 2.76, 2.76],
        [16.4, 0.02, 2.65, 2.68],
        [17.6, 0.02, 2.52, 2.57],
        [18.45, -0.02, 2.38, 2.4],
        [19.25, -0.06, 2.2, 2.16],
        [19.85, -0.12, 2.01, 1.9],
        [20.4, -0.18, 1.78, 1.62],
        [20.88, -0.22, 1.39, 1.38]
    ];
    b.body(stations, grey);
    // The radome is the closing section of the hull and shares its mounting ring.
    const radome = atlasRadome(b, stations[stations.length - 1]);
    atlasFlightDeck(b, stations);
    b.oval([0, 2.38, -22.5], [0.29, 0.31, 0.2], trim);
    b.oval([0, 2.74, 2.2], [0.17, 0.15, 0.17], 0xc54339);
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
        // Flap track fairings and wingtip navigation lights remain visible in chase view.
        for (const x of [4.6, 8.3, 11.3, 15.5, 18.1]) {
            b.oval([s * x, 1.87 - 0.033 * x, -3.58], [0.16, 0.22, 1.28], trim);
        }
        b.oval(
            [s * 21.18, 1.19, -0.46],
            [0.11, 0.11, 0.34],
            s > 0 ? 0xb42726 : 0x268b64
        );
        for (const [x, z] of [
            [6.0, 5.75],
            [13.12, 3.72]
        ]) {
            b.body(
                [
                    [z - 6.1, 0.84, 0.43, 0.44],
                    [z - 5.22, 0.86, 0.73, 0.79],
                    [z - 3.05, 0.69, 1.01, 1.12],
                    [z - 1.1, 0.36, 1.01, 1.03],
                    [z - 0.4, 0.35, 0.82, 0.83],
                    [z, 0.38, 0.55, 0.63]
                ],
                trim,
                s * x
            );
            b.oval([s * x, -0.4, z - 0.36], [0.63, 0.41, 0.46], trim);
            b.oval([s * x, -0.42, z - 0.03], [0.51, 0.3, 0.16], 0x29343b);
            b.cylinder([s * x, 0.84, z - 6.1], 0.43, 0.42, 0.24, 0x444e53, [
                Math.PI / 2,
                0,
                0
            ]);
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
    root.add(radome);
    skinMarkings(root, stations, [3, 20.8, -0.2, 1], (ctx, s) => {
        ctx.fillStyle = '#414c54';
        ctx.font = 'bold 23px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ARMÉE DE L’AIR ET DE L’ESPACE', s > 0 ? 596 : 428, 119);
        const door = s > 0 ? 309 : 715;
        ctx.strokeStyle = '#59656a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(door - 24, 56, 48, 122, 8);
        ctx.stroke();
        ctx.fillStyle = '#273b46';
        ctx.beginPath();
        ctx.arc(door, 82, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(door - 8, 128, 16, 3);
    });
    // Mark the aft personnel door at the same station as the display jumper exit.
    skinMarkings(root, stations, [-11.5, -9.7, -0.46, 0.41], (ctx) => {
        ctx.fillStyle = '#303d46';
        ctx.beginPath();
        ctx.roundRect(110, 9, 804, 171, 13);
        ctx.fill();
        ctx.fillStyle = '#8d9ba0';
        ctx.fillRect(117, 170, 790, 7);
    });
    const blades = props.map((p) => {
        const mesh = atlasPropeller(p.hand);
        mesh.position.set(p.x, p.y, p.z);
        root.add(mesh);
        return { mesh, hand: p.hand };
    });
    return { root, blades };
}
