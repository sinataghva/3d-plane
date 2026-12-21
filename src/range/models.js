import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { storeGeometry, storeMarkings } from '../aircraft/storeGeometry.js';
import { clipToTerrain } from '../scenery/groundDetail.js';
import {
    TV_VIEW_RANGE,
    circuit,
    field,
    city,
    roofDrop,
    wingHeights,
    wingDepths
} from './mission.js';

// Bake the small colored details into one draw call per independent piece.
function assembly(rgba = false) {
    /** @type {number[]} */ const pos = [];
    /** @type {number[]} */ const colors = [];
    /** @type {number[]} */ const normals = [];
    /** @param {T.BufferGeometry} shape @param {number} color @param {number} x @param {number} y @param {number} z */
    function add(shape, color, x, y, z, rx = 0, ry = 0, rz = 0) {
        shape.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
        const c = new T.Color(color),
            p = shape.attributes.position,
            n = shape.attributes.normal;
        for (let i = 0; i < (shape.index?.count ?? p.count); i++) {
            const k = shape.index?.getX(i) ?? i;
            pos.push(p.getX(k), p.getY(k), p.getZ(k));
            normals.push(n.getX(k), n.getY(k), n.getZ(k));
            colors.push(c.r, c.g, c.b);
            if (rgba) colors.push(1);
        }
        shape.dispose();
    }
    /** @param {number} c @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d */
    function box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
        add(new T.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
    }
    function mesh() {
        const g = new T.BufferGeometry();
        for (const [name, arr] of Object.entries({
            position: pos,
            normal: normals,
            color: colors
        }))
            g.setAttribute(
                name,
                new T.Float32BufferAttribute(
                    arr,
                    rgba && name === 'color' ? 4 : 3
                )
            );
        return new T.Mesh(
            g,
            new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
        );
    }
    return {
        add,
        box,
        mesh,
        get vertexCount() {
            return pos.length / 3;
        }
    };
}

export function maverickModel() {
    const paint = 0xe3e4da,
        trim = 0xb3b6ac,
        metal = 0x60666a,
        seal = 0x202426,
        gold = 0xe8a631,
        brown = 0x8c4c33;
    const geometry = storeGeometry(
        [
            [-1.1, 0, seal],
            [-1.11, 0.062, seal],
            [-1.214, 0.099, seal],
            [-1.216, 0.11, metal],
            [-1.213, 0.139, metal],
            [-1.197, 0.15, trim],
            [-1.185, 0.152, paint],
            [-0.929, 0.152, paint],
            [-0.925, 0.152, metal],
            [-0.917, 0.152, metal],
            [-0.914, 0.152, paint],
            [-0.812, 0.152, paint],
            [-0.811, 0.152, brown],
            [-0.764, 0.152, brown],
            [-0.763, 0.152, paint],
            [0.228, 0.152, paint],
            [0.231, 0.152, metal],
            [0.238, 0.152, metal],
            [0.241, 0.152, paint],
            [0.705, 0.152, paint],
            [0.706, 0.152, gold],
            [0.769, 0.152, gold],
            [0.77, 0.152, paint],
            [0.965, 0.152, paint],
            [0.97, 0.15, metal],
            [0.979, 0.15, metal],
            [0.984, 0.152, paint],
            [1.088, 0.152, paint],
            [1.095, 0.154, trim],
            [1.128, 0.154, trim],
            [1.13, 0.154, metal],
            [1.17, 0.151, metal],
            [1.183, 0.143, seal],
            [1.183, 0.132, seal],
            [1.182, 0, seal]
        ],
        [
            {
                color: paint,
                outline: [
                    [-0.825, 0.143],
                    [-0.782, 0.338],
                    [-0.719, 0.355],
                    [-0.581, 0.355],
                    [0.518, 0.155],
                    [0.52, 0.143]
                ]
            },
            {
                color: trim,
                outline: [
                    [-1.19, 0.144],
                    [-1.191, 0.349],
                    [-1.044, 0.349],
                    [-0.854, 0.149],
                    [-0.856, 0.144]
                ]
            }
        ]
    );
    const model = new T.Mesh(
        geometry,
        new T.MeshStandardMaterial({
            vertexColors: true,
            map: storeMarkings('AGM-65'),
            roughness: 0.48,
            metalness: 0.18
        })
    );
    model.name = 'AGM-65 Maverick';
    const lens = new T.Mesh(
        new T.SphereGeometry(
            0.138,
            32,
            12,
            0,
            Math.PI * 2,
            0,
            Math.PI / 2
        ).rotateZ(-Math.PI / 2),
        new T.MeshStandardMaterial({
            color: 0x142932,
            metalness: 0.52,
            roughness: 0.13
        })
    );
    lens.position.x = 1.1825;
    model.add(lens);
    return model;
}

