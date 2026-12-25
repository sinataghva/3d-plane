import { afterEach, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createLaunchAircraft } from './launch.js';
import { createGoldenCrown, createTigerGear } from './goldenCrown.js';
import { createMirageGear } from './mirage.js';
import { aircraftLibrary, loadLaunchModel } from './fleet.js';
import { loadScenery } from '../scenery/sceneAssets.js';

afterEach(() => vi.restoreAllMocks());

it('builds only primary rigs for departure', () => {
    for (const id of ['cessna', 'mirage', 'phantom', 'rafale']) {
        const { airplane, propeller } = createLaunchAircraft(id);
        expect(airplane.isGroup).toBe(true);
        expect(propeller.isGroup).toBe(true);
        expect(airplane.userData.jet === true).toBe(id !== 'cessna');
    }
    for (const id of ['golden-crown', 'alpha-jet', 'atlas'])
        expect(() => createLaunchAircraft(id)).toThrow('Unsupported departure');
});

it('builds parked legs at the same contacts without borrowing live rig resources', () => {
    const { gear: tiger } = createGoldenCrown();
    const mirage =
        createLaunchAircraft('mirage').airplane.userData.jetParts.gear;
    for (const [live, parked] of [
        [tiger, createTigerGear],
        [mirage, createMirageGear]
    ]) {
        const pose = new T.Box3().setFromObject(live, true);
        const meshes = new Set();
        live.traverse((o) => {
            if (o.isMesh) {
                meshes.add(o.geometry);
                meshes.add(o.material);
            }
        });
        live.visible = false;
        live.scale.setScalar(0.01);
        live.children[0].rotation.x = 1.2;
        const legs = parked();
        expect(legs.visible).toBe(true);
        const bounds = new T.Box3().setFromObject(legs, true);
        expect(bounds.min.distanceTo(pose.min)).toBeLessThan(1e-5);
        expect(bounds.max.distanceTo(pose.max)).toBeLessThan(1e-5);
        legs.traverse((o) => {
            if (!o.isMesh) return;
            expect(meshes.has(o.geometry)).toBe(false);
            expect(meshes.has(o.material)).toBe(false);
        });
    }
});

it('loads the primary once and streams the first companion even with no other aircraft', async () => {
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera();
    const root = new T.Group();
    const wing = new T.Group();
    const panel = new T.Mesh();
    panel.userData = { airframe: 'mirage', joint: 'Hull' };
    const source = new T.Group().add(panel);
    const free = vi.spyOn(panel.geometry, 'dispose');
    const read = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockResolvedValueOnce({ scene: source })
        .mockResolvedValueOnce({ scene: new T.Group().add(new T.Mesh()) });
    const library = aircraftLibrary(false);
    await loadLaunchModel(scene, 'mirage', root, library);
    expect(read).toHaveBeenCalledTimes(1);
    const parked = await library.acquire('mirage');
    await loadScenery(
        scene,
        camera,
        {},
        false,
        [['f5', [wing]]],
        undefined,
        undefined,
        { library, parking: [] }
    );
    expect(read.mock.calls.map(([url]) => url.split('/').pop())).toEqual([
        'mirage.glb',
        'f5-far.glb'
    ]);
    expect(root.children[0]).not.toBe(source);
    expect(wing.children).toHaveLength(1);
    scene.userData.releaseDetails();
    expect(root.children).toHaveLength(0);
    expect(wing.children).toHaveLength(0);
    expect(free).not.toHaveBeenCalled();
    parked.release();
    expect(free).toHaveBeenCalledOnce();
});

it('releases a mismatched model and leaves the procedural hull intact', async () => {
    const scene = new T.Scene();
    const root = new T.Group();
    const hull = new T.Mesh();
    hull.userData.originalSkin = true;
    root.add(hull);
    const invalid = new T.Mesh();
    const free = vi.spyOn(invalid.geometry, 'dispose');
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({
        scene: new T.Group().add(invalid)
    });
    vi.spyOn(globalThis.console, 'warn').mockImplementation(() => {});
    await loadLaunchModel(scene, 'mirage', root, aircraftLibrary(false));
    expect(free).toHaveBeenCalledOnce();
    expect(root.children).toEqual([hull]);
    scene.userData.releaseLaunchModel();
    expect(free).toHaveBeenCalledOnce();
});

it('keeps the Rafale source intact while the active rig owns its hinged panels', async () => {
    const scene = new T.Scene();
    const { airplane } = createLaunchAircraft('rafale');
    const material = new T.MeshStandardMaterial();
    const wing = new T.Mesh(
        new T.BoxGeometry(15, 1, 1).translate(0, 0, 2),
        material
    );
    wing.name = 'Delta';
    const model = new T.Group().add(wing);
    const free = vi.spyOn(wing.geometry, 'dispose');
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({
        scene: model
    });
    const library = aircraftLibrary(false);
    const other = await library.acquire('rafale');
    await loadLaunchModel(scene, 'rafale', airplane, library);
    const hinge = airplane.userData.jetParts.elevons[1];
    const panel = hinge.children[0];
    const releasePanel = vi.spyOn(panel.geometry, 'dispose');
    expect(panel.geometry).not.toBe(wing.geometry);
    expect(model.parent).toBeNull();
    expect(free).not.toHaveBeenCalled();
    scene.userData.releaseLaunchModel();
    scene.userData.releaseLaunchModel();
    expect(panel.parent).toBeNull();
    expect(releasePanel).toHaveBeenCalledOnce();
    expect(free).not.toHaveBeenCalled();
    other.release();
    expect(free).toHaveBeenCalledOnce();
});
