import * as THREE from 'three';
import { exhibitBuilder, skinMarkings } from './exhibitGeometry.js';

const grey = 0x989fa8,
    trim = 0x828b95;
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
        b.add(tipGeo, 0xe0b456);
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
                1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.16, 0.52);
            const cut = y > 0 ? 0.28 * center + 0.08 * y : 0;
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
            specular: 0x4e5660,
            shininess: 25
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
        ]
    ];
    for (const side of [-1, 1]) {
        for (const [i, corners] of panes.entries()) {
            pane(corners, side, 0, 0.035, 0x323d44);
            pane(corners, side, 0.065, 0.051, i === 0 ? 0x25394b : 0x304b60);
        }
        // The last window continues along the cheek. Project it onto each
        // elliptical hull section so it meets the forward panes in both views.
        const sideGlass = new THREE.PlaneGeometry(1, 1, 12, 4);
        const points = sideGlass.getAttribute('position');
        const uv = sideGlass.getAttribute('uv');
        for (let i = 0; i < points.count; i++) {
            const u = uv.getX(i),
                v = uv.getY(i);
            const frontY = THREE.MathUtils.lerp(1.17, 1.79, v);
            const frontZ = surface(
                THREE.MathUtils.lerp(1.41, 1.27, v),
                frontY,
                0
            );
            const y = THREE.MathUtils.lerp(
                frontY,
                THREE.MathUtils.lerp(1.09, 1.68, v),
                u
            );
            const z = THREE.MathUtils.lerp(
                frontZ,
                THREE.MathUtils.lerp(16.85, 17.56, v),
                u
            );
            const k = nose.findIndex((r) => r[0] >= z);
            const left = nose[k - 1],
                right = nose[k];
            const t = (z - left[0]) / (right[0] - left[0]);
            const cy = THREE.MathUtils.lerp(left[1], right[1], t);
            const w = THREE.MathUtils.lerp(left[2], right[2], t);
            const h = THREE.MathUtils.lerp(left[3], right[3], t);
            const x = w * Math.sqrt(1 - ((y - cy) / h) ** 2);
            points.setXYZ(i, side * (x + 0.026), y, z);
        }
        sideGlass.computeVertexNormals();
        b.add(sideGlass, 0x304b60);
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

// Chord fraction and half-thickness; the trailing edge stays sharp while the
// rounded leading edge and fuller forward chord carry highlights in a bank.
const foilProfile = [
    [0, 0],
    [0.025, 0.24],
    [0.1, 0.43],
    [0.28, 0.5],
    [0.55, 0.38],
    [0.76, 0.22],
    [1, 0.015]
];
/** Loft a wing in local +X. The same section rotated upright forms the fin.
 * @param {number[][]} sections [span, height, leading Z, trailing Z, thickness]
 * @param {number} side */
function atlasFoil(sections, side) {
    const contour = [
        ...foilProfile,
        ...foilProfile
            .slice(1)
            .reverse()
            .map(([u, h]) => [u, -h])
    ];
    const vertices = [],
        indices = [];
    const n = contour.length;
    for (const [span, y, leading, trailing, thickness] of sections)
        for (const [u, h] of contour)
            vertices.push(
                side * span,
                y + h * thickness,
                THREE.MathUtils.lerp(leading, trailing, u)
            );
    for (let row = 1; row < sections.length; row++) {
        for (let i = 0; i < n; i++) {
            const a = (row - 1) * n + i,
                b = (row - 1) * n + ((i + 1) % n);
            indices.push(a, a + n, b, b, a + n, b + n);
        }
    }
    const tip = (sections.length - 1) * n;
    for (let i = 1; i < n - 1; i++) indices.push(tip, tip + i, tip + i + 1);
    if (side < 0) indices.reverse();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(vertices, 3)
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

const wingSections = [
    [1.55, 1.96, 7.3, -5.15, 1.6],
    [6.45, 1.94, 5.57, -4.65, 1.28],
    [13.2, 1.67, 3.13, -4.32, 0.92],
    [19.9, 1.24, 0.35, -4.9, 0.36],
    [21.2, 1.1, -0.34, -5.04, 0.18]
];

/** Project flap hinges, aileron breaks and insignia onto the lofted wing skin.
 * @param {ReturnType<typeof exhibitBuilder>} b @param {number} side */
function wingPanels(b, side) {
    /** @param {number} x @param {number} u chord fraction @param {number} lift */
    function skin(x, u, lift) {
        const k = wingSections.findIndex((r) => r[0] >= x);
        const a = wingSections[k - 1],
            c = wingSections[k];
        const span = (x - a[0]) / (c[0] - a[0]);
        const section = a.map((v, i) => THREE.MathUtils.lerp(v, c[i], span));
        const j = foilProfile.findIndex((p) => p[0] >= u);
        const l = foilProfile[j - 1],
            r = foilProfile[j];
        const h = THREE.MathUtils.lerp(l[1], r[1], (u - l[0]) / (r[0] - l[0]));
        return [
            side * x,
            section[1] + section[4] * h + lift,
            THREE.MathUtils.lerp(section[2], section[3], u)
        ];
    }
    for (const [inner, outer, u] of [
        [2.9, 6.45, 0.73],
        [6.45, 13.2, 0.73],
        [13.2, 19.9, 0.7],
        [19.9, 20.85, 0.7]
    ]) {
        const pts = [
            skin(inner, u, 0.015),
            skin(outer, u, 0.015),
            skin(outer, u + 0.009, 0.015),
            skin(inner, u + 0.009, 0.015),
            skin(outer - 0.037, u, 0.015),
            skin(outer, 0.995, 0.015),
            skin(outer - 0.037, 0.995, 0.015)
        ];
        const seam = new THREE.BufferGeometry();
        seam.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(pts.flat(), 3)
        );
        seam.setIndex([0, 1, 2, 0, 2, 3, 4, 1, 5, 4, 5, 6]);
        seam.computeVertexNormals();
        b.add(seam, 0x69757f);
    }
    for (const [radius, color, lift] of [
        [0.59, 0xa94542, 0.021],
        [0.42, 0xe7e5df, 0.027],
        [0.22, 0x355979, 0.033]
    ]) {
        const disk = new THREE.CircleGeometry(radius, 32),
            pts = disk.getAttribute('position');
        for (let i = 0; i < pts.count; i++) {
            const [x, y, z] = skin(
                16.65 + pts.getX(i),
                0.41 + pts.getY(i) / 6.35,
                lift
            );
            pts.setXYZ(i, x, y, z);
        }
        disk.computeVertexNormals();
        b.add(disk, color);
    }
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
    // The shallow dorsal fillet flows out of the cargo roof before the fin
    // sweeps back. Its thickness tapers into the stabilizer's centre fairing.
    const fin = atlasFoil(
        [
            [2.4, 0, -6.5, -20.6, 1.08],
            [3.0, 0, -8.7, -20.7, 0.94],
            [3.55, 0, -10.0, -20.9, 0.82],
            [9.6, 0, -15.0, -22.0, 0.57],
            [10.32, 0, -15.75, -21.7, 0.48],
            [10.48, 0, -16.3, -20.2, 0.34]
        ],
        1
    ).rotateZ(Math.PI / 2);
    b.add(fin, grey);
    const props = [];
    for (const s of [-1, 1]) {
        // Long, full-sided main gear fairing with a rounded nose and tapered boat-tail.
        b.body(
            [
                [-10.0, -1.05, 0.08, 0.09],
                [-8.65, -1.36, 0.76, 0.63],
                [-6.25, -1.5, 1.19, 1.04],
                [-2.4, -1.51, 1.32, 1.22],
                [2.3, -1.49, 1.31, 1.16],
                [3.85, -1.44, 1.13, 1.0],
                [5.1, -1.39, 0.65, 0.6],
                [5.65, -1.32, 0.1, 0.15]
            ],
            trim,
            s * 2.26
        );
        b.add(atlasFoil(wingSections, s), grey);
        wingPanels(b, s);
        b.add(
            atlasFoil(
                [
                    [0, 9.79, -15.0, -21.2, 0.71],
                    [3.9, 9.7, -17.32, -21.99, 0.5],
                    [8.52, 9.48, -19.98, -23.2, 0.23],
                    [8.95, 9.44, -20.51, -23.32, 0.13]
                ],
                s
            ),
            grey
        );
        // Flap track fairings and wingtip navigation lights remain visible in chase view.
        for (const x of [4.6, 8.3, 11.3, 15.5, 18.1]) {
            b.oval([s * x, 1.65 - 0.033 * x, -4.32], [0.16, 0.22, 1.28], trim);
        }
        b.oval(
            [s * 21.18, 1.1, -0.72],
            [0.11, 0.11, 0.34],
            s > 0 ? 0xb42726 : 0x268b64
        );
        for (const [x, z] of [
            [6.0, 8.18],
            [13.12, 5.85]
        ]) {
            b.body(
                [
                    [z - 7.65, 0.84, 0.43, 0.44],
                    [z - 6.2, 0.86, 0.73, 0.79],
                    [z - 3.75, 0.69, 1.01, 1.12],
                    [z - 1.1, 0.36, 1.01, 1.03],
                    [z - 0.4, 0.35, 0.82, 0.83],
                    [z, 0.38, 0.55, 0.63]
                ],
                trim,
                s * x
            );
            b.oval([s * x, -0.4, z - 0.36], [0.63, 0.41, 0.46], trim);
            b.oval([s * x, -0.42, z - 0.03], [0.51, 0.3, 0.16], 0x29343b);
            b.cylinder([s * x, 0.84, z - 7.65], 0.43, 0.42, 0.24, 0x444e53, [
                Math.PI / 2,
                0,
                0
            ]);
            const hand = (x < 8 ? -1 : 1) * s;
            props.push({ x: s * x, y: 0.38, z: z + 0.12, hand });
        }
        // A thin fin flash follows the narrowing section just below the T-tail.
        for (let i = 0; i < 3; i++)
            b.fin(
                [
                    [-16.82 - i * 0.32, 8.0],
                    [-17.19 - i * 0.32, 8.92],
                    [-17.49 - i * 0.32, 8.92],
                    [-17.12 - i * 0.32, 8.0]
                ],
                0.015,
                [0x324d74, 0xdedfdc, 0xa03e3c][i],
                s * 0.331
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
    // The crew door and fuselage roundel share one conformal marking. Keep the
    // aft doorway at the same station as the playable jumper's release point.
    skinMarkings(root, stations, [-12, -5.8, -0.47, 0.46], (ctx, side) => {
        if (side > 0) {
            ctx.translate(1024, 0);
            ctx.scale(-1, 1);
        }
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#555f67';
        ctx.beginPath();
        ctx.roundRect(126, 16, 208, 156, 12);
        ctx.stroke();
        ctx.fillStyle = '#526069';
        ctx.fillRect(150, 100, 26, 4);
        for (const [rx, ry, color] of [
            [94, 46, '#ad4745'],
            [67, 33, '#e1e1dc'],
            [35, 17, '#355875']
        ]) {
            ctx.fillStyle = String(color);
            ctx.beginPath();
            ctx.ellipse(735, 82, Number(rx), Number(ry), 0, 0, Math.PI * 2);
            ctx.fill();
        }
    });
    // Outline the closed cargo ramp along the upswept belly. Join the two
    // halves at the keel so the perimeter can also be read from underneath.
    skinMarkings(
        root,
        stations,
        [-19.7, -7.7, -Math.PI / 2, 0.12],
        (ctx, side) => {
            if (side > 0) {
                ctx.translate(1024, 0);
                ctx.scale(-1, 1);
            }
            ctx.beginPath();
            ctx.moveTo(82, 192);
            ctx.lineTo(94, 60);
            ctx.quadraticCurveTo(100, 39, 145, 39);
            ctx.lineTo(825, 53);
            ctx.quadraticCurveTo(876, 55, 890, 76);
            ctx.lineTo(949, 192);
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#616a72';
            ctx.stroke();
        }
    );
    for (const child of root.children) child.userData.originalSkin = true;
    const blades = props.map((p, index) => {
        const mesh = atlasPropeller(p.hand);
        mesh.position.set(p.x, p.y, p.z);
        root.add(mesh);
        mesh.userData.engineJoint = 'Engine ' + index;
        return { mesh, hand: p.hand };
    });
    return { root, blades };
}