function armor() {
    const { add, box, mesh } = assembly();
    const dark = 0x32322a,
        sand = 0x938258;
    box(sand, 0, 1.6, 0, 8.4, 1.75, 4.4);
    for (const s of [-1, 1]) {
        box(dark, 0, 0.92, s * 2.15, 8.3, 1.8, 0.89);
        for (let i = -3; i <= 3; i++)
            add(
                new T.CylinderGeometry(0.56, 0.56, 0.14, 10),
                0x685e42,
                i * 1.14,
                0.86,
                s * 2.62,
                Math.PI / 2
            );
        box(0x73684b, 0, 2, s * 2.3, 8.8, 0.25, 1.1);
        for (let i = -3; i <= 3; i++)
            box(
                i % 2 ? 0xa38c61 : 0x756b48,
                i * 1.17,
                1.77,
                s * 2.68,
                1.1,
                0.72,
                0.16
            );
        box(0xffdf8d, 4.24, 2, s * 1.7, 0.1, 0.32, 0.5);
    }
    add(new T.CylinderGeometry(1.8, 2.32, 1.55, 8), 0x857348, 0.2, 3, 0);
    add(new T.CylinderGeometry(0.62, 0.67, 0.34, 10), dark, -0.27, 3.9, 0.55);
    box(0x665a40, 3.6, 3.24, 0, 5.6, 0.32, 0.32, 0, 0, 0.035);
    box(dark, 6.25, 3.33, 0, 0.65, 0.42, 0.42);
    box(0xefb44a, 0, 3.81, -0.65, 2.3, 0.04, 0.32);
    for (let i = 0; i < 5; i++)
        box(dark, -3 + i * 0.24, 2.51, 0, 0.1, 0.15, 2.2);
    return mesh();
}

function shed() {
    const { box, mesh } = assembly();
    box(0xaba58e, 0, 3, 0, 33, 10, 21);
    for (const s of [-1, 1]) {
        box(0x713e2e, 0, 9, s * 5.6, 35, 0.6, 11.9, s * 0.22);
        for (let i = -17; i <= 17; i += 2)
            box(0xba6944, i, 9.33, s * 5.6, 0.26, 0.23, 11.7, s * 0.22);
        for (let i = -16; i <= 16; i += 4)
            box(0x746e5a, i, 3.8, s * 10.6, 0.32, 8, 0.35);
        box(0x333d39, s * 16.6, 3.3, 0, 0.28, 6.8, 14);
        box(0x737968, s * 16.84, 3.25, 3.5, 0.24, 6.6, 7);
        box(0xf6c75a, 0, 6.3, s * 10.8, 33, 1, 0.25);
    }
    return mesh();
}

