import { afterEach, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGulfFlyby } from './gulfFlyby.js';
import { gulfFade } from './gulfFade.js';

afterEach(() => vi.restoreAllMocks());

function setup(gpu) {
    const scene = new T.Scene();
    scene.userData.gpu = gpu;
    const plane = { position: { x: 42, y: 1, z: 90 }, yawAngle: Math.PI / 2 };
    const camera = new T.PerspectiveCamera(75, 16 / 9, 0.1, 2000);
    const canvas = { width: 1280, height: 720 };
    const rigs = [true, false].map(() => {
        const rotor = new T.Mesh(new T.BoxGeometry());
        rotor.name = 'Propeller';
        rotor.userData.joint = 'propeller';
        rotor.position.x = -1.6;
        return new T.Group().add(rotor);
    });
    const read = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async (path) => ({
            scene: rigs[Number(path.endsWith('/full.glb'))]
        }));
    return { scene, plane, camera, canvas, rigs, read };
}

it.each([true, false])(
    'tracks a repeatable, reversible pass on GPU=%s',
    async (gpu) => {
        const { scene, plane, camera, canvas, rigs, read } = setup(gpu);
        const flight = await createGulfFlyby(scene, camera, canvas, plane);
        expect(flight.stats().detail).toBe('compact');
        const aircraft = scene.children[0];
        const start = aircraft.position.clone();
        expect(start.toArray()).toEqual([expect.closeTo(42), 53, 550]);
        // The preview has its own origin and playhead.
        plane.position.x = -500;
        flight.update(5);
        expect(flight.stats().detail).toBe('blend');
        expect(rigs.every((r) => r.visible)).toBe(true);
        for (const rig of rigs) {
            const rotor = rig.children[0];
            expect(rotor.position.x).toBe(-1.6);
            expect(rotor.rotation.x).toBeCloseTo(Math.PI / 2);
            expect(rotor.material.userData.aircraftFade.change.value).toBe(
                flight.stats().blend
            );
        }
        const half = flight.stats().blend;
        flight.seek(10);
        expect(flight.stats().detail).toBe('full');
        expect(aircraft.position.toArray()).toEqual([42, 53, 90]);
        expect(aircraft.position.clone().project(camera).x).toBeCloseTo(0);
        flight.seek(15);
        expect(flight.stats().blend).toBeCloseTo(half);
        flight.play(false);
        flight.update(2);
        expect(flight.stats().seconds).toBe(15);
        flight.seek(10);
        const range = flight.stats().range;
        canvas.width = 318;
        camera.aspect = canvas.width / canvas.height;
        camera.updateProjectionMatrix();
        flight.update(0);
        expect(flight.stats().range).toBeGreaterThan(range);
        expect(flight.stats().pixels).toBeLessThan(canvas.width);
        flight.play(true);
        flight.update(10);
        expect(aircraft.position.distanceTo(start)).toBeCloseTo(0);
        expect(read).toHaveBeenCalledTimes(2);
        const free = rigs.map((r) =>
            vi.spyOn(r.children[0].geometry, 'dispose')
        );
        flight.dispose();
        flight.dispose();
        expect(scene.children).toHaveLength(0);
        for (const fn of free) expect(fn).toHaveBeenCalledOnce();
    }
);

it('releases a successful model when the companion GLB fails', async () => {
    const { scene, plane, camera, canvas, rigs, read } = setup(true);
    const free = vi.spyOn(rigs[1].children[0].material, 'dispose');
    read.mockRejectedValueOnce(Error('missing preview'));
    await expect(createGulfFlyby(scene, camera, canvas, plane)).rejects.toThrow(
        'missing preview'
    );
    expect(free).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
});

it('uses complementary shaders for instanced and individual WebGL aircraft', () => {
    const keys = new Set();
    for (const change of [undefined, { value: 0.33 }]) {
        for (const far of [false, true]) {
            const m = new T.MeshStandardMaterial();
            gulfFade(m, false, far, change);
            const shader = { ...T.ShaderLib.standard, uniforms: {} };
            m.onBeforeCompile(shader);
            keys.add(m.customProgramCacheKey());
            expect(shader.fragmentShader).toContain(
                far ? 'grain < detailAmount' : 'grain >= detailAmount'
            );
            expect(shader.uniforms.detailAmount).toBe(change);
            expect(
                shader.vertexShader.includes('detailAmount = aircraftDetail')
            ).toBe(!change);
        }
    }
    expect(keys.size).toBe(4);
});
