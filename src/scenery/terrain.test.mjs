import { test, expect, vi } from 'vitest';
import { createTerrain } from './terrain.js';
import { vegetationClearance } from './vegetationLayout.js';
import { createGeography, setGeography, getGeography } from './geography.js';
import { createPlaneState, syncPlaneMesh } from '../flight/physics.js';
import { updateJetPhysics } from '../flight/jetPhysics.js';
import { createMirage } from '../aircraft/mirage.js';
import {
    PerspectiveCamera,
    Matrix4,
    Mesh,
    MeshLambertMaterial,
    Raycaster,
    Vector3
} from 'three';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

vi.mock('../map/cartography.js', async (original) => ({
    ...(await original()),
    createReliefCanvas: () => ({ width: 1, height: 1 }),
    createGeographicCanvas: () => ({ width: 1, height: 1 })
}));

function luxeuilWorld() {
    const read = (name) =>
        JSON.parse(
            readFileSync(
                new URL(`../../data/luxeuil/${name}.json`, import.meta.url),
                'utf8'
            )
        );
    return createGeography(
        { ...read('map'), airfield: 'Luxeuil · LFSX' },
        read('elevation')
    );
}

const readSaintCyr = (name) =>
    JSON.parse(
        readFileSync(
            new URL('../../data/saint-cyr/' + name + '.json', import.meta.url)
        )
    );

test('Saint-Cyr replaces the mapped palace and chapel with the shared Versailles model and gates', () => {
    const data = readSaintCyr('map');
    data.airfield = 'Saint-Cyr · LFPZ';
    const sources = [
        'r1149002-0',
        'r9087585-0',
        'w74623864-0',
        'r3459591-0',
        'r3459592-0',
        'w224643670-0',
        'r8420868-0'
    ];
    data.features = data.features.filter(
        (f) => sources.includes(f.id) || f.kind === 'runway'
    );
    const world = createGeography(data, readSaintCyr('elevation'));
    const terrain = createTerrain(world);
    expect(world.parisSites.map((site) => site.id)).toEqual(['versailles']);
    expect([...world.replacedLandmarks].sort()).toEqual(sources.sort());
    expect(
        terrain.getObjectByName('Buildings · spatial batch')
    ).toBeUndefined();
    const palace = terrain.getObjectByName('Château de Versailles');
    expect(palace.position.x).toBeCloseTo(2650.675, 2);
    expect(palace.position.z).toBeCloseTo(603.8, 2);
    expect(palace.position.y).toBeCloseTo(
        world.height(palace.position.x, palace.position.z)
    );
    const [shell, facades, trim] = palace.children;
    for (const [x, y, z, hit] of [
        [-60, 18, 0, 'building'],
        [-25, 12, 0, ''],
        [51, 33, -86, 'building'],
        [22, 13, 195, 'building'],
        [40, 14, 174, '']
    ]) {
        const p = palace.localToWorld(new Vector3(x, y, z));
        expect(world.obstacle(p.x, p.z, p.y, 0)).toBe(hit);
    }
    const ray = new Raycaster(
        palace.localToWorld(new Vector3(-25, 40, 0)),
        new Vector3(0, -1, 0)
    );
    expect(ray.intersectObject(shell, false)[0].point.y).toBeCloseTo(
        palace.position.y + 3
    );
    terrain.userData.updateNeighbourhoods(palace.position, 'high');
    expect(trim.material.opacity).toBe(1);
    terrain.userData.updateNeighbourhoods(world.spawn, 'low');
    expect(shell.visible).toBe(true);
    expect(facades.visible || trim.visible).toBe(false);
    expect(world.parisGates.map((g) => g.id)).toEqual(['royale', 'honneur']);
    for (const [id, x, z, hit] of [
        ['royale', 2733.23, 635.51, 'building'],
        ['honneur', 2883.37, 696.37, '']
    ]) {
        const gate = terrain.getObjectByName('Grille – ' + id);
        expect(gate.position.x).toBeCloseTo(x, 2);
        expect(gate.position.z).toBeCloseTo(z, 2);
        const y = world.height(x, z);
        expect(gate.position.y).toBeCloseTo(y, 2);
        expect(world.obstacle(x, z, y + 2, 0)).toBe(hit);
        terrain.userData.updateNeighbourhoods(gate.position, 'high');
        expect(gate.children[2].material.opacity).toBe(1);
        terrain.userData.updateNeighbourhoods(world.spawn, 'low');
        expect(gate.children[0].visible).toBe(true);
        expect(gate.children[1].visible || gate.children[2].visible).toBe(
            false
        );
    }
});
test('woodland overlapping a Saint-Cyr pond leaves the water clear', () => {
    const data = readSaintCyr('map');
    data.features = data.features.filter((f) =>
        ['forest', 'water', 'waterway', 'runway'].includes(f.kind)
    );
    const world = createGeography(data, readSaintCyr('elevation'));
    const terrain = createTerrain(world);
    const matrix = new Matrix4(),
        position = new Vector3();
    let dry = 0,
        wet = 0;
    for (const mesh of terrain.children) {
        if (!mesh.isInstancedMesh || !mesh.material.vertexColors) continue;
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, matrix);
            const { x, z } = position
                .setFromMatrixPosition(matrix)
                .add(mesh.position);
            if (world.obstacle(x, z, world.height(x, z) + 0.5) === 'water')
                wet++;
            else dry++;
        }
    }
    expect(dry).toBeGreaterThan(0);
    expect(wet).toBe(0);
});