/** @param {number} i */
function office(i) {
    // Bake the bays into a single draw call. A morph target lets the roof,
    // rooftop equipment and matching facade fall together in each bay.
    // Three.js expects RGBA vertex colors for the color morph shader.
    const building = assembly(true);
    const { box } = building;
    const bays = [];
    const w = 34 / 8,
        d = 30 / 7;
    for (let column = 0; column < 8; column++) {
        for (let row = 0; row < 7; row++) {
            const x = (column - 3.5) * w,
                z = (row - 3) * d;
            const side = column === 0 ? -1 : column === 7 ? 1 : 0;
            const front = row === 0 ? -1 : row === 6 ? 1 : 0;
            const drop = roofDrop(i, column, row);
            box(side || front ? 0xc5ac87 : 0x554b41, x, 5, z, w, 19, d);
            box(
                0xf0d6aa,
                x + side * 0.25,
                14.7,
                z + front * 0.25,
                w + Math.abs(side) * 0.5,
                1,
                d + Math.abs(front) * 0.5
            );
            box(
                0xa99679,
                x - side * 0.5,
                15.3,
                z - front * 0.5,
                w - Math.abs(side),
                0.5,
                d - Math.abs(front)
            );
            if (row === 1 && column >= 1 && column <= 3)
                box(0xd0bea0, x, 16, z, 3, 1.1, 3.5);
            if ((column === 4 || column === 5) && (row === 4 || row === 5)) {
                box(0xe7d9ba, x, 16, z, w, 2, d);
                for (const offset of [-1.25, 0, 1.25])
                    box(0x877761, x + offset, 17.1, z, 0.45, 0.28, 3);
            }
            if (front) {
                for (const y of [3, 7, 11]) {
                    box(0x344746, x, y, 15 * front, 2.3, 2.4, 0.4);
                    box(0x937759, x, y + 1.6, 15 * front, w, 0.38, 1);
                }
                box(0x246862, x, 13.8, 15 * front, w, 0.65, 0.5);
            }
            if (side)
                for (const y of [3, 7, 11])
                    box(0x344746, 17 * side, y, z, 0.4, 2.4, 2.3);
            if (i === 4 && front === 1 && !side) {
                box(0xecd9b2, x, 6.7, 17, 1.4, 13.4, 1.4);
                box(0xe2c699, x, 13.4, 17, w, 1.5, 6);
                box(0x27635f, x, 14.4, 17, w, 0.65, 6.4);
            }
            bays.push({ end: building.vertexCount, x, z, drop });
        }
    }
    if (i === 4)
        for (let n = 0; n < 4; n++)
            box(0xcbb693, 0, 0.7 - 0.16 * n, 19 + n, 27, 0.9, 1.2);

    const wing = building.mesh();
    const g = wing.geometry;
    const fallen = g.attributes.position.clone();
    const scorched = g.attributes.color.clone();
    let v = 0;
    for (const { end, x, z, drop } of bays) {
        const tilt = 0.48 * Math.sin(drop);
        const shade = Math.max(0.035, 0.42 - 0.022 * drop);
        for (; v < end; v++) {
            const slope =
                tilt * (fallen.getX(v) - x) +
                0.35 * Math.cos(drop) * (fallen.getZ(v) - z);
            fallen.setY(v, fallen.getY(v) - drop + slope);
            scorched.setXYZ(
                v,
                scorched.getX(v) * shade,
                scorched.getY(v) * shade,
                scorched.getZ(v) * shade
            );
        }
    }
    const buckled = new T.BufferGeometry().setAttribute('position', fallen);
    buckled.computeVertexNormals();
    g.morphAttributes.normal = [buckled.attributes.normal];
    g.morphAttributes.position = [fallen];
    g.morphAttributes.color = [scorched];
    wing.updateMorphTargets();
    wing.scale.y = wingHeights[i];
    wing.scale.z = wingDepths[i];
    return wing;
}

// Leave a recognizable hull and a slumped turret on the track.
function wreckedArmor() {
    const { add, box, mesh } = assembly();
    box(0x302e28, 0, 1.08, 0, 8.5, 1.52, 4.2, 0.07, 0, 0.07);
    box(0x151819, 0, 0.65, -2.16, 8.3, 1.3, 0.86);
    box(0x1c1b19, 1, 0.44, 2.7, 6.1, 0.84, 0.94, 0, -0.23);
    add(
        new T.CylinderGeometry(1.63, 2.1, 1.48, 8),
        0x484035,
        -0.4,
        2.1,
        0.5,
        0.41,
        0,
        -0.19
    );
    box(0x201c18, 3.8, 1.66, 0.4, 5.6, 0.35, 0.36, 0, 0, -0.31);
    for (let i = 0; i < 5; i++)
        box(
            0x2d2621,
            Math.cos(i * 4) * 6,
            0.14,
            Math.sin(i * 4) * 4.3,
            1.35,
            0.36,
            0.7,
            0,
            i,
            0.1
        );
    return mesh();
}

