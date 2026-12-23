import { it, expect, vi, afterEach } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadScenery } from './sceneAssets.js';
import { landmarkBase } from './landmarkAssets.js';

afterEach(() => vi.restoreAllMocks());
function asset() {
    const base = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
    base.name = 'base';
    return { scene: new T.Group().add(base), base };
}
async function fixture(fail = false) {
    let t = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => t);
    vi.spyOn(globalThis.console, 'warn').mockImplementation(() => {});
    const far = asset(),
        requests = [];
    const load = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async (path) => {
            if (path.endsWith('-far.glb')) {
                if (fail) throw Error('offline');
                return far;
            }
            return new Promise((resolve, reject) =>
                requests.push({ resolve, reject })
            );
        });
    const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(65, 1, 1, 18000);
    const fallback = new T.SphereGeometry();
    const root = new T.Mesh(
        landmarkBase('milad', true, () => fallback),
        new T.MeshBasicMaterial()
    );
    root.userData.landmark = 'milad';
    const flag = new T.Group();
    root.add(flag);
    scene.add(root);
    await loadScenery(scene, camera, { height: 720 }, false, []);
    function at(time, distance) {
        t = time;
        camera.position.z = distance;
        scene.userData.prepareDetails();
        expect(root.children).toContain(flag);
    }
    return { scene, requests, load, root, far, fallback, at };
}
const settle = () => new Promise((resolve) => globalThis.setImmediate(resolve));
it('loads only the far model at startup, preserves attachments and releases the near mesh after departure', async () => {
    const { requests, load, at, root, far } = await fixture();
    expect(load).toHaveBeenCalledTimes(1);
    at(0, 8000);
    at(1000, 1900);
    at(1200, 1800);
    expect(requests).toHaveLength(1);
    expect(root.geometry).toBe(far.base.geometry);
    const detail = asset(),
        freed = vi.spyOn(detail.base.geometry, 'dispose');
    requests[0].resolve(detail);
    await settle();
    at(1300, 1800);
    expect(root.layers.mask).toBe(0);
    expect(root.children[1].visible).toBe(true);
    at(2000, 8000);
    expect(root.layers.mask).toBe(1);
    expect(freed).not.toHaveBeenCalled();
    at(4000, 8000);
    expect(freed).toHaveBeenCalledOnce();
    expect(root.children).toHaveLength(1);
});
it('keeps the procedural fallback through errors and discards a late response after scene disposal', async () => {
    const { requests, scene, at, root, fallback } = await fixture(true);
    at(0, 1000);
    requests[0].reject(Error('offline'));
    await settle();
    at(100, 1000);
    expect(root.geometry).toBe(fallback);
    expect(requests).toHaveLength(1);
    at(2200, 1000);
    const detail = asset(),
        freed = vi.spyOn(detail.base.geometry, 'dispose');
    scene.userData.releaseDetails();
    requests[1].resolve(detail);
    await settle();
    expect(freed).toHaveBeenCalledOnce();
    expect(root.children).toHaveLength(1);
});
