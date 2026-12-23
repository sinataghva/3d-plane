import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { aircraftReflection } from './aircraftReflection.js';

it('isolates the reflected aircraft and restores the main render target, including on failure', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(0, 15, 30);
    camera.lookAt(0, 0, 0);
    const aircraft = new THREE.Group();
    aircraft.position.y = 5;
    const body = new THREE.Mesh(),
        water = new THREE.Mesh();
    aircraft.add(body);
    scene.add(aircraft, water);
    const surface = vi.fn(() => 'land');
    const original = new THREE.WebGLRenderTarget();
    const renderer = {
        domElement: { width: 1280 },
        initRenderTarget: vi.fn(),
        getRenderTarget: () => original,
        getClearAlpha: () => 1,
        getClearColor: (/** @type {THREE.Color} */ color) =>
            color.setHex(0xaabbcc),
        setRenderTarget: vi.fn(),
        setClearColor: vi.fn(),
        render: vi.fn((_, eye) => {
            expect(eye.layers.test(body.layers)).toBe(true);
            expect(eye.layers.test(water.layers)).toBe(false);
            if (eye.position.y === -19) return;
            expect(eye.position.y).toBe(-15);
            throw Error('interrupted');
        })
    };
    const pass = aircraftReflection(
        scene,
        /** @type {any} */ (renderer),
        camera,
        aircraft,
        /** @type {any} */ ({ height: () => 0, obstacle: surface })
    );
    pass.prepare();
    expect(pass.uniforms.strength.value).toBe(0);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(original);
    pass.update();
    expect(renderer.render).toHaveBeenCalledTimes(1);
    surface.mockReturnValue('water');
    expect(() => pass.update()).toThrow('interrupted');
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(original);
    expect(renderer.setClearColor).toHaveBeenLastCalledWith(
        new THREE.Color(0xaabbcc),
        1
    );
    aircraft.position.y = 900;
    pass.update();
    expect(pass.uniforms.strength.value).toBe(0);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    pass.dispose();
    expect(body.layers.mask).toBe(1);
    expect(scene.children).toEqual([aircraft, water]);
    original.dispose();
});
