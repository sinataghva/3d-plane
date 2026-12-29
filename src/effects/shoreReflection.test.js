import { expect, it, vi, afterEach } from 'vitest';
import * as T from 'three';
import { visibleWater, shoreReflection } from './shoreReflection.js';
import { installFlightNodes } from '../rendering/flightNodes.js';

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

it('drops the old shoreline across camera cuts without extra mirror renders', () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const camera = view();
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
        /** @type {any} */ (surface())
    );
    for (const x of [8000, 0]) {
        effect.update();
        expect(effect.uniforms.gain.value).toBeGreaterThan(0);
        time += 12;
        camera.position.x = x;
        effect.update();
        expect(effect.uniforms.gain.value).toBe(0);
        time += 150;
    }
    expect(renderer.render).toHaveBeenCalledTimes(2);
    effect.dispose();
});

it('spreads even small first draws across frames and finishes after a brief glimpse', () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const world = surface();
    const scene = new T.Scene();
    const meshes = Array.from({ length: 10 }, () => new T.Mesh());
    scene.add(...meshes);
    const renderer = {
        domElement: { width: 1440 },
        getRenderTarget: () => null,
        setRenderTarget: vi.fn(),
        contextNode: { value: {} },
        setRenderObjectFunction: vi.fn(),
        renderObject: vi.fn(() => {
            time += 0.75;
        }),
        render: vi.fn((_, eye) => {
            const draw = renderer.setRenderObjectFunction.mock.calls[0][0];
            for (const mesh of meshes)
                draw(mesh, scene, eye, mesh.geometry, mesh.material);
        })
    };
    vi.stubGlobal('document', {
        createElement: () => ({ getContext: () => ({}) })
    });
    try {
        installFlightNodes(renderer).contacts.map.dispose();
    } finally {
        vi.unstubAllGlobals();
    }
    const effect = shoreReflection(
        scene,
        /** @type {any} */ (renderer),
        view(),
        new T.Group(),
        /** @type {any} */ (world)
    );
    effect.update();
    expect(renderer.renderObject).toHaveBeenCalledTimes(4);
    expect(effect.uniforms.gain.value).toBe(0);
    world.obstacle.mockReturnValue('land');
    time += 150;
    effect.update();
    expect(renderer.render).toHaveBeenCalledOnce();
    world.obstacle.mockReturnValue('water');
    time += 150;
    effect.update();
    expect(renderer.renderObject).toHaveBeenCalledTimes(4 + 8);
    expect(effect.uniforms.gain.value).toBe(0);
    time += 16;
    effect.update();
    expect(renderer.renderObject).toHaveBeenCalledTimes(4 + 8 + 10);
    expect(effect.uniforms.gain.value).toBeGreaterThan(0);
    effect.dispose();
});

it('waits for the asynchronous mirror pipeline and restores the normal draw path', () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const update = vi.fn();
    const pipelines = {
        updateForRender: update,
        getForRender: vi.fn(),
        isReady: vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    };
    const camera = view();
    const renderer = {
        _pipelines: pipelines,
        domElement: { width: 1440 },
        getRenderTarget: () => null,
        setRenderTarget: vi.fn(),
        render: vi.fn((_, eye) => {
            pipelines.updateForRender({ camera });
            pipelines.updateForRender({ camera: eye });
        })
    };
    const effect = shoreReflection(
        new T.Scene(),
        /** @type {any} */ (renderer),
        camera,
        new T.Group(),
        /** @type {any} */ (surface())
    );
    effect.update();
    expect(pipelines.getForRender).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
    expect(pipelines.updateForRender).toBe(update);
    expect(effect.uniforms.gain.value).toBe(0);
    time += 16;
    effect.update();
    expect(renderer.render).toHaveBeenCalledOnce();
    time += 90;
    effect.update();
    expect(effect.uniforms.gain.value).toBeGreaterThan(0);
    expect(pipelines.updateForRender).toBe(update);
    effect.dispose();
});
