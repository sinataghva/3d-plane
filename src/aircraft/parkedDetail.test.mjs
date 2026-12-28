import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { streamParking } from './parkedDetail.js';

function setup(gpu, prepare, type = 'robin') {
    const geometry = new T.BoxGeometry(),
        material = new T.MeshLambertMaterial();
    const rows = new T.InstancedMesh(geometry, material, 3);
    const stands = [-120, -30, -600].map((z, i) => {
        const matrix = new T.Matrix4().makeTranslation(0, 0, z);
        rows.setMatrixAt(i, matrix);
        return { center: new T.Vector3(0, 0, z), matrix };
    });
    const group = new T.Group().add(rows);
    const model = new T.Group().add(
        new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
    );
    const release = vi.fn(),
        acquire = vi.fn(async () => ({ model, release }));
    const layer = streamParking(
        { type, group, geometry, material, stands },
        { acquire },
        gpu,
        prepare
    );
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 10000);
    function update(t, z = 0) {
        camera.position.z = z;
        camera.updateMatrixWorld();
        const frustum = new T.Frustum().setFromProjectionMatrix(
            new T.Matrix4().multiplyMatrices(
                camera.projectionMatrix,
                camera.matrixWorldInverse
            )
        );
        layer.update(camera, frustum, 600, t);
    }
    return { group, acquire, release, layer, update };
}

it('keeps visible proxies until loaded, fades each stand separately and releases the parked exterior', async () => {
    const { group, layer, acquire, release, update } = setup(true);
    update(0, -800);
    expect(acquire).not.toHaveBeenCalled();
    update(1);
    expect(group.children[0].count).toBe(3);
    await layer.settle();
    update(1.1);
    const [far, near] = group.children;
    expect(far.count).toBe(2);
    expect(near.count).toBe(2);
    const coverage = near.geometry.attributes.aircraftDetail;
    expect(coverage.getX(0)).toBeGreaterThan(0);
    expect(coverage.getX(0)).toBeLessThan(1);
    expect(coverage.getX(0)).toBe(
        far.geometry.attributes.aircraftDetail.getX(0)
    );
    expect(coverage.getX(1)).toBe(1);
    const disposed = vi.spyOn(near.geometry, 'dispose');
    update(3, -800);
    update(7, -800);
    expect(release).toHaveBeenCalledOnce();
    expect(disposed).toHaveBeenCalledOnce();
    expect(group.children).toEqual([far]);
    update(9);
    await layer.settle();
    update(9.1);
    expect(acquire).toHaveBeenCalledTimes(2);
    expect(group.children[1]).not.toBe(near);
    layer.dispose();
    expect(release).toHaveBeenCalledTimes(2);
});
it('keeps a single visible mesh per stand on WebGL', async () => {
    const { group, layer, update } = setup(false);
    update(0);
    await layer.settle();
    update(0.1);
    expect(group.children.reduce((sum, o) => sum + o.count, 0)).toBe(3);
    layer.dispose();
});

it('keeps the proxy visible while preparing the final instanced shader and cancels on eviction', async () => {
    const cancel = vi.fn();
    const prepare = vi.fn(() => ({ ready: () => false, cancel }));
    const { group, update, release, layer } = setup(true, prepare);
    update(0);
    await new Promise((resolve) => globalThis.setImmediate(resolve));
    update(1);
    const [far, near] = group.children;
    expect(prepare).toHaveBeenCalledWith([near]);
    expect(near.instanceColor).toBeTruthy();
    expect(near.visible).toBe(false);
    expect(far.count).toBe(3);
    update(2, -800);
    update(6, -800);
    expect(cancel).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    layer.dispose();
});

it('drops late arrivals after disposal without baking or warming a parked row', async () => {
    const prepare = vi.fn();
    const { layer, update, group, release } = setup(true, prepare);
    update(0);
    layer.dispose();
    await layer.settle();
    expect(release).toHaveBeenCalledOnce();
    expect(prepare).not.toHaveBeenCalled();
    expect(group.children).toHaveLength(0);
});

it.each(['mirage', 'f5'])(
    'bakes %s legs without a corresponding flight or display',
    async (type) => {
        const { group, update, layer, release } = setup(true, undefined, type);
        update(0);
        await layer.settle();
        update(1);
        const detail = group.children[1];
        detail.geometry.computeBoundingBox();
        expect(detail.geometry.boundingBox.min.y).toBeCloseTo(0.06);
        expect(detail.geometry.boundingBox.max.x).toBeGreaterThan(3);
        layer.dispose();
        expect(release).toHaveBeenCalledOnce();
    }
);

it('keeps canonical world bounds with local GPU poses through pooling and eviction', async () => {
    const { createParkedAircraft } =
        await import('../scenery/parkedAircraft.js');
    const x = 500000.123456,
        z = -500000.256789;
    const ring = (r) =>
        [
            [0, 0],
            [180, 0],
            [180, 100],
            [0, 100],
            [0, 0]
        ].map(([u, v]) => [x + u * r, z + v * r]);
    const height = () => 1000.135;
    const world = {
        data: {
            features: [
                { kind: 'airfield', points: ring(2), holes: [] },
                {
                    kind: 'taxiway',
                    aeroway: 'apron',
                    points: ring(1),
                    holes: [],
                    id: 'A'
                }
            ]
        },
        spawn: { x: x + 500, z: z + 500 },
        height,
        elevationStream: { height }
    };
    const fleet = createParkedAircraft(world);
    const [batch] = fleet.batches;
    const { stands, group } = batch;
    expect(stands.length).toBeGreaterThan(0);
    const farEye = new T.Vector3(0, 0, 0),
        eye = new T.Vector3(x + 25, 1002, z + 150);
    fleet.update(farEye, 'high');
    expect(group.children.every((m) => !m.visible)).toBe(true);
    fleet.update(eye, 'low');
    expect(group.children.every((m) => m.visible)).toBe(true);
    const point = new T.Vector3(),
        pose = new T.Matrix4();
    function check() {
        group.updateMatrixWorld(true);
        let i = 0;
        for (const mesh of group.children.filter((m) => m.visible)) {
            for (let j = 0; j < mesh.count; j++) {
                mesh.getMatrixAt(j, pose);
                point.setFromMatrixPosition(pose);
                expect(point.length()).toBeLessThan(250);
                point.applyMatrix4(mesh.matrixWorld);
                const center = stands[i++].center;
                expect(fleet.spots).toContainEqual(
                    expect.objectContaining({ x: center.x, z: center.z })
                );
                expect(point.distanceTo(center)).toBeLessThan(0.00002);
            }
        }
        expect(i).toBe(stands.length);
    }
    check();
    const model = new T.Group().add(new T.Mesh(new T.BoxGeometry()));
    const acquire = vi.fn(async () => ({ model, release() {} }));
    const layer = streamParking(batch, { acquire }, true);
    const camera = new T.PerspectiveCamera(70, 1.4, 0.1, 10000);
    camera.position.copy(eye);
    camera.updateMatrixWorld();
    const frustum = new T.Frustum().setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse
        )
    );
    for (const t of [0, 6]) {
        layer.update(camera, frustum, 1500, t);
        check();
        await layer.settle();
        layer.update(camera, frustum, 1500, t + 0.2);
        check();
        camera.position.copy(farEye);
        layer.update(camera, frustum, 1500, t + 1);
        layer.update(camera, frustum, 1500, t + 5);
        expect(group.children.every((m) => !m.visible)).toBe(true);
        camera.position.copy(eye);
    }
    expect(acquire).toHaveBeenCalledTimes(2);
    layer.dispose();
});