/** @param {number} scale @param {number} seed */
function rubble(scale, seed) {
    const { box, mesh } = assembly();
    const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    box(0x382f28, 0, -0.8, 0, scale * 1.06, 2, scale * 0.76);
    for (let i = 0; i < 58; i++) {
        const x = (rnd() - 0.5) * scale,
            z = (rnd() - 0.5) * scale * 0.85;
        box(
            [0x4c433b, 0x302d28, 0x907965, 0x6a5646][i % 4],
            x,
            0.38 + rnd() * scale * 0.045,
            z,
            scale * (0.1 + 0.19 * rnd()),
            scale * 0.059,
            scale * 0.14,
            rnd() - 0.5,
            rnd() * 3,
            rnd() - 0.5
        );
    }
    for (const s of [-1, 1])
        box(
            0x332f2c,
            s * scale * 0.32,
            scale * 0.102,
            0,
            0.48,
            scale * 0.26,
            0.58,
            0.41,
            s * 0.7,
            0.28
        );
    return mesh();
}

// Paint adjacent strips on a single surface. The wheel marks share their
// boundaries with the dirt instead of competing with a second layer of dirt.
/** @param {(x:number,z:number)=>number} height @param {import('../scenery/geography.js').Geography} world */
export function track(height, world) {
    const geo = new T.BufferGeometry();
    /** @type {number[]} */ const positions = [];
    /** @type {number[]} */ const colors = [];
    /** @param {(a:number,r:number)=>number[]} point @param {number} inner @param {number} outer @param {number} color */
    function ribbon(point, inner, outer, color) {
        const c = new T.Color(color);
        for (let i = 0; i < 192; i++) {
            const a = (i * Math.PI) / 96,
                b = (((i + 1) % 192) * Math.PI) / 96;
            const corners = [
                point(a, inner),
                point(a, outer),
                point(b, outer),
                point(b, inner)
            ];
            for (const [x, z] of clipToTerrain(corners, world)) {
                positions.push(x, height(x, z) + 0.085, z);
                colors.push(c.r, c.g, c.b);
            }
        }
    }
    const edges = [-18, -3.4, -1.2, 1.2, 3.4, 18];
    for (let i = 1; i < edges.length; i++)
        ribbon(circuit, edges[i - 1], edges[i], i % 2 ? 0xaa8459 : 0x805f41);
    for (const x of [-128, 128])
        for (const z of [-80, 80]) {
            /** @param {number} a @param {number} r */
            const ring = (a, r) => [
                field.x + x + Math.cos(a) * r,
                field.z + z + Math.sin(a) * r
            ];
            ribbon(ring, 36.2, 39.8, 0xfff1cb);
            ribbon(ring, 27.7, 32.3, 0xb04725);
        }
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    return new T.Mesh(
        geo,
        new T.MeshBasicMaterial({
            vertexColors: true,
            side: T.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -2
        })
    );
}
/** @param {T.Scene} scene @param {ReturnType<typeof import('./mission.js').createMission>} mission @param {(x:number,z:number)=>number} height @param {import('../scenery/geography.js').Geography} world */
export function rangeModels(scene, mission, height, world) {
    const range = new T.Group(),
        compound = new T.Group();
    scene.add(range, compound);
    range.add(track(height, world));
    const base = assembly(true);
    base.box(0xb2a58c, 0, -3, 0, 138, 6, 108);
    for (const s of [-1, 1]) {
        base.box(0xbda787, 0, 1.6, s * 54, 140, 3.8, 1.5);
        base.box(0xbda787, s * 69, 1.6, 0, 1.5, 3.8, 109);
        for (let j = -5; j <= 5; j++) {
            if (j === 0) continue;
            const x = j * 11.7,
                z = s * 44;
            base.box(0x668054, x, 0.16, z, 10, 0.3, 13);
            base.box(0x624b3c, x, 2, z, 0.86, 5, 0.86);
            base.add(
                new T.DodecahedronGeometry(3.4 + Math.cos(j)),
                j % 2 ? 0x435e35 : 0x5b733c,
                x,
                5.1,
                z
            );
            base.add(
                new T.ConeGeometry(1.7, 8 + Math.sin(j) * 1.5, 7),
                0x2d553f,
                x + 4,
                4.2,
                z - 3
            );
        }
        for (let j = -3; j <= 3; j++) {
            base.box(0x658153, s * 61, 0.2, j * 10, 8, 0.35, 9);
            base.add(
                new T.ConeGeometry(2.6, 10, 7),
                0x385c40,
                s * 61,
                5,
                j * 10
            );
        }
        for (let j = -6; j <= 6; j++)
            base.box(0xd4bea0, j * 11, 2, s * 54, 2.4, 5, 2.4);
        base.box(0x346766, 0, 2.5, s * 54, 11, 5, 2);
        base.box(0xe7cf9f, 0, 5.2, s * 54, 13, 1, 3);
        base.box(0x58999a, 0, 0.24, s * 43, 6, 0.35, 10);
    }
    const grounds = base.mesh();
    compound.add(grounds);
    // During normal flight, all six wings are static. Submit them and the
    // courtyard together so entering their range doesn't compile a set of
    // separate morph shaders. Keep the original damage meshes for impacts.
    const intactParts = [grounds.geometry];
    compound.position.set(city.x, height(city.x, city.z) + 3, city.z);
    /** @type {{root:T.Group,whole:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,broken:T.Mesh,t:typeof mission.targets[number],i:number,dust:T.Mesh<T.IcosahedronGeometry,T.MeshBasicMaterial>[]}[]} */
    const pieces = [];
    for (const t of mission.targets) {
        const count = t.sections;
        for (let i = 0; i < count; i++) {
            const root = new T.Group();
            const whole = count > 1 ? office(i) : t.id <= 2 ? shed() : armor();
            const broken =
                count === 1 && t.id > 2
                    ? wreckedArmor()
                    : rubble(count > 1 ? 33 : 32, t.id * 101 + i);
            root.add(whole, broken);
            if (count === 1) {
                const assets = scene.userData.rangeAssets;
                const building = t.id <= 2;
                const intact = assets?.[building ? 'shed' : 'armor']?.clone();
                const ruin = assets?.[building ? 'rubble' : 'wreck']?.clone();
                if (intact && ruin) {
                    root.add(intact, ruin);
                    root.userData.damage = animateTarget(
                        intact,
                        ruin,
                        building
                    );
                }
            }
            if (count > 1) {
                compound.add(root);
                root.position.set(((i % 3) - 1) * 36, 0, i < 3 ? -17 : 17);
                const part = whole.geometry.clone();
                part.morphAttributes = {};
                part.scale(1, whole.scale.y, whole.scale.z);
                part.translate(root.position.x, 0, root.position.z);
                intactParts.push(part);
            } else range.add(root);
            broken.visible = false;
            const dust = [];
            if (t.moving) {
                for (let j = 0; j < 6; j++) {
                    const puff = new T.Mesh(
                        new T.IcosahedronGeometry(1, 1),
                        new T.MeshBasicMaterial({
                            color: 0xe6ca96,
                            transparent: true,
                            opacity: 0.18,
                            depthWrite: false
                        })
                    );
                    range.add(puff);
                    dust.push(puff);
                }
            }
            pieces.push({ root, whole, broken, t, i, dust });
        }
    }
    const intact = new T.Mesh(mergeGeometries(intactParts), grounds.material);
    intact.name = 'City compound · intact';
    compound.add(intact);
    for (const part of intactParts.slice(1)) part.dispose();
    const site = mission.targets.find((t) => t.sections > 1);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let time = 0;
    /** @param {T.Vector3} position @param {number} dt */
    return (position, dt, tv = false) => {
        // Include the full circuit when its nearest vehicle is just inside the limit.
        range.visible =
            mission.center.distanceTo(position) <
            (tv ? TV_VIEW_RANGE + 400 : 8000);
        // The intact skyline follows the normal camera frustum and fog.
        // Leave the separate camera's original range limit in effect.
        compound.visible =
            !tv || compound.position.distanceTo(position) < TV_VIEW_RANGE + 10;
        intact.visible = !site?.damage;
        grounds.visible = !intact.visible;
        time += dt;
        for (const { root, whole, broken, t, i, dust } of pieces) {
            root.visible =
                (t.sections === 1 || !intact.visible) &&
                (!tv || t.position.distanceTo(position) <= TV_VIEW_RANGE);
            const down = t.damage === t.max;
            if (whole.morphTargetInfluences) {
                const previous = whole.morphTargetInfluences[0];
                const damage =
                    reduced.matches || !t.damage
                        ? t.damageFraction
                        : Math.min(t.damageFraction, previous + dt * 1.3);
                whole.morphTargetInfluences[0] = damage;
                whole.material.color.setScalar(1 - 0.7 * damage);
                broken.visible = damage > 0;
                broken.scale.y = damage;
            }
            if (!down) root.userData.fall = undefined;
            else root.userData.fall ??= time;
            const f = down
                ? reduced.matches
                    ? 1
                    : Math.min(1, (time - (root.userData.fall ?? time)) / 0.62)
                : 0;
            whole.visible = !down || f < 1;
            whole.position.y = -f * f * (t.top + 7);
            whole.rotation.z = f * f * (i % 2 ? 0.32 : -0.32);
            if (t.sections > 1) continue;
            broken.visible = down;
            root.position.copy(t.position);
            root.rotation.y = t.yaw;
            if (root.userData.damage) {
                whole.visible = broken.visible = false;
                root.userData.damage(
                    f,
                    t.moving && !down && !reduced.matches ? time : 0
                );
            }
            dust.forEach((p, j) => {
                const f = (time * 0.48 + j / 6) % 1;
                p.visible = root.visible && !down && !reduced.matches;
                p.position
                    .set(-5 - 28 * f, 1 + 3 * f, Math.sin(j * 3))
                    .applyQuaternion(root.quaternion)
                    .add(root.position);
                p.scale.setScalar(1.6 + f * 4);
                p.material.opacity = 0.29 * (1 - f);
            });
        }
    };
}