test('Luxeuil distributes its tree budget and keeps canopies clear', () => {
    const world = luxeuilWorld();
    // Remove light instances so the remaining instanced meshes are trees.
    world.data.features = world.data.features.filter(
        (f) => f.kind !== 'airfieldLight'
    );
    const terrain = createTerrain(world);
    const clear = vegetationClearance(world.data.features, true);
    const matrix = new Matrix4(),
        position = new Vector3();
    const cells = new Set();
    let count = 0,
        conflicts = 0;
    for (const mesh of terrain.children) {
        if (!mesh.isInstancedMesh) continue;
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, matrix);
            const { x, z } = position
                .setFromMatrixPosition(matrix)
                .add(mesh.position);
            cells.add(`${Math.floor(x / 750)},${Math.floor(z / 750)}`);
            if (!clear(x, z)) conflicts++;
            count++;
        }
    }
    expect(count).toBe(9000);
    // Filling one polygon at a time reached only 522 cells.
    expect(cells.size).toBeGreaterThan(700);
    expect(conflicts).toBe(0);
});

test('Luxeuil runway stays level and the Mirage taxis on the visible slope', () => {
    const world = luxeuilWorld();
    const terrain = createTerrain({
        ...world,
        data: { ...world.data, features: [] },
        runways: []
    });
    const ground = terrain.children[0];
    const ray = new Raycaster();
    const surface = (x, z) => {
        ray.set(new Vector3(x, 100, z), new Vector3(0, -1, 0));
        return ray.intersectObject(ground, false)[0].point.y;
    };
    expect(world.spawn.x).toBeCloseTo(-2594.118, 2);
    expect(world.spawn.z).toBeCloseTo(-154.742, 2);
    expect(world.spawn.yaw).toBeCloseTo(-0.403496, 5);
    const { yaw } = world.spawn;
    for (const distance of [-60, 0, 210, 1200, 2100, 2360]) {
        for (const offset of [-30, 0, 30]) {
            const x =
                world.spawn.x +
                distance * Math.cos(yaw) +
                offset * Math.sin(yaw);
            const z =
                world.spawn.z -
                distance * Math.sin(yaw) +
                offset * Math.cos(yaw);
            expect(surface(x, z)).toBeCloseTo(0, 3);
            expect(world.height(x, z)).toBeCloseTo(0, 3);
        }
    }
    const previous = getGeography();
    setGeography(world);
    try {
        const planeState = createPlaneState('mirage');
        const { airplane, propeller } = createMirage();
        planeState.position = {
            x: -466.2,
            z: 504.8,
            y: world.height(-466.2, 504.8) + 0.5
        };
        planeState.yawAngle = 1.465;
        planeState.speed = 0.12;
        for (let i = 0; i < 120; i++) {
            updateJetPhysics(
                planeState,
                { stickPitch: 0, stickRoll: 0 },
                1 / 60
            );
            syncPlaneMesh({ airplane, propeller, planeState });
            if (i % 30) continue;
            const { x, y, z } = planeState.position;
            expect(y - 0.5).toBeCloseTo(surface(x, z), 3);
            for (const [dx, dz] of [
                [3.3, 0],
                [-1.8, -1.2],
                [-1.8, 1.2]
            ]) {
                const tire = airplane.localToWorld(new Vector3(dx, -0.5, dz));
                expect(Math.abs(surface(tire.x, tire.z) - tire.y)).toBeLessThan(
                    0.01
                );
            }
        }
        expect(planeState.isCrashed).toBe(false);
        expect(planeState.position.z).toBeLessThan(495);
        planeState.isAirborne = true;
        syncPlaneMesh({ airplane, propeller, planeState });
        expect(airplane.position.y).toBe(planeState.position.y);
        expect(airplane.quaternion.x).toBe(planeState.attitude.x);
    } finally {
        setGeography(previous);
    }
});

