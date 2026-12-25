import { expect, it, vi, afterEach } from 'vitest';
import * as T from 'three';
import { visibleWater, shoreReflection } from './shoreReflection.js';

afterEach(() => vi.restoreAllMocks());
const surface = () => ({ height: () => 0, obstacle: vi.fn(() => 'water') });
function view() {
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(0, 20, 20);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
}

it('skips the mirror at altitude, facing away, and over dry ground', () => {
    const world = /** @type {any} */ (surface()),
        camera = view();
    expect(visibleWater(camera, world)).toEqual({ level: 0, weight: 1 });
    world.obstacle.mockClear();
    camera.position.y = 500;
    expect(visibleWater(camera, world)).toBeNull();
    expect(world.obstacle).not.toHaveBeenCalled();
    camera.position.y = 20;
    camera.lookAt(0, 80, 0);
    camera.updateMatrixWorld();
    expect(visibleWater(camera, world)).toBeNull();
    world.obstacle.mockReturnValue('land');
    expect(visibleWater(view(), world)).toBeNull();
});

it('bounds shoreline updates and restores water and aircraft visibility on an interrupted draw', () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const camera = view(),
        scene = new T.Scene(),
        plane = new T.Group();
    const water = new T.Mesh(undefined, new T.MeshBasicMaterial()),
        hidden = new T.Mesh();
    water.material.userData.water = {};
    hidden.visible = false;
    scene.add(plane, water, hidden);
    const renderer = {
        domElement: { width: 840 },
        initRenderTarget: vi.fn(),
        getRenderTarget: () => null,
        setRenderTarget: vi.fn(),
        render: vi.fn(() => {
            expect(plane.visible || water.visible || hidden.visible).toBe(
                false
            );
        })
    };
    const effect = shoreReflection(
        scene,
        /** @type {any} */ (renderer),
        camera,
        plane,
        /** @type {any} */ (surface())
    );
    effect.prepare();
    effect.update();
    time = 10;
    effect.update();
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(effect.uniforms.gain.value).toBeGreaterThan(0);
    renderer.render.mockImplementation(() => {
        throw Error('interrupted');
    });
    time = 200;
    expect(() => effect.update()).toThrow('interrupted');
    expect(plane.visible && water.visible).toBe(true);
    expect(hidden.visible).toBe(false);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
    effect.dispose();
});

it('avoids faint reflections and waits for a complete first mirror frame', () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const camera = view();
    const world = /** @type {any} */ (surface());
    const renderer = {
        domElement: { width: 1440 },
        getRenderTarget: () => null,
        setRenderTarget: vi.fn(),
        render: vi.fn()
    };
    const effect = shoreReflection(
        new T.Scene(),
        /** @type {any} */ (renderer),
        camera,
        new T.Group(),
        world
    );
    camera.position.set(0, 218, 218);
    camera.updateMatrixWorld();
    expect(visibleWater(camera, world)?.weight).toBeGreaterThan(0);
    effect.update();
    expect(renderer.render).not.toHaveBeenCalled();

    camera.position.set(0, 20, 20);
    renderer.render.mockImplementationOnce((_, eye) => {
        eye.userData.shoreWarmup.deferred = true;
    });
    time = 150;
    effect.update();
    expect(renderer.render).toHaveBeenCalledOnce();
    expect(effect.uniforms.gain.value).toBe(0);
    time += 16;
    effect.update();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(effect.uniforms.gain.value).toBeGreaterThan(0);
    time += 160;
    effect.update();
    expect(
        renderer.render.mock.lastCall?.[1].userData.shoreWarmup
    ).toBeUndefined();
    effect.dispose();
});
