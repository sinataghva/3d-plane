import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGulfParking, gulfApronStart } from './gulfParking.js';

afterEach(() => vi.restoreAllMocks());

function setup(gpu, offset = { x: -40, z: 30 }, common) {
    // Exercise the same shared painted geometry as the private baked GLBs.
    const loader = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async (path) => {
            const scene = new T.Group();
            const body = new T.BoxGeometry();
            for (const name of ['common', 'a', 'glass', 'b']) {
                const material = new T.MeshStandardMaterial({ name });
                const geometry =
                    name.length === 1
                        ? body
                        : name === 'common' && common
                          ? common(path)
                          : new T.BoxGeometry();
                scene.add(new T.Mesh(geometry, material));
            }
            return { scene };
        });
    const scene = new T.Scene();
    scene.userData.gpu = gpu;
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 10000);
    const yaw = -0.65;
    const spawn = { ...offset, yaw };
    const height = () => 0;
    const world = { spawn, elevationStream: { height }, height };
    const parking = createGulfParking(world, camera, scene, { height: 800 });
    const clock = vi.spyOn(globalThis.performance, 'now');
    const { x, z } = parking.spots[2];
    function update(range, now) {
        camera.position.set(x + range, 2, z);
        camera.lookAt(x, 2, z);
        clock.mockReturnValue(now * 1000);
        parking.update();
    }
    return { world, parking, loader, update, camera };
}

it('keeps six evenly spaced Provence aircraft perpendicular to the departure heading', async () => {
    const { world, parking } = setup(true);
    const start = gulfApronStart(world);
    const row = [start, ...parking.spots];
    expect(parking.spots.map((p) => p.paint).join('')).toBe('ABABA');
    const yaw = world.spawn.yaw;
    for (const [i, p] of row.entries()) {
        const dx = p.x - world.spawn.x,
            dz = p.z - world.spawn.z;
        expect(dx * Math.cos(yaw) - dz * Math.sin(yaw)).toBeCloseTo(-88);
        expect(-dx * Math.sin(yaw) - dz * Math.cos(yaw)).toBeCloseTo(
            90 + 20 * i
        );
    }
    parking.dispose();
    await parking.settle();
    expect(parking.group.children).toHaveLength(0);
});

it.each([true, false])(
    'fades each stand, shares A and B geometry and releases the whole row on departure, WebGPU=%s',
    async (gpu) => {
        const { parking, loader, update } = setup(gpu);
        update(100, 0);
        await parking.settle();
        update(100, 0.5);
        expect(parking.stats()).toMatchObject({
            loads: 1,
            near: 5,
            far: 0,
            draws: 4
        });
        const [common, a, glass, b] = parking.group.children.filter(
            (child) => child.visible
        );
        expect([common.count, a.count, glass.count, b.count]).toEqual([
            5, 3, 5, 2
        ]);
        expect(a.geometry.attributes.position).toBe(
            b.geometry.attributes.position
        );
        expect(a.geometry.attributes.aircraftDetail).not.toBe(
            b.geometry.attributes.aircraftDetail
        );
        update(250, 1);
        expect(parking.stats()).toMatchObject({ near: 5, far: 5, draws: 8 });
        const values = parking.stats().stands.map((p) => p.alpha);
        expect(new Set(values).size).toBe(5);
        expect(a.geometry.attributes.aircraftDetail.getX(1)).toBeCloseTo(
            values[2]
        );
        expect(b.geometry.attributes.aircraftDetail.getX(1)).toBeCloseTo(
            values[3]
        );
        const release = vi.spyOn(common.geometry, 'dispose');
        update(1050, 2);
        expect(parking.stats()).toMatchObject({
            near: 0,
            far: 5,
            draws: 4,
            releases: 0
        });
        update(8000, 5.1);
        expect(parking.stats()).toMatchObject({ draws: 0, releases: 1 });
        expect(release).toHaveBeenCalledOnce();
        update(100, 6);
        await parking.settle();
        update(100, 7);
        expect(parking.stats()).toMatchObject({ near: 5, draws: 4, loads: 2 });
        expect(loader).toHaveBeenCalledTimes(3);
        parking.dispose();
        expect(parking.group.children).toHaveLength(0);
    }
);

it('retains the same wheel positions in both painted levels on a distant apron', async () => {
    const { parking, update } = setup(true, {
        x: -500000.123456,
        z: 500000.345678
    });
    update(250, 0);
    await parking.settle();
    update(250, 0.5);
    const layers = parking.group.children.filter(
        (mesh) => mesh.material.name === 'common' && mesh.visible
    );
    expect(layers).toHaveLength(2);
    const matrices = layers.map((mesh) => mesh.instanceMatrix.array);
    expect(matrices[0]).toEqual(matrices[1]);
    const pose = new T.Matrix4(),
        point = new T.Vector3();
    parking.group.updateMatrixWorld(true);
    for (const [i, p] of parking.stats().stands.entries()) {
        layers[0].getMatrixAt(i, pose);
        point.setFromMatrixPosition(pose);
        expect(point.length()).toBeLessThan(250);
        point.applyMatrix4(layers[0].matrixWorld);
        expect(point.distanceTo(p)).toBeLessThan(0.00002);
    }
    parking.dispose();
});

