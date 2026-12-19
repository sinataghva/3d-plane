import { test, expect } from 'vitest';
import { Group, PerspectiveCamera, Mesh, BoxGeometry, Vector3 } from 'three';
import { createSceneryPicker } from './sceneryLock.js';
import { createMission } from './mission.js';
import { track } from './models.js';

test('TV uses a visible surface or the same moving car, never a recycled draw slot', () => {
    const ground = new Vector3(0, 0, 0),
        scene = new Group(),
        camera = new PerspectiveCamera(27, 1.6, 0.1, 5000);
    camera.position.set(0, 100, 300);
    camera.lookAt(ground);
    camera.updateMatrixWorld();
    scene.add(new Group());
    const wall = new Mesh(new BoxGeometry(60, 40, 28));
    wall.position.set(0, 20, 45);
    wall.name = 'Buildings · spatial batch';
    scene.add(wall);
    scene.updateMatrixWorld();
    const car = {
        id: 34,
        position: new Vector3(0, 1, 0),
        available: true,
        removed: false
    };
    const cars = [car];
    const pick = createSceneryPicker([scene], cars, {
        minX: -500,
        maxX: 500,
        minZ: -500,
        maxZ: 500,
        obstacle: () => ''
    });
    const roof = pick(camera, ground, null);
    expect(roof.name).toBe('Building');
    expect(roof.position.z).toBeCloseTo(59);
    wall.visible = false;
    const lock = pick(camera, ground, null);
    expect(lock.car).toBe(car);
    cars[0] = { ...car, id: 41, position: ground };
    car.position.x += 12;
    expect(lock.position.x).toBe(12);
    car.available = false;
    expect(lock.damage).toBe(lock.max);
    cars.length = 0;
    expect(pick(camera, ground, null).name).toBe('Ground point');
    expect(pick(camera, null, null)).toBeNull();
    const m = createMission(
        () => 0,
        () => {}
    );
    expect(m.hit(roof)).toBe(false);
    expect(m.cleared).toBe(0);
});
test('Circuit and paint share terrain depth without overlapping wheel ribbons', () => {
    const mesh = track(() => 0, {
        width: 50000,
        depth: 36000,
        minX: -25000,
        minZ: -18000
    });
    expect(mesh.material.polygonOffset).toBe(true);
    const pos = mesh.geometry.attributes.position;
    let area = 0;
    const p = new Vector3(),
        q = new Vector3(),
        r = new Vector3();
    for (let i = 0; i < pos.count; i += 3) {
        p.fromBufferAttribute(pos, i);
        q.fromBufferAttribute(pos, i + 1);
        r.fromBufferAttribute(pos, i + 2);
        area += q.sub(p).cross(r.sub(p)).length() * 0.5;
    }
    const circuitArea =
        Math.PI * ((350 + 18) * (224 + 18) - (350 - 18) * (224 - 18));
    const paintArea =
        4 * Math.PI * (39.8 ** 2 - 36.2 ** 2 + 32.3 ** 2 - 27.7 ** 2);
    expect(Math.abs(area / (circuitArea + paintArea) - 1)).toBeLessThan(0.001);
});
