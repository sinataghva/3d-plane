import { test, expect } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { createRunwayLights, runwayGeometry } from './runwayLights.js';

const lane = {
    points: [
        [0, 0],
        [1500, 0]
    ],
    width: 60,
    paved: true
};
const height = () => 0;
const clear = () => true;

test('threshold faces show green on approach and red at the far end in both directions', () => {
    const geometry = runwayGeometry(lane, height, clear, true);
    const lights = new Mesh(geometry, new MeshBasicMaterial());
    for (const direction of [1, -1]) {
        const ray = new Raycaster(
            new Vector3(direction === 1 ? -20 : 1520, 0.42, 0.12),
            new Vector3(direction, 0, 0)
        );
        const hits = ray.intersectObject(lights);
        expect(hits).toHaveLength(2);
        const colors = hits.map((hit) =>
            geometry.attributes.color.getY(hit.face?.a ?? -1)
        );
        expect(colors[0]).toBe(1);
        expect(colors[1]).toBeLessThan(0.1);
    }
    geometry.dispose();
    lights.material.dispose();
});
test('lights follow the eye and release the old batches on departure or time change', () => {
    const lights = createRunwayLights(height, clear);
    lights.register(lane);
    lights.register({
        ...lane,
        points: [
            [0, 40000],
            [1500, 40000]
        ],
        paved: false
    });
    expect(lights.group.children).toHaveLength(0);
    const p = { x: 100, y: 2, z: 5 };
    lights.update(p, 'night');
    expect(lights.group.children).toHaveLength(2);
    let freed = 0;
    for (const child of lights.group.children)
        if (child instanceof Mesh)
            child.geometry.addEventListener('dispose', () => freed++);
    lights.update(p, 'afternoon');
    expect(lights.group.children).toHaveLength(1);
    lights.update({ ...p, y: 3000 }, 'day');
    expect(freed).toBe(2);
    lights.update({ ...p, z: 40000 }, 'day');
    expect(lights.group.children).toHaveLength(0);
    lights.update({ ...p, z: 40000 }, 'night');
    expect(lights.group.children).toHaveLength(1);
    lights.dispose();
    expect(lights.group.children).toHaveLength(0);
});
test('crowded airfields keep a fixed upper bound on active lights', () => {
    const lights = createRunwayLights(height, clear);
    for (let i = 0; i < 30; i++)
        lights.register({
            ...lane,
            points: [
                [0, i * 80],
                [1500, i * 80]
            ]
        });
    lights.update({ x: 0, y: 0, z: 1000 }, 'night');
    expect(lights.group.children).toHaveLength(24);
    lights.dispose();
});

test('rain and dusk fade the lamps independently of their pavement fixtures', () => {
    const lights = createRunwayLights(height, clear);
    lights.register(lane);
    const p = { x: 100, y: 2, z: 5 };
    for (const brightness of [0.25, 0.5, 0.5, 0.75]) {
        lights.update(p, 'day', brightness);
        expect(lights.group.children).toHaveLength(2);
        for (const mesh of lights.group.children) {
            if (!(mesh instanceof Mesh)) continue;
            expect(mesh.material.opacity).toBe(
                mesh.material instanceof MeshBasicMaterial ? brightness : 1
            );
        }
    }
    lights.update(p, 'day', 0);
    expect(lights.group.children).toHaveLength(1);
    lights.dispose();
});