// Use actual positions and indices from the two bakes. A new exporter that
// changes the gear tail must fail this before a display jet loses wing skin.
function commonSurface(path) {
    const data = readFileSync(
        'public/aircraft/provence/parking/' + path.split('/').pop()
    );
    const length = data.readUInt32LE(12);
    const json = JSON.parse(data.subarray(20, 20 + length));
    const { mesh } = json.nodes.find((n) => n.name === 'common');
    const p = json.meshes[mesh].primitives[0];
    const attribute = (id, ArrayType, n) => {
        const a = json.accessors[id],
            b = json.bufferViews[a.bufferView];
        return new T.BufferAttribute(
            new ArrayType(
                data.buffer,
                data.byteOffset +
                    28 +
                    length +
                    (b.byteOffset ?? 0) +
                    (a.byteOffset ?? 0),
                a.count * n
            ),
            n
        );
    };
    return new T.BufferGeometry()
        .setAttribute(
            'position',
            attribute(p.attributes.POSITION, Float32Array, 3)
        )
        .setIndex(attribute(p.indices, Uint16Array, 1));
}

it.each([true, false])(
    'moves the same five pooled aircraft into patrol without gear or duplicate stands, WebGPU=%s',
    async (gpu) => {
        const { parking, loader, camera } = setup(
            gpu,
            undefined,
            commonSurface
        );
        const patrol = Array.from({ length: 6 }, (_, i) => ({
            id: 'P' + (i + 1),
            kind: 'fighter',
            x: 155000.01,
            y: 1300.09,
            z: 191000 + i * 14,
            yaw: i * 0.4
        }));
        parking.patrol(patrol);
        expect(parking.spots).toEqual([]);
        const p = patrol[2];
        function update() {
            camera.position.set(p.x + 250, p.y, p.z);
            camera.lookAt(p.x, p.y, p.z);
            parking.update();
            parking.group.updateMatrixWorld(true);
        }
        update();
        await parking.settle();
        update();
        expect(parking.stats()).toMatchObject({
            near: 5,
            far: 5,
            visible: 5,
            draws: 8
        });
        const layers = parking.group.children.filter(
            (m) => m.material.name === 'common' && m.visible
        );
        expect(layers).toHaveLength(2);
        for (const layer of layers) {
            const { index, drawRange, attributes } = layer.geometry;
            const pos = attributes.position;
            const bounds = [new T.Box3(), new T.Box3()];
            const v = new T.Vector3();
            for (let i = 0; i < index.count; i++) {
                const vertex = v.fromBufferAttribute(pos, index.getX(i));
                bounds[Number(i >= drawRange.count)].expandByPoint(vertex);
            }
            const [body, gear] = bounds;
            expect(body.min.y).toBeGreaterThan(0.7);
            expect(body.max.z).toBeGreaterThan(5);
            expect(gear.min.y).toBeCloseTo(-0.5);
            expect(gear.max.y).toBeLessThan(1.2);
            expect(gear.max.z).toBeLessThan(1.6);
        }
        for (const jet of patrol) jet.z -= 340000.25;
        patrol.reverse();
        update();
        expect(loader).toHaveBeenCalledTimes(2);
        expect(
            parking
                .stats()
                .stands.map((s) => s.paint)
                .join('')
        ).toBe('ABABA');
        for (const layer of layers) {
            const pose = new T.Matrix4(),
                point = new T.Vector3();
            layer.getMatrixAt(2, pose);
            point.setFromMatrixPosition(pose);
            expect(point.length()).toBeLessThan(500);
            point.applyMatrix4(layer.matrixWorld);
            point.y += 1.6;
            expect(point.distanceTo(p)).toBeLessThan(0.00003);
        }
        patrol.length = 0;
        update();
        expect(parking.stats().visible).toBe(0);
        parking.dispose();
    }
);

it('retains the full draw range of an alternate aircraft with no baked gear', async () => {
    const { parking, update } = setup(true);
    parking.patrol([{ ...parking.spots[2], id: 'P2', kind: 'fighter', y: 2 }]);
    update(100, 0);
    await parking.settle();
    update(100, 1);
    expect(parking.stats().visible).toBe(1);
    expect(
        parking.group.children.every(
            (o) => o.geometry.drawRange.count === Infinity
        )
    ).toBe(true);
    parking.dispose();
});