test('actual Mehrabad terrain triangles do not protrude through the departure runway', () => {
    const data = JSON.parse(
        readFileSync(
            new URL('../../data/tehran/map.json', import.meta.url),
            'utf8'
        )
    );
    const dem = JSON.parse(
        readFileSync(
            new URL('../../data/tehran/elevation.json', import.meta.url),
            'utf8'
        )
    );
    const world = createGeography(data, dem, {
        icao: 'OIII',
        runwayRef: '11R/29L'
    });
    // Keep the real height function and bounds, but omit unrelated object meshes.
    const terrain = createTerrain({
        ...world,
        data: { ...world.data, airfield: '', features: [] },
        runways: []
    });
    const ground = /** @type {Mesh} */ (terrain.children[0]);
    terrain.updateMatrixWorld(true);
    const a = world.runway.points[0],
        b = world.runway.points[world.runway.points.length - 1];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length,
        dz = (b[1] - a[1]) / length;
    const ray = new Raycaster();
    // The distant sand backdrop must not hide roads/buildings on low terrain
    // inside the map, or cover the sloping transition shoulders outside it.
    const outer = terrain.children[1];
    for (const [x, z] of [
        [world.spawn.x, world.spawn.z + 4000],
        [world.spawn.x, world.spawn.z + 6000],
        [world.minX + 10, world.maxZ - 10],
        [world.maxX - 10, world.minZ + 10],
        [world.spawn.x, world.maxZ + 1500]
    ]) {
        ray.set(new Vector3(x, 5000, z), new Vector3(0, -1, 0));
        expect(ray.intersectObject(outer, false)).toHaveLength(0);
        const visible = ray.intersectObject(terrain, true)[0];
        expect(visible).toBeTruthy();
        expect(visible.object).not.toBe(outer);
    }
    // The actual terrain south of Mehrabad lies below the old backdrop height.
    expect(world.height(world.spawn.x, world.spawn.z + 6000)).toBeLessThan(-35);
    ray.set(
        new Vector3(world.maxX + 4000, 5000, world.spawn.z),
        new Vector3(0, -1, 0)
    );
    const distant = ray.intersectObject(outer, false)[0];
    expect(distant).toBeTruthy();
    expect(distant.point.y).toBeCloseTo(-35);
    for (const distance of [0, 30, 80, 150, length / 2, length - 30]) {
        for (const offset of [-30, 0, 30]) {
            const x = a[0] + dx * distance - dz * offset,
                z = a[1] + dz * distance + dx * offset;
            ray.set(new Vector3(x, 100, z), new Vector3(0, -1, 0));
            const hit = ray.intersectObject(ground, false)[0];
            expect(hit).toBeTruthy();
            expect(Math.abs(hit.point.y - world.height(x, z))).toBeLessThan(
                0.001
            );
        }
    }
    terrain.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const material of Array.isArray(o.material)
            ? o.material
            : [o.material]) {
            if (material instanceof MeshLambertMaterial)
                material.map?.dispose();
            material.dispose();
        }
    });
});

test('terrain and edge aprons follow an off-center geographic rectangle', () => {
    const world = createGeography(
        {
            origin: [35.675, 51.38],
            bounds: [35.53, 51.1, 35.85, 51.66],
            features: [
                {
                    id: 'runway',
                    name: 'Test runway',
                    kind: 'runway',
                    points: [
                        [0, 0],
                        [1000, 0]
                    ],
                    holes: [],
                    line: true,
                    surface: 'asphalt',
                    width: 30
                }
            ],
            places: [],
            timestamp: ''
        },
        { size: 2, values: [100, 200, 300, 400] }
    );
    const terrain = createTerrain(world);
    const surface = /** @type {Mesh} */ (terrain.children[0]);
    const ground = surface.geometry;
    ground.computeBoundingBox();
    if (!ground.boundingBox) throw new Error('Missing ground bounds');
    const bounds = ground.boundingBox.clone().translate(surface.position);
    expect(bounds.min.x).toBeCloseTo(world.minX, 2);
    expect(bounds.max.x).toBeCloseTo(world.maxX, 2);
    expect(bounds.min.z).toBeCloseTo(world.minZ, 2);
    expect(bounds.max.z).toBeCloseTo(world.maxZ, 2);
    const vertices = ground.attributes.position;
    for (const i of [0, 256, vertices.count - 1]) {
        expect(vertices.getY(i)).toBeCloseTo(
            world.height(
                vertices.getX(i) + surface.position.x,
                vertices.getZ(i) + surface.position.z
            ),
            2
        );
    }
    const edge = /** @type {Mesh} */ (terrain.children[2]);
    const westApron = edge.geometry;
    westApron.computeBoundingBox();
    if (!westApron.boundingBox) throw new Error('Missing apron bounds');
    expect(westApron.boundingBox.max.x + edge.position.x).toBeCloseTo(
        world.minX,
        2
    );
    expect(
        (westApron.boundingBox.min.z + westApron.boundingBox.max.z) / 2 +
            edge.position.z
    ).toBeCloseTo((world.minZ + world.maxZ) / 2, 2);
    terrain.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const material of Array.isArray(o.material)
            ? o.material
            : [o.material]) {
            if (material instanceof MeshLambertMaterial)
                material.map?.dispose();
            material.dispose();
        }
    });
});