/** Hinges run along the foot of each wall. All parts stay in target space.
 * @param {T.Group} intact @param {T.Group} ruin @param {boolean} building */
function animateTarget(intact, ruin, building) {
    const treads = intact.getObjectByName('treads');
    const sides = [-1, 1].map((s) => ({
        s,
        roof: intact.getObjectByName('roof' + s),
        wall: intact.getObjectByName('wall' + s),
        gable: intact.getObjectByName('gable' + s)
    }));
    return (/** @type {number} */ f, /** @type {number} */ travel) => {
        const collapse = f * f;
        intact.visible = f < (building ? 1 : 0.22);
        ruin.visible = building ? f > 0.28 : f >= 0.22;
        if (!building) {
            if (treads) treads.position.x = -((travel * 6) % 0.246);
            ruin.position.y =
                1.35 * Math.sin(Math.max(0, (f - 0.22) / 0.78) * Math.PI);
            return;
        }
        ruin.scale.y = Math.max(0.001, (f - 0.28) / 0.72);
        for (const { s, roof, wall, gable } of sides) {
            if (!roof || !wall || !gable) continue;
            const a = collapse * 1.52;
            wall.rotation.x = -s * a;
            wall.position.set(
                0,
                -10.51 * Math.sin(a),
                s * 10.51 * (1 - Math.cos(a))
            );
            gable.rotation.z = s * a;
            gable.position.set(
                s * 16.5 * (1 - Math.cos(a)),
                -16.5 * Math.sin(a),
                0
            );
            roof.rotation.x = -s * 0.39 * collapse;
            roof.rotation.z = 0.065 * f * s;
            roof.position.set(s * f, -10.1 * collapse, -s * 4 * collapse);
        }
    };
}