it('shares the paint buffers with a retracting gear batch only while needed and banks each airframe independently', async () => {
    const { parking, update } = setup(true, undefined, commonSurface);
    const jets = parking.spots.map((p, i) => ({
        ...p,
        kind: 'fighter',
        id: 'P' + (i + 1),
        y: 2.135,
        roll: i * 0.1,
        pitch: i * 0.05,
        gear: [0, 0, 0.5, 1, 1][i]
    }));
    parking.patrol(jets);
    update(250, 0);
    await parking.settle();
    update(250, 1);
    const gear = parking.group.children.filter(
        (o) => o.visible && o.geometry.drawRange.start > 0
    );
    expect(gear).toHaveLength(2);
    for (const wheels of gear) {
        expect(wheels.count).toBe(3);
        const body = parking.group.children.find(
            (o) => o.material === wheels.material && o !== wheels
        );
        expect(body.count).toBe(5);
        expect(body.geometry.index).toBe(wheels.geometry.index);
        expect(body.geometry.drawRange.count).toBe(
            wheels.geometry.drawRange.start
        );
        expect(body.geometry.attributes.position).toBe(
            wheels.geometry.attributes.position
        );
        expect(body.geometry.attributes.aircraftDetail).not.toBe(
            wheels.geometry.attributes.aircraftDetail
        );
        const matrix = new T.Matrix4(),
            folded = new T.Matrix4();
        body.getMatrixAt(2, matrix);
        wheels.getMatrixAt(0, folded);
        expect(folded.determinant()).toBeCloseTo(0.5);
        expect(matrix.determinant()).toBeCloseTo(1);
        const forward = new T.Vector3(1, 0, 0).transformDirection(matrix);
        const jet = jets[2];
        expect(forward.y).toBeCloseTo(Math.sin(jet.pitch));
        expect(Math.atan2(-forward.z, forward.x)).toBeCloseTo(jet.yaw);
        expect(new T.Vector3(0, 0, 1).transformDirection(matrix).y).toBeCloseTo(
            -Math.sin(jet.roll) * Math.cos(jet.pitch)
        );
        wheels.getMatrixAt(1, folded);
        body.getMatrixAt(3, matrix);
        expect(folded).toEqual(matrix);
    }
    for (const jet of jets) jet.gear = 0;
    update(250, 2);
    expect(gear.every((o) => !o.visible)).toBe(true);
    parking.dispose();
});

it.each([true, false])(
    'borrows the eight exact MICA placements, removes fired stores in order and restores them on reload, WebGPU=%s',
    async (gpu) => {
        const { parking, update } = setup(gpu);
        const group = new T.Group();
        const makePart = () =>
            new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
        group.add(makePart());
        const stations = JSON.parse(
            readFileSync('public/aircraft/provence/mica/stations.json', 'utf8')
        );
        const props = stations.map(({ x, y, z }) => {
            const prop = new T.Group();
            prop.add(makePart());
            prop.position.set(x, y, z);
            group.add(prop);
            return prop;
        });
        const jet = {
            ...parking.spots[2],
            id: 'P1',
            kind: 'fighter',
            y: 2.135,
            ammo: 8,
            pitch: 0.21,
            roll: -0.35
        };
        parking.patrol([jet], { group, props });
        update(100, 0);
        await parking.settle();
        update(100, 1);
        const missiles = parking.group.getObjectByName('Provence · MICA');
        const racks = parking.group.getObjectByName('Provence · pylons');
        expect(missiles.count).toBe(8);
        expect(racks.count).toBe(1);
        const source = props[0].children[0];
        const disposeBuffer = vi.spyOn(source.geometry, 'dispose');
        const disposeMaterial = vi.spyOn(source.material, 'dispose');
        expect(missiles.geometry.index).toBe(source.geometry.index);
        expect(missiles.material).not.toBe(source.material);
        const initial = missiles.instanceMatrix.array.slice(0, 128);
        const base = new T.Matrix4(),
            local = new T.Matrix4();
        racks.getMatrixAt(0, base);
        base.invert();
        for (let i = 0; i < 8; i++) {
            missiles.getMatrixAt(i, local);
            const point = new T.Vector3().setFromMatrixPosition(
                local.premultiply(base)
            );
            expect(point.distanceTo(props[i].position)).toBeLessThan(0.00005);
        }
        jet.ammo = 7;
        update(100, 2);
        expect(missiles.count).toBe(7);
        expect(missiles.instanceMatrix.array.slice(0, 112)).toEqual(
            initial.slice(16)
        );
        jet.ammo = 0;
        update(100, 3);
        expect(missiles.visible).toBe(false);
        expect(racks.visible).toBe(true);
        jet.ammo = 8;
        update(100, 4);
        expect(missiles.instanceMatrix.array.slice(0, 128)).toEqual(initial);
        update(1100, 5);
        expect(missiles.visible || racks.visible).toBe(false);
        parking.dispose();
        expect(disposeBuffer).not.toHaveBeenCalled();
        expect(disposeMaterial).not.toHaveBeenCalled();
    }
);
