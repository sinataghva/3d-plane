import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { addClouds, addWeatherClouds } from './clouds.js';
import { createCloudField, cloudDensity } from './cloudField.js';

const weather = {
    cover: 0.64,
    base: 745,
    depth: 500,
    rain: 0,
    dusk: 0,
    night: 0
};

it('keeps a deterministic cloud field, fading at both altitudes and thickening in place', () => {
    const field = createCloudField();
    expect(field.byteLength).toBe(256 * 1024);
    const copy = createCloudField();
    expect(field.every((value, i) => value === copy[i])).toBe(true);
    let dark = 0,
        clear = 0;
    for (let i = -5000; i < 5000; i += 100) {
        const sample = (/** @type {number} */ cover, y = 900) =>
            cloudDensity(field, { ...weather, cover }, i, y, -i);
        expect(sample(1, 745)).toBe(0);
        expect(sample(1, 1245)).toBe(0);
        expect(sample(0)).toBe(0);
        const thin = sample(0.35),
            medium = sample(0.65),
            thick = sample(0.95);
        expect(thin).toBeLessThanOrEqual(medium);
        expect(medium).toBeLessThanOrEqual(thick);
        if (medium === 1) dark++;
        if (medium === 0) clear++;
    }
    expect(dark).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(0);
});

it('places the WebGL fallback in the active weather band even far from the origin', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(65, 2, 0.1, 18000);
    camera.position.set(182000, 840, -65000);
    const clouds = addClouds(scene, new THREE.Texture(), createCloudField());
    clouds.update(0.1, camera, weather);
    const group = scene.children[0];
    const transform = new THREE.Matrix4();
    let count = 0;
    for (const mesh of group.children) {
        if (!(mesh instanceof THREE.InstancedMesh))
            throw Error('Missing sprite batch');
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, transform);
            const y = transform.elements[13];
            if (y <= weather.base || y >= weather.base + weather.depth)
                throw Error('Sprite outside layer');
            count++;
        }
    }
    expect(count).toBeGreaterThan(100);
    clouds.update(0, camera, { ...weather, cover: 0 });
    expect(group.visible).toBe(false);
    clouds.dispose();
    expect(scene.children.length).toBe(0);
});

it.each([true, false])(
    'caps WebGPU targets, skips clear skies and restores state on failure (compact=%s)',
    async (compact) => {
        const scene = new THREE.Scene();
        scene.userData.gpu = true;
        const camera = new THREE.PerspectiveCamera(75, 2, 0.1, 18000);
        const original = new THREE.RenderTarget();
        const renderer = {
            domElement: { width: 4096, height: 2048 },
            getRenderTarget: () => original,
            setRenderTarget: vi.fn(),
            render: vi.fn()
        };
        const clouds = await addWeatherClouds(
            scene,
            /** @type {any} */ (renderer),
            camera,
            compact
        );
        clouds.update(0, camera, { ...weather, cover: 0 });
        expect(renderer.render).not.toHaveBeenCalled();
        clouds.update(0.1, camera, weather);
        const target = renderer.setRenderTarget.mock.calls[0][0];
        expect(target.width).toBe(compact ? 340 : 896);
        expect(target.height).toBe(target.width / 2);
        expect(target.depthBuffer).toBe(false);
        expect(camera.layers.test(scene.children[0].layers)).toBe(true);
        renderer.render.mockImplementationOnce(() => {
            throw Error('interrupted');
        });
        expect(() => clouds.update(0.1, camera, weather)).toThrow(
            'interrupted'
        );
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(original);
        clouds.dispose();
        expect(camera.layers.mask).toBe(1);
        expect(scene.children.length).toBe(0);
        original.dispose();
    }
);