test('a gable reaches the mapped collision top and leaves the adjacent courtyard open', () => {
    const house = {
        id: 'gable',
        kind: 'building',
        roof: 'gabled',
        height: 8,
        points: [
            [0, 0],
            [16, 0],
            [16, 8],
            [0, 8],
            [0, 0]
        ],
        holes: [],
        line: false
    };
    const court = {
        ...house,
        id: 'court',
        points: [
            [20, 0],
            [36, 0],
            [36, 12],
            [20, 12],
            [20, 0]
        ],
        holes: [
            [
                [24, 3],
                [32, 3],
                [32, 9],
                [24, 9],
                [24, 3]
            ]
        ]
    };
    const world = createGeography(
        {
            airfield: 'LFPZ',
            origin: [48.81, 2.085],
            bounds: [48.8, 2.07, 48.82, 2.1],
            places: [],
            timestamp: '',
            features: [
                house,
                court,
                {
                    id: 'runway',
                    kind: 'runway',
                    points: [
                        [-500, 200],
                        [500, 200]
                    ],
                    holes: [],
                    line: true,
                    width: 30
                }
            ]
        },
        { size: 2, values: [100, 100, 100, 100] }
    );
    const terrain = createTerrain(world);
    const buildings = terrain.children.filter(
        (c) => c.name === 'Buildings · spatial batch'
    );
    expect(buildings).toHaveLength(1);
    const probe = (x, z) =>
        new Raycaster(
            new Vector3(x, 30, z),
            new Vector3(0, -1, 0)
        ).intersectObjects(buildings)[0]?.point.y;
    expect(probe(8, 4)).toBeCloseTo(8);
    expect(probe(8, 1)).toBeLessThan(7);
    expect(world.obstacle(8, 4, 7.99, 0)).toBe('building');
    expect(world.obstacle(8, 4, 8.01, 0)).toBe('');
    expect(probe(28, 6)).toBeUndefined();
    expect(world.obstacle(28, 6, 2, 0)).toBe('');
});

test('a declared footprint has one mesh, retains its collision and restores the entire dual-view grid', () => {
    const data = readSaintCyr('map');
    const id = 'w12345-0';
    data.features = data.features.filter((f) => f.kind === 'runway');
    data.features.push({
        kind: 'building',
        id,
        points: [
            [-510, 200],
            [-490, 200],
            [-490, 220],
            [-510, 220],
            [-510, 200]
        ],
        holes: [],
        height: 32,
        line: false,
        name: ''
    });
    const world = createGeography(data, readSaintCyr('elevation'));
    const terrain = createTerrain(
        world,
        undefined,
        false,
        false,
        undefined,
        true,
        undefined,
        { [id]: 'tower' }
    );
    const found = [];
    terrain.traverse((m) => {
        if (m.name === 'Buildings · spatial batch') found.push(m);
    });
    expect(found).toHaveLength(1);
    const mesh = found[0];
    expect(mesh.userData.landmark).toBe('tower');
    expect([mesh.position.x, mesh.position.z]).toEqual([-500, 210]);
    expect(world.obstacle(-500, 210, mesh.position.y + 2, 0)).toBe('building');
    const camera = new PerspectiveCamera(65, 1, 1, 7000);
    camera.position.set(0, 200, 0);
    const ground = terrain.children[0].geometry;
    terrain.userData.updateView(camera, 512);
    expect(ground.drawRange.count).toBeLessThan(ground.index.count);
    camera.rotation.y = Math.PI;
    terrain.userData.updateView(camera, 512, true);
    expect(ground.drawRange.count).toBe(ground.index.count);
});
