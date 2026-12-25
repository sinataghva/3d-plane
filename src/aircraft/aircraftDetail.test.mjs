import { afterEach, expect, it, vi } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as T from 'three';
import { aircraftLibrary } from './fleet.js';
import { detailLifetime, streamAircraft } from './aircraftDetail.js';

afterEach(() => vi.restoreAllMocks());
const flush = () => new Promise((r) => globalThis.setImmediate(r));
it('holds detail across short turns and returns it after departure', async () => {
    const release = vi.fn(),
        load = vi.fn(async () => ({ release }));
    const life = detailLifetime(load);
    life.update(12, 0);
    expect(load).not.toHaveBeenCalled();
    life.update(34, 1);
    life.update(81, 1.1);
    await flush();
    expect(life.update(81, 1.2)).toBe(0);
    expect(life.update(81, 1.33)).toBeCloseTo(0.5);
    expect(life.update(81, 1.5)).toBe(1);
    life.update(0, 2);
    life.update(70, 4);
    life.update(0, 5);
    expect(release).not.toHaveBeenCalled();
    life.update(0, 8.5);
    life.dispose();
    expect(load).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
});
it('returns a lease even if the flight closes while a request is pending', async () => {
    const release = vi.fn();
    const life = detailLifetime(async () => ({ release }));
    life.update(70, 0);
    life.dispose();
    await flush();
    expect(release).toHaveBeenCalledTimes(1);
    expect(life.update(70, 4)).toBe(0);
});
it('shares a pending source and releases geometry only after the last user', async () => {
    const mesh = new T.Mesh(),
        model = new T.Group().add(mesh);
    const free = vi.spyOn(mesh.geometry, 'dispose');
    const read = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockResolvedValue({ scene: model });
    const library = aircraftLibrary(false);
    const [a, b] = await Promise.all([
        library.acquire('f5'),
        library.acquire('f5')
    ]);
    expect(read).toHaveBeenCalledTimes(1);
    a.release();
    a.release();
    expect(free).not.toHaveBeenCalled();
    b.release();
    expect(free).toHaveBeenCalledTimes(1);
});
it('fades each wingman separately and preserves moving joints across reloads', async () => {
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 10000);
    const frustum = new T.Frustum().setFromProjectionMatrix(
        camera.projectionMatrix
    );
    const roots = [new T.Group(), new T.Group()];
    for (const root of roots) {
        const hinge = new T.Group();
        hinge.userData.f5Control = true;
        hinge.name = 'Rudder';
        hinge.position.x = -3;
        root.add(hinge);
        root.position.z = -1300;
    }
    const model = new T.Group(),
        panel = new T.Mesh();
    panel.userData = { airframe: 'f5', joint: 'Rudder' };
    model.add(panel);
    const release = vi.fn();
    const library = { acquire: vi.fn(async () => ({ model, release })) };
    const team = streamAircraft(
        'f5',
        roots,
        new T.Group().add(new T.Mesh()),
        library,
        true
    );
    const update = (t) => team.update(camera, frustum, 600, t);
    update(0);
    expect(library.acquire).not.toHaveBeenCalled();
    roots[0].position.z = -40;
    update(1);
    await flush();
    update(1.1);
    update(1.5);
    const rudder = roots[0].children[0];
    expect(rudder.children[0].position.x).toBe(3);
    expect(rudder.children[0].visible).toBe(true);
    expect(roots[1].children[0].children[0].visible).toBe(false);
    roots[0].position.z = -1300;
    update(2);
    update(5.5);
    expect(release).toHaveBeenCalledOnce();
    expect(rudder.children).toHaveLength(0);
    rudder.rotation.y = 0.4;
    roots[0].position.z = -40;
    update(6);
    await flush();
    expect(rudder.children[0].position.x).toBe(3);
    team.dispose();
    expect(release).toHaveBeenCalledTimes(2);
});

it('waits for the detailed pipelines before starting the fade and cancels work on eviction', async () => {
    let ready = false;
    const cancel = vi.fn(),
        release = vi.fn();
    const life = detailLifetime(async () => ({
        preparation: { ready: () => ready, cancel },
        release
    }));
    life.update(80, 0);
    await flush();
    expect(life.update(80, 1)).toBe(0);
    expect(life.update(80, 1.4)).toBe(0);
    ready = true;
    expect(life.update(80, 1.5)).toBe(0);
    expect(life.update(80, 1.63)).toBeCloseTo(0.5);
    expect(life.update(80, 1.8)).toBe(1);
    life.update(0, 2);
    life.update(0, 5);
    expect(cancel).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
});
