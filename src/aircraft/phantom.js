import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { createJetAfterburner } from './jetAfterburner.js';
import { createPhantomNozzle } from './phantomExhaust.js';
import { createPhantomCrew } from './phantomCrew.js';
import { phantomPanelGeometry } from './phantomPanels.js';
import { updateMirage } from './mirage.js';

import { createPhantomPaint, paintCharts } from './phantomPaint.js';

export { createPhantomPaint } from './phantomPaint.js';

/** Procedural late-1970s IIAF F-4E. +X forward; the bombing system attaches
 * its twenty-four stores and racks. The shared jet updater animates gear, brakes and exhausts. */
export function createPhantom() {
    const airplane = new THREE.Group();
    airplane.name = 'F-4 Phantom · Imperial Iranian Air Force';
    airplane.pivot = new THREE.Vector3(0, 1.12, 0);
    airplane.userData.jet = true;
    // The aft centre store clears the runway by 35 mm. The outer fins
    // extend 4.65 m aft of the origin, so allow more pitch as we climb.
    airplane.userData.storeClearance = { height: 0.035, aft: 4.65 };
    airplane.userData.chaseDistance = 30;
    airplane.userData.chaseReference = [-5.4, 1.2];
    airplane.userData.cockpitPosition = [4.4, 2.55, 0];
    airplane.userData.cockpitLookDown = 2.08;
    const paint = new THREE.MeshStandardMaterial({
        map: createPhantomPaint(),
        roughness: 0.78,
        side: THREE.DoubleSide
    });
    const wingPaint = paint.clone();
    wingPaint.map = createPhantomPaint('wing');
    wingPaint.vertexColors = true;
    const finPaint = paint.clone();
    finPaint.map = createPhantomPaint('fin');
    const bellyPaint = paint.clone();
    bellyPaint.map = createPhantomPaint('belly');
    const dark = new THREE.MeshStandardMaterial({
        color: 0x222b2c,
        roughness: 0.65
    });
    const underside = new THREE.MeshStandardMaterial({
        color: 0xc0c0af,
        roughness: 0.8,
        side: THREE.DoubleSide
    });
    const noseGreen = new THREE.MeshStandardMaterial({
        color: 0x354630,
        roughness: 0.78,
        side: THREE.DoubleSide
    });
    const intakeBrown = new THREE.MeshStandardMaterial({
        color: 0x68503d,
        roughness: 0.82,
        side: THREE.DoubleSide
    });
    const intakeVoid = new THREE.MeshStandardMaterial({
        color: 0x101615,
        roughness: 0.95,
        side: THREE.DoubleSide
    });
    const glass = new THREE.MeshPhysicalMaterial({
        color: 0x98b6bf,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        metalness: 0.05,
        roughness: 0.14,
        clearcoat: 1
    });
    /** @param {THREE.BufferGeometry} geometry @param {THREE.Material} material @param {number[]} p @param {THREE.Object3D} [parent] */
    function mesh(geometry, material, p, parent = airplane) {
        const m = new THREE.Mesh(geometry, material);
        m.position.set(p[0], p[1], p[2]);
        m.castShadow = true;
        m.receiveShadow = true;
        parent.add(m);
        return m;
    }
    /** @param {number[][]} points @param {THREE.Material} [material] */
    function foil(points, material = paint) {
        const geometry = new THREE.BufferGeometry(),
            vertices = [],
            uv = [];
        for (let i = 1; i < points.length - 1; i++)
            for (const p of [points[0], points[i], points[i + 1]]) {
                vertices.push(...p);
                uv.push((p[0] + 10) / 20, (p[2] + 7) / 14);
            }
        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(vertices, 3)
        );
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geometry.computeVertexNormals();
        return mesh(geometry, material, [0, 0, 0]);
    }
    /** Elliptical half-shell with shared station rings and continuous normals.
     * @param {number[][]} stations @param {number | ((s:number[])=>number)} start @param {number | ((s:number[])=>number)} end
     * @param {THREE.Material} material */
    function shell(stations, start, end, material) {
        const vertices = [],
            indices = [],
            segments =
                typeof start === 'number' && typeof end === 'number'
                    ? Math.round(((end - start) * 32) / Math.PI)
                    : 16;
        for (const row of stations) {
            const [x, y, ry, rz] = row;
            const from = typeof start === 'number' ? start : start(row),
                to = typeof end === 'number' ? end : end(row);
            for (let j = 0; j <= segments; j++) {
                const angle = from + ((to - from) * j) / segments;
                vertices.push(
                    x,
                    y + Math.sin(angle) * ry,
                    Math.cos(angle) * rz
                );
            }
        }
        for (let i = 1; i < stations.length; i++)
            for (let j = 1; j <= segments; j++) {
                const a = i * (segments + 1) + j,
                    b = a - segments - 1;
                indices.push(a - 1, b, b - 1, a - 1, a, b);
            }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(vertices, 3)
        );
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        return mesh(geometry, material, [0, 0, 0]);
    }
    // The F-4's broad shoulders, deep intake trunk and long F-4E gun nose
    // are shaped as one continuous fuselage, rather than joined primitives.
    const mainBody = [
        [-9.01, 1.64, 0.006, 0.008],
        [-8.94, 1.64, 0.065, 0.19],
        [-8.68, 1.63, 0.15, 0.31],
        [-8.12, 1.64, 0.173, 0.46],
        [-7.68, 1.63, 0.204, 0.54],
        [-7.1, 1.35, 0.54, 0.83],
        [-5.4, 1.08, 0.84, 1.18],
        [-3.5, 1.08, 0.9, 1.42],
        [-1.2, 1.08, 0.94, 1.47],
        [1.0, 1.15, 0.83, 1.25],
        [3.25, 1.18, 0.69, 0.98],
        [4.6, 1.1, 0.6, 0.8]
    ];
    const forebody = [
        mainBody[mainBody.length - 1],
        [5.18, 1.055, 0.585, 0.729],
        [5.85, 0.976, 0.548, 0.62],
        [6.55, 0.872, 0.497, 0.515]
    ];
    const stations = [...mainBody, ...forebody.slice(1)];
    // The aft fairings narrow into the metal exhaust surround. Reuse the
    // same contour when placing the roundels over the shoulders.
    const fairing = [
        [-7.64, 0.9, 0.666, 0.666],
        [-7.43, 0.91, 0.71, 0.704],
        [-6.96, 0.944, 0.76, 0.736],
        [-6.46, 0.969, 0.79, 0.756],
        [-5.66, 0.983, 0.808, 0.774],
        [-4.7, 1.005, 0.813, 0.772],
        [-3.72, 1.023, 0.765, 0.705],
        [-2.91, 1.02, 0.593, 0.555]
    ];
    // Front elevation: the two outer lips together span about a quarter
    // of the wing span. The splitter side of each mouth is nearly straight.
    const intakeStations = [
        [-2.6, 1.02, 1.06, 0.41, 0.295],
        [-0.8, 1.045, 1.125, 0.575, 0.315],
        [1.52, 1.055, 1.14, 0.59, 0.315],
        [3.73, 1.04, 1.14, 0.58, 0.31]
    ];
    // Upper and lower corner radii taper into the vertical outboard wall.
    // These [height, width] pairs describe the outboard half of the section.
    const outerWall = [
        [1, 0.04],
        [0.96, 0.36],
        [0.86, 0.63],
        [0.68, 0.84],
        [0.45, 0.956],
        [0.2, 1],
        [-0.42, 1],
        [-0.65, 0.935],
        [-0.84, 0.715],
        [-0.96, 0.405],
        [-1, 0.1]
    ];
    const inletProfile = [
        [-0.95, -1],
        [0.95, -1],
        [1, -0.8],
        ...outerWall,
        [-1, -0.8]
    ];
    // Conform markings to the outer skin, including the engine fairings.
    /** @param {number} x @param {number} y */
    function skinZ(x, y) {
        const [, cy, ry, rz] = sectionAt(stations, x);
        let z = rz * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2));
        if (x >= fairing[0][0] && x <= fairing[fairing.length - 1][0]) {
            const [, cy, ry, rz] = sectionAt(fairing, x);
            if (Math.abs(y - cy) < ry)
                z = Math.max(
                    z,
                    0.65 + rz * Math.sqrt(1 - ((y - cy) / ry) ** 2)
                );
        }
        if (
            x >= intakeStations[0][0] &&
            x <= intakeStations[intakeStations.length - 1][0]
        ) {
            const [, cy, cz, hy, hz] = sectionAt(intakeStations, x);
            const dy = (y - cy) / hy;
            const index = outerWall.findIndex(([height]) => height <= dy);
            if (index >= 0 && dy <= 1) {
                const [y1, z1] = outerWall[index];
                const [y0, z0] = outerWall[Math.max(0, index - 1)];
                const t = index ? (dy - y0) / (y1 - y0) : 0;
                z = Math.max(z, cz + hz * THREE.MathUtils.lerp(z0, z1, t));
            }
        }
        return z + 0.012;
    }
    /** @param {THREE.BufferGeometry} geometry @param {number} side */
    function conformMarking(geometry, side) {
        const positions = geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++)
            positions.setZ(
                i,
                side * skinZ(positions.getX(i), positions.getY(i))
            );
        geometry.computeVertexNormals();
    }
    // The upper fuselage is built around the cockpit opening below.
    shell(mainBody, Math.PI, Math.PI * 2, bellyPaint);
    // The period IIAF photo shows a dark green nose behind the black radome.
    shell(forebody, 0, Math.PI * 2, noseGreen);
    const radome = [
        forebody[forebody.length - 1],
        [6.96, 0.85, 0.462, 0.483],
        [7.56, 0.817, 0.388, 0.411],
        [8.14, 0.786, 0.301, 0.321],
        [8.69, 0.761, 0.209, 0.224],
        [9.14, 0.746, 0.122, 0.132],
        [9.46, 0.741, 0.061, 0.066],
        [9.67, 0.74, 0.022, 0.024]
    ];
    shell(radome, 0, Math.PI * 2, dark);
    // A shallow chin fairing merges into the nose underside. The M61 housing
    // is not a separate cylindrical pod hanging below the fuselage.
    const gun = shell(
        [
            [4.2, 0.59, 0.035, 0.07],
            [4.7, 0.58, 0.1, 0.17],
            [5.4, 0.58, 0.13, 0.21],
            [6.6, 0.63, 0.13, 0.2],
            [7.5, 0.69, 0.1, 0.16]
        ],
        0,
        Math.PI * 2,
        underside
    );
    gun.name = 'F-4E gun fairing';
    const muzzle = shell(
        [
            [7.5, 0.69, 0.1, 0.16],
            [7.72, 0.7, 0.085, 0.14],
            [7.76, 0.7, 0.015, 0.025]
        ],
        0,
        Math.PI * 2,
        dark
    );
    muzzle.name = 'F-4E gun muzzle';
    const noseProbe = shell(
        [
            [9.665, 0.74, 0.022, 0.024],
            [10.05, 0.74, 0.003, 0.003]
        ],
        0,
        Math.PI * 2,
        dark
    );
    noseProbe.name = 'Nose probe';
    const canopy = new THREE.Group();
    airplane.add(canopy);
    // The two closed hoods share one flowing roof line, rising aft from the
    // windscreen and blending into the spine without a dip between the seats.
    /** Upper skin height at a canopy attachment point.
     * @param {number} x @param {number} z */
    function cockpitSkinY(x, z) {
        const i = Math.max(
            1,
            stations.findIndex((row) => row[0] >= x)
        );
        const a = stations[i - 1],
            b = stations[i];
        const t = (x - a[0]) / (b[0] - a[0]);
        const height = (/** @type {number[]} */ row) =>
            row[1] + row[2] * Math.sqrt(Math.max(0, 1 - (z / row[3]) ** 2));
        return THREE.MathUtils.lerp(height(a), height(b), t);
    }
    const glazing = [
        [-0.4, 1.86, 0.16, 0.003],
        [0.1, 1.86, 0.43, 0.53],
        [1.05, 1.86, 0.55, 0.58],
        [1.65, 1.86, 0.55, 0.59],
        [2.08, 1.86, 0.53, 0.58],
        [2.45, 1.86, 0.5, 0.56],
        [3.05, 1.86, 0.43, 0.52],
        [3.65, 1.86, 0.32, 0.46],
        [4.12, 1.86, 0.18, 0.34],
        [4.6, 1.86, 0.025, 0.003]
    ];
    for (let i = 0; i < glazing.length; i++) {
        const row = glazing[i];
        const roof = row[1] + row[2];
        row[1] = cockpitSkinY(row[0], row[3]) - 0.018;
        row[2] =
            i === glazing.length - 1 ? 0.012 : Math.max(0.012, roof - row[1]);
    }
    // Cut the opaque upper skin at the sill so the crew is visible from the side.
    // Sample both sets of stations to retain the original fuselage contour.
    const xs = [
        ...new Set([...mainBody.map((s) => s[0]), ...glazing.map((g) => g[0])])
    ].sort((a, b) => a - b);
    /** @param {number[][]} rows @param {number} x */
    function sectionAt(rows, x) {
        const i = rows.findIndex((r) => r[0] >= x);
        if (i <= 0) return rows[i === 0 ? 0 : rows.length - 1];
        const a = rows[i - 1],
            b = rows[i],
            t = (x - a[0]) / (b[0] - a[0]);
        return a.map((v, k) => THREE.MathUtils.lerp(v, b[k], t));
    }
    const skin = xs.map((x) => sectionAt(stations, x));
    /** @param {number[]} row */
    function sillAngle(row) {
        if (row[0] < glazing[0][0]) return Math.PI / 2;
        const width = sectionAt(glazing, row[0])[3];
        return Math.acos(Math.min(1, width / row[3]));
    }
    shell(skin, 0, sillAngle, paint);
    shell(skin, (row) => Math.PI - sillAngle(row), Math.PI, paint);
    // A recessed tub meets the sill and leaves room for shoulders and seat backs.
    const well = glazing.map(([x, y, , z]) => [
        [x, y, z],
        [x, y - 0.35, z * 0.72],
        [x, y - 0.35, -z * 0.72],
        [x, y, -z]
    ]);
    const tubVertices = [];
    for (let i = 1; i < well.length; i++)
        for (let k = 0; k < 3; k++) {
            const a = well[i - 1][k],
                b = well[i][k],
                c = well[i][k + 1],
                d = well[i - 1][k + 1];
            tubVertices.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
    const tub = new THREE.BufferGeometry();
    tub.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(tubVertices, 3)
    );
    tub.computeVertexNormals();
    mesh(tub, intakeVoid, [0, 0, 0], canopy);
    // The coamings stand between the seats and ahead of the front pilot.
    for (const [x, y, w] of [
        [1.77, 1.971, 0.78],
        [3.62, 1.889, 0.62]
    ]) {
        const coaming = mesh(
            new THREE.BoxGeometry(0.2, 0.105, w),
            dark,
            [x, y, 0],
            canopy
        );
        coaming.rotation.z = -0.12;
    }
    const glazingMesh = shell(glazing, 0, Math.PI, glass);
    glazingMesh.name = 'Tandem canopy glazing';
    glazingMesh.castShadow = false;
    glazingMesh.renderOrder = 2;
    airplane.remove(glazingMesh);
    canopy.add(glazingMesh);
    for (const [x, y, radiusY, radiusZ] of [
        glazing[1],
        glazing[4],
        glazing[7]
    ]) {
        const frame = mesh(
            new THREE.TorusGeometry(1, 0.022, 8, 40, Math.PI),
            dark,
            [x, y, 0],
            canopy
        );
        frame.rotation.y = Math.PI / 2;
        frame.scale.set(radiusZ, radiusY, 1.65);
    }
    // Two windscreen posts meet the forward bow and follow the glass to its sill.
    for (const side of [-1, 1]) {
        const points = [glazing[7], glazing[8]].map(([x, y, ry, rz], i) => {
            const angle = i === 0 ? 1.1 : 0.82;
            return new THREE.Vector3(
                x,
                y + ry * Math.sin(angle),
                side * rz * Math.cos(angle)
            );
        });
        const [x, y, , rz] = sectionAt(glazing, 4.42);
        points.push(new THREE.Vector3(x, y + 0.012, side * rz));
        mesh(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(points),
                8,
                0.013,
                6,
                false
            ),
            dark,
            [0, 0, 0],
            canopy
        );
    }
    const pilot = createPhantomCrew();
    pilot.name = 'Front cockpit crew';
    pilot.position.set(2.98, 2.127, 0);
    const rearCrew = pilot.clone();
    rearCrew.name = 'Rear cockpit crew';
    rearCrew.position.set(1.02, 2.235, 0);
    canopy.add(pilot, rearCrew);
    const flame = new THREE.Group();
    airplane.add(flame);
    flame.visible = false;
    flame.name = 'Twin afterburners';
    const exits = [];
    const nozzle = createPhantomNozzle();
    const heatShield = new THREE.MeshStandardMaterial({
        color: 0x89857a,
        metalness: 0.39,
        roughness: 0.58,
        side: THREE.DoubleSide
    });
    const inletWall = new THREE.MeshStandardMaterial({
        color: 0x4d4a3e,
        roughness: 0.86,
        side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
        // A swept lip turns back into the inlet, with the dark end recessed
        // inside the trunk. The outer wall and rim meet along the same ring.
        /** @param {number[]} station @param {number} sweep */
        function inletRing([x, y, z, halfY, halfZ], sweep, shoulder = 0) {
            return inletProfile.map(([dy, dz]) => {
                // Carry the inboard roof under the fuselage skin. Its outer
                // edge then descends toward the lip without a raised corner.
                const inboard = dy > 0.9 ? Math.max(0, -dz) : 0;
                const tuck = shoulder * inboard ** 4;
                return [
                    x + sweep * (0.1 * dy - 0.055 * dz) - 0.08 * tuck,
                    y + dy * halfY + 0.145 * tuck,
                    side * (z + dz * halfZ - 0.3 * tuck)
                ];
            });
        }
        /** @param {number[][][]} rings @param {THREE.Material} finish */
        function joinRings(
            rings,
            finish,
            firstEdge = 0,
            endEdge = inletProfile.length
        ) {
            const geometry = new THREE.BufferGeometry(),
                indices = [];
            const count = inletProfile.length;
            for (let row = 1; row < rings.length; row++)
                for (let i = firstEdge; i < endEdge; i++) {
                    const a = (row - 1) * count + i,
                        b = (row - 1) * count + ((i + 1) % count);
                    if (side > 0)
                        indices.push(a, b, b + count, a, b + count, a + count);
                    else indices.push(a, b + count, b, a, a + count, b + count);
                }
            geometry.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(rings.flat(2), 3)
            );
            geometry.setIndex(indices);
            geometry.computeVertexNormals();
            return mesh(geometry, finish, [0, 0, 0]);
        }
        const outer = intakeStations.map((station, i) =>
            inletRing(station, [0, 0, 0.32, 1][i], 1)
        );
        const intake = joinRings(outer, paint);
        intake.name = 'Intake trunk';
        intake.userData.side = side;
        const lip = inletRing([3.75, 1.04, 1.155, 0.555, 0.274], 1, 0.8);
        const inside = inletRing([3.71, 1.055, 1.161, 0.5, 0.166], 1);
        const recess = inletRing([3.29, 1.058, 1.171, 0.47, 0.151], 0.65);
        // Continue the fuselage paint over the inboard shoulder. Only the
        // exposed rim carries the splitter finish.
        joinRings([outer[outer.length - 1], lip], paint);
        joinRings([lip, inside], paint, 0, 3);
        joinRings([lip, inside], intakeBrown, 3);
        joinRings([inside, recess], inletWall);
        foil(recess, intakeVoid);
        // In plan the forward edge angles in toward the nose. In profile
        // it tracks the shallow sweep of the intake lip.
        const shape = new THREE.Shape(
            [
                [3.62, 0.5],
                [4.25, 0.5],
                [4.34, 0.54],
                [4.47, 1.45],
                [4.42, 1.505],
                [3.82, 1.515],
                [3.68, 1.48]
            ].map(([x, y]) => new THREE.Vector2(x, y))
        );
        const plate = new THREE.ExtrudeGeometry(shape, {
            depth: 0.035,
            bevelEnabled: true,
            bevelThickness: 0.008,
            bevelSize: 0.014,
            bevelSegments: 2
        });
        const vertices = plate.getAttribute('position');
        for (let i = 0; i < vertices.count; i++)
            vertices.setZ(
                i,
                vertices.getZ(i) - 0.18 * (vertices.getX(i) - 3.73)
            );
        plate.computeVertexNormals();
        const splitter = mesh(plate, intakeBrown, [0, 0, side * 0.947]);
        splitter.scale.z = side;
        const metal = shell(fairing.slice(0, 4), 0, Math.PI * 2, heatShield);
        metal.position.z = side * 0.65;
        const shoulder = shell(fairing.slice(3), 0, Math.PI * 2, paint);
        shoulder.position.z = metal.position.z;
        const outlet = nozzle.clone();
        outlet.name = 'Exhaust nozzle';
        outlet.position.set(-8.36, 0.9, side * 0.65);
        outlet.castShadow = outlet.receiveShadow = true;
        airplane.add(outlet);
        exits.push(outlet.position.clone().add(new THREE.Vector3(-0.01, 0, 0)));
        for (const panel of [
            {
                name: 'Inner wing',
                stations: [
                    [2, -4.4, 0.65, 0.7, 0.22],
                    [-1.8, -5, 0.65, 4.1, 0.12]
                ],
                seams: [0.11, 0.86]
            },
            {
                name: 'Outer wing',
                stations: [
                    [-1.8, -5, 0.65, 4.1, 0.12],
                    [-3.5, -5.4, 1.2, 5.85, 0.055]
                ],
                seams: [0.92]
            },
            {
                name: 'Stabilator',
                stations: [
                    // Trim the buried root at the fairing so it cannot cross the exhaust recess.
                    [-5.714, -8.007, 0.92, 1.2365, 0.10275],
                    [-7.1, -8.7, 0.15, 3.2, 0.045]
                ],
                seams: [0.7]
            }
        ]) {
            const geometry = phantomPanelGeometry(
                panel.stations,
                panel.seams,
                side,
                panel.name !== 'Inner wing'
            );
            mesh(geometry.top, wingPaint, [0, 0, 0]).name = panel.name;
            mesh(geometry.lower, bellyPaint, [0, 0, 0]);
        }
        // Green outer ring, white middle and red center; no post-1979 emblem.
        for (const [inner, outer, color] of [
            [0.39, 0.58, 0x356e47],
            [0.2, 0.39, 0xeee8d5],
            [0, 0.2, 0xb34335]
        ]) {
            const circle = mesh(
                new THREE.RingGeometry(inner, outer, 32),
                new THREE.MeshStandardMaterial({
                    color,
                    roughness: 0.86,
                    polygonOffset: true,
                    polygonOffsetFactor: -1,
                    polygonOffsetUnits: -1
                }),
                [-2.6, 0.65, side * 3]
            );
            circle.castShadow = false;
            circle.rotation.x = -Math.PI / 2;
            circle.name = 'Iranian roundel';
        }
        for (const [inner, outer, color] of [
            [0.2, 0.3, 0x356e47],
            [0.1, 0.2, 0xeee8d5],
            [0, 0.1, 0xb34335]
        ]) {
            const geometry = new THREE.RingGeometry(inner, outer, 64, 6);
            geometry.translate(-5.4, 1.3, 0);
            conformMarking(geometry, side);
            const roundel = mesh(
                geometry,
                new THREE.MeshStandardMaterial({
                    color,
                    roughness: 0.86,
                    side: THREE.DoubleSide
                }),
                [0, 0, 0]
            );
            roundel.name = 'Fuselage roundel';
            roundel.castShadow = false;
        }
    }
    const fin = new THREE.Shape([
        new THREE.Vector2(-7.8, 1),
        new THREE.Vector2(-7.6, 4.7),
        new THREE.Vector2(-5.7, 4.7),
        new THREE.Vector2(-3.4, 1)
    ]);
    mesh(
        new THREE.ExtrudeGeometry(fin, { depth: 0.14, bevelEnabled: false }),
        finPaint,
        [0, 0, -0.07]
    );
    // Period-style tricolor fin flash; IIAF letters belong on the fuselage
    // behind the intakes, as seen in the 1977 Shiraz photograph.
    // Continuous vector outlines keep the narrow block letters sharp at any zoom.
    const glyphs = {
        I: [
            [
                [0, 0],
                [0.065, 0],
                [0.065, 0.36],
                [0, 0.36]
            ]
        ],
        A: [
            [
                [0, 0],
                [0.07, 0],
                [0.115, 0.27],
                [0.16, 0],
                [0.23, 0],
                [0.16, 0.36],
                [0.07, 0.36]
            ],
            [
                [0.06, 0.1],
                [0.17, 0.1],
                [0.17, 0.16],
                [0.06, 0.16]
            ]
        ],
        F: [
            [
                [0, 0],
                [0.065, 0],
                [0.065, 0.15],
                [0.17, 0.15],
                [0.17, 0.21],
                [0.065, 0.21],
                [0.065, 0.3],
                [0.21, 0.3],
                [0.21, 0.36],
                [0, 0.36]
            ]
        ]
    };
    const lettering = new THREE.MeshStandardMaterial({
        roughness: 0.86,
        color: 0x171b17,
        side: THREE.DoubleSide
    });
    const caution = new THREE.MeshStandardMaterial({
        color: 0xaa4936,
        side: THREE.DoubleSide
    });
    const placard = new THREE.MeshStandardMaterial({
        color: 0xc49953,
        side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
        // Small painted canopy warnings based on the visible shapes in the period photo.
        for (const { material, points } of [
            {
                material: caution,
                points: [
                    [5.14, 1.42],
                    [4.85, 1.42],
                    [5.0, 1.23]
                ]
            },
            {
                material: placard,
                points: [
                    [5.16, 1.04],
                    [4.77, 1.04],
                    [4.77, 1.1],
                    [5.16, 1.1]
                ]
            }
        ]) {
            const shape = new THREE.Shape(
                points.map(([x, y]) => new THREE.Vector2(x, y))
            );
            const outline = new THREE.ShapeGeometry(shape);
            const patch = new TessellateModifier(0.045, 6).modify(outline);
            outline.dispose();
            conformMarking(patch, side);
            mesh(patch, material, [0, 0, 0]).castShadow = false;
        }
        const label = new THREE.Group();
        label.name = 'IIAF';
        airplane.add(label);
        let offset = 0;
        for (const char of 'IIAF') {
            const outlines = glyphs[/** @type {keyof typeof glyphs} */ (char)];
            for (const outline of outlines) {
                const shape = new THREE.Shape(
                    outline.map(
                        ([x, y]) =>
                            new THREE.Vector2(
                                0.15 + side * (offset + x - 0.36),
                                0.84 + y
                            )
                    )
                );
                const outlineGeometry = new THREE.ShapeGeometry(shape);
                const geometry = new TessellateModifier(0.045, 6).modify(
                    outlineGeometry
                );
                outlineGeometry.dispose();
                conformMarking(geometry, side);
                const letter = mesh(geometry, lettering, [0, 0, 0], label);
                letter.castShadow = false;
            }
            offset += char === 'I' ? 0.13 : 0.29;
        }
    }
    const gear = new THREE.Group(),
        gearLegs = [];
    airplane.add(gear);
    for (const [x, z] of [
        [4, 0],
        [-1.5, -1.7],
        [-1.5, 1.7]
    ]) {
        const leg = new THREE.Group();
        leg.position.set(x, 0.5, z);
        leg.userData.side = Math.sign(z);
        gear.add(leg);
        gearLegs.push(leg);
        mesh(
            new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8),
            underside,
            [0, -0.4, 0],
            leg
        );
        for (const wheelZ of z ? [0] : [-0.17, 0.17]) {
            const wheel = mesh(
                new THREE.CylinderGeometry(0.28, 0.28, z ? 0.25 : 0.16, 20),
                dark,
                [0, -0.72, wheelZ],
                leg
            );
            wheel.rotation.x = Math.PI / 2;
            const hub = mesh(
                new THREE.CircleGeometry(0.12, 16),
                underside,
                [0, -0.72, wheelZ + (z ? Math.sign(z) : 1) * 0.13],
                leg
            );
            hub.rotation.y = Math.PI / 2;
        }
        const door = mesh(
            new THREE.BoxGeometry(z ? 1.2 : 1.35, 0.055, z ? 0.36 : 0.3),
            underside,
            [-0.24, -0.15, z ? Math.sign(z) * 0.29 : 0.46],
            leg
        );
        door.rotation.x = z ? Math.sign(z) * 0.42 : 0.3;
        const brace = mesh(
            new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8),
            underside,
            [-0.25, -0.3, 0],
            leg
        );
        brace.rotation.z = -0.58;
    }
    const elevons = [-1, 1].map((side) =>
        mesh(new THREE.BoxGeometry(0.6, 0.09, 2), paint, [
            -4.7,
            0.64,
            side * 2.6
        ])
    );
    const brakes = [-1, 1].map((side) =>
        mesh(new THREE.BoxGeometry(1.1, 0.08, 0.7), paint, [
            -1,
            0.72,
            side * 1.8
        ])
    );
    const propeller = new THREE.Group();
    airplane.add(propeller);
    airplane.userData.jetParts = {
        gear,
        gearLegs,
        flame,
        animatePlume: createJetAfterburner(flame, exits, 1.1),
        elevons,
        brakes,
        canopy
    };
    // Project in aircraft space so adjacent panels sample the same paint field.
    airplane.updateMatrixWorld(true);
    const point = new THREE.Vector3();
    const charts = new Map([
        [paint, paintCharts.body],
        [wingPaint, paintCharts.wing],
        [bellyPaint, paintCharts.belly],
        [finPaint, paintCharts.fin]
    ]);
    airplane.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const chart = charts.get(object.material);
        if (!chart) return;
        const [left, bottom, width, height] = chart;
        const positions = object.geometry.getAttribute('position');
        const uv = new Float32Array(positions.count * 2);
        for (let i = 0; i < positions.count; i++) {
            point
                .fromBufferAttribute(positions, i)
                .applyMatrix4(object.matrixWorld);
            let across = point.z;
            if (object.material === paint) across += point.y * 0.72;
            if (object.material === finPaint) across = point.y;
            uv[i * 2] = (point.x - left) / width;
            uv[i * 2 + 1] = (across - bottom) / height;
        }
        object.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    });
    const rig = airplane.userData.jetParts;
    const live = new Set([
        propeller,
        rig.gear,
        rig.flame,
        rig.canopy,
        rig.rudder,
        ...rig.elevons,
        ...rig.brakes
    ]);
    for (const part of airplane.children)
        if (!live.has(part)) part.userData.originalSkin = true;
    return { airplane, propeller };
}
// Both jets intentionally share arcade systems; this is not a flight-training model.
export const updatePhantom = updateMirage;
