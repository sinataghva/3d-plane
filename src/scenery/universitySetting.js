import { Batch } from './parisArchitecture.js';
import { regionalGeometry } from './regionalGeometry.js';
import * as THREE from 'three';
import { createRenderedHeight, clipToTerrain } from './groundDetail.js';

/** Local decorative campus planting; the cached Enghelab road stays untouched.
 * @param {import('./geography.js').Geography} world
 * @param {{x:number,z:number}} gate */
export function createUniversitySetting(world, gate) {
    const group = new THREE.Group();
    group.name = 'University campus trees and entrance gardens';
    const renderedHeight = createRenderedHeight(world);
    const height = (/** @type {number} */ x, /** @type {number} */ z) =>
        Math.max(world.height(x, z), renderedHeight(x, z));
    // The boundary follows Enghelab. Keep the centre leaves on their own
    // hinges and grade each outer bay independently along the sloping street.
    const fence = new Batch(),
        iron = 0x30443d,
        stone = 0xb6b1a2;
    const edge = (x = 0) =>
        -1.8 - Math.sign(x) * Math.max(0, Math.abs(x) - 18) * 0.027;
    const datum = (x = 0) => height(gate.x + x, gate.z + edge(x)) + 0.24;
    for (const s of [-1, 1]) {
        for (let i = 0; i < 24; i++) {
            const start = s * (i < 4 ? i * 4.5 : 18 + (i - 4) * 4);
            const end = start + s * (i < 4 ? 4.5 : 4);
            const x = (start + end) / 2,
                z = edge(x),
                y = datum(x);
            const outer = i >= 4;
            if (outer) {
                fence.block(
                    { x, z, w: 4.03, d: 0.48, angle: -0.027 },
                    y - 1,
                    1.36,
                    stone
                );
                fence.box(
                    start,
                    datum(start) - 0.62,
                    edge(start),
                    0.39,
                    3.54,
                    0.48,
                    0xcac1ab
                );
                fence.box(
                    start,
                    datum(start) + 2.92,
                    edge(start),
                    0.52,
                    0.16,
                    0.61,
                    stone
                );
            } else {
                fence.box(
                    start,
                    datum(start),
                    edge(start),
                    0.17,
                    2.95,
                    0.19,
                    iron
                );
            }
            for (const h of [outer ? 0.43 : 0.15, 1.04, 2.67])
                fence.bar(
                    [start, datum(start) + h, edge(start)],
                    [end, datum(end) + h, edge(end)],
                    0.12,
                    iron
                );
            const n = outer ? 15 : 23;
            for (let j = 0; j < n; j++) {
                const u = start + ((end - start) * (j + 0.5)) / n;
                fence.box(
                    u,
                    datum(u) + (outer ? 0.25 : 0),
                    edge(u),
                    0.065,
                    outer ? 2.54 : 2.86,
                    0.075,
                    iron
                );
            }
            if (outer && i % 2 === 0)
                fence.box(
                    x,
                    y - 0.15,
                    z - 1.12,
                    7.99,
                    1.55,
                    1.65,
                    i % 4 ? 0x476237 : 0x516f41
                );
        }
        // Low campus gatehouses behind the two outer leaves.
        const x = s * 22,
            y = datum(x);
        fence.box(x, y - 0.85, -6, 5.6, 2.01, 4.6, stone);
        fence.box(x, y + 1.16, -6, 5.5, 1.65, 4.5, 0x345665);
        for (let j = -2; j <= 2; j++)
            fence.box(x + j * 1.35, y + 1.16, -3.73, 0.11, 1.65, 0.11, stone);
        fence.box(x, y + 2.81, -6, 6.45, 0.36, 5.52, 0x737d78);
    }
    const boundary = new THREE.Mesh(
        regionalGeometry(fence),
        new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        })
    );
    boundary.position.set(gate.x, 0, gate.z);
    boundary.name = 'Enghelab campus railings';
    boundary.castShadow = boundary.receiveShadow = true;
    group.add(boundary);
    const ground = new THREE.PlaneGeometry(150, 110, 50, 44);
    ground.rotateX(-Math.PI / 2);
    const p = ground.attributes.position,
        colors = [];
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
            z = p.getZ(i) - 63;
        p.setXYZ(i, x, height(gate.x + x, gate.z + z) + 0.16, z);
        const path = Math.abs(x) < 5 || Math.abs(z + 20) < 3;
        const c = new THREE.Color(path ? 0xc1bba8 : 0x657d48);
        const edge = Math.min(75 - Math.abs(x), -8 - z, z + 118);
        colors.push(c.r, c.g, c.b, Math.min(1, Math.max(0, edge / 8)));
    }
    ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    ground.computeVertexNormals();
    const garden = new THREE.Mesh(
        ground,
        new THREE.MeshLambertMaterial({
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        })
    );
    garden.position.copy(boundary.position);
    garden.receiveShadow = true;
    group.add(garden);
    // Existing cached central BRT alignment, clipped to the entrance context.
    const busway = world.data.features.find((f) => f.id === 'w1339845018-0');
    if (busway) {
        const [a, b] = busway.points;
        const start = gate.x - 200,
            end = gate.x + 200;
        const zAt = (/** @type {number} */ x) =>
            a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
        const triangles = clipToTerrain(
            [
                [start, zAt(start) + 2.75],
                [end, zAt(end) + 2.75],
                [end, zAt(end) - 2.75],
                [start, zAt(start) - 2.75]
            ],
            world
        );
        const road = new THREE.BufferGeometry();
        road.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
                triangles.flatMap(([x, z]) => [
                    x - gate.x,
                    renderedHeight(x, z) + 0.09,
                    z - gate.z
                ]),
                3
            )
        );
        road.computeVertexNormals();
        const lane = new THREE.Mesh(
            road,
            new THREE.MeshLambertMaterial({
                color: 0x845f56,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -4,
                polygonOffsetUnits: -4
            })
        );
        lane.name = 'Enghelab central bus corridor';
        lane.position.copy(boundary.position);
        lane.receiveShadow = true;
        group.add(lane);
    }
    const spots = [];
    for (let row = 0; row < 6; row++)
        for (const side of [-1, 1])
            for (const offset of [24, 43, 65]) {
                const x =
                        gate.x +
                        side * (offset + Math.sin(row * 2 + offset) * 2),
                    z = gate.z - 14 - row * 17;
                if (world.obstacle(x, z, world.height(x, z) + 2) === 'building')
                    continue;
                spots.push({
                    x,
                    z,
                    y: height(x, z),
                    scale: 0.9 + 0.15 * Math.sin(offset + row)
                });
            }
    const trunks = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.28, 0.45, 6, 7),
        new THREE.MeshLambertMaterial({ color: 0x786348 }),
        spots.length
    );
    const crowns = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 1),
        new THREE.MeshLambertMaterial({ color: 0xffffff }),
        spots.length
    );
    const dummy = new THREE.Object3D();
    spots.forEach((s, i) => {
        dummy.position.set(s.x - gate.x, s.y + 3 * s.scale, s.z - gate.z);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.y = s.y + 8 * s.scale;
        dummy.scale.set(4.3 * s.scale, 5.3 * s.scale, 4.1 * s.scale);
        dummy.rotation.y = i * 1.7;
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
        crowns.setColorAt(i, new THREE.Color(i % 3 ? 0x3e6338 : 0x567749));
    });
    trunks.position.copy(boundary.position);
    crowns.position.copy(boundary.position);
    trunks.name = 'Campus tree trunks';
    crowns.name = 'Campus broadleaf trees';
    trunks.castShadow = crowns.castShadow = true;
    trunks.receiveShadow = crowns.receiveShadow = true;
    group.add(trunks, crowns);
    return group;
}
