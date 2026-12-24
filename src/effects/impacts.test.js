import { test, expect } from 'vitest';
import * as THREE from 'three';
import { createImpacts, BOMB_LIFETIME, MAX_IMPACTS } from './impacts.js';
import { impactMotion, impactSeverity } from '../flight/impact.js';
import { createPlaneState } from '../flight/physics.js';
import { createWreckage } from './wreckage.js';
import { section, airframes } from './wreckageParts.js';

test('motion uses each flight model’s world units before speed is reset', () => {
    const robin = createPlaneState('cessna');
    const jet = createPlaneState('phantom');
    const motion = impactMotion({
        ...jet,
        isAirborne: true,
        speed: 1,
        verticalSpeed: -0.09
    });
    expect(motion.speed).toBe(60);
    expect(motion.sink).toBeCloseTo(5.4);
    expect(impactMotion({ ...robin, speed: 1 }).speed).toBe(25);
    expect(impactSeverity(motion, 'runway', false)).toBe(0);
    expect(impactSeverity({ ...motion, bank: 0.6 }, 'ground', false)).toBe(1);
    expect(impactSeverity({ ...motion, sink: 24 }, 'runway', false)).toBe(2);
    expect(impactSeverity({ ...motion, speed: 72 }, 'building', false)).toBe(2);
});

test('one bounded batch handles bursts, pauses, fading, water and disposal', () => {
    const scene = new THREE.Scene(),
        camera = new THREE.PerspectiveCamera();
    const fx = createImpacts(scene);
    for (let i = 0; i < 32; i++)
        fx.hit(new THREE.Vector3(i, 0, -100), 'runway');
    expect(fx.bombs).toHaveLength(MAX_IMPACTS);
    expect(fx.bombs[0].position.x).toBe(16);
    fx.advance(0.25);
    fx.render(camera, null);
    const batch = /** @type {THREE.Mesh<THREE.InstancedBufferGeometry>} */ (
        scene.children[0]
    );
    const light = /** @type {THREE.PointLight} */ (scene.children[1]);
    expect(batch.geometry.instanceCount).toBeGreaterThan(16);
    expect(batch.geometry.instanceCount).toBeLessThanOrEqual(16 * 96);
    expect(light.intensity).toBeGreaterThan(0);
    fx.advance(0);
    expect(fx.bombs[0].age).toBe(0.25);
    fx.advance(BOMB_LIFETIME);
    fx.render(camera, null);
    expect(batch.visible).toBe(false);
    fx.hit(new THREE.Vector3(0, 0, -80), 'water');
    fx.advance(0.4);
    fx.render(camera, null);
    expect(light.intensity).toBe(0);
    expect(batch.visible).toBe(true);
    fx.advance(6);
    expect(fx.bombs).toHaveLength(0);
    fx.dispose();
    expect(scene.children).toHaveLength(0);
});

test.each(['low', 'balanced', 'high'])(
    'lingering flames stay rooted and flicker independently at %s quality',
    (quality) => {
        const scene = new THREE.Scene();
        scene.userData.quality = quality;
        const camera = new THREE.PerspectiveCamera();
        const fx = createImpacts(scene);
        const batch = /** @type {THREE.Mesh<THREE.InstancedBufferGeometry>} */ (
            scene.getObjectByName('Impact plumes')
        );
        const hull = new THREE.Vector3(0, 1, -60);
        const { geometry } = batch;
        const center = geometry.getAttribute('center');
        const shape = geometry.getAttribute('shape');
        const effect = geometry.getAttribute('effect');
        /** @param {number} age */
        const sample = (age) => {
            fx.render(camera, {
                position: hull,
                source: hull,
                age,
                severity: 2,
                scale: 1,
                seed: 0.39,
                kind: 'runway'
            });
            const flames = [];
            for (let i = 0; i < geometry.instanceCount; i++) {
                if (effect.getX(i) > 0) continue;
                flames.push({
                    x: center.getX(i),
                    z: center.getZ(i),
                    bottom: center.getY(i) - shape.getY(i) / 2,
                    height: shape.getY(i),
                    opacity: effect.getZ(i)
                });
            }
            return flames;
        };
        const initial = sample(6);
        // The previous effect made one complete turn every 0.625 seconds.
        const later = sample(6.625);
        expect(initial.length).toBeGreaterThanOrEqual(5);
        expect(later).toHaveLength(initial.length);
        initial.forEach((site, i) => {
            expect(later[i].x).toBe(site.x);
            expect(later[i].z).toBe(site.z);
            expect(later[i].bottom).toBeCloseTo(site.bottom, 5);
            expect(later[i].height).not.toBeCloseTo(site.height, 5);
            expect(later[i].opacity).not.toBeCloseTo(site.opacity, 5);
        });
        expect(sample(6)).toEqual(initial);
        fx.dispose();
    }
);

test('seven sets of fracture stations distinguish wings, engines and special parts', () => {
    const point = new THREE.Vector3();
    expect(Object.keys(airframes)).toHaveLength(7);
    for (const id of Object.keys(airframes)) {
        expect(section(id, point.set(0, 1, 4), 2, 0)).toBe('Wing R');
        expect(section(id, point.set(0, 1, -4), 0, 0)).toBe('Hull');
    }
    expect(section('rafale', point.set(1.6, 2, -1.6), 2, 0)).toBe('Canard L');
    expect(section('cessna', point.set(3, 0.6, 0), 2, 0)).toBe('Propeller');
    const atlas = [-13.12, -6, 6, 13.12].map((z) =>
        section('atlas', point.set(3, 0.5, z), 2, 0)
    );
    expect(new Set(atlas).size).toBe(4);
    expect(atlas.every((id) => id.startsWith('Engine'))).toBe(true);
});

test('wreckage settles independently, sinks in water and leaves shared paint and source intact', () => {
    const scene = new THREE.Scene(),
        model = new THREE.Group();
    const paint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const z of [-4, 0, 4]) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint);
        mesh.position.set(0, 1, z);
        model.add(mesh);
    }
    scene.add(model);
    const world = /** @type {import('../scenery/geography.js').Geography} */ (
        /** @type {unknown} */ ({
            height: () => 0,
            obstacle: () => '',
            onRunway: () => true
        })
    );
    const state = createPlaneState('phantom');
    for (const kind of ['runway', 'water']) {
        state.crashReason = kind;
        const wreck = createWreckage(scene, world, model, state, {
            speed: 160,
            bank: 0,
            pitch: 0,
            sink: 8,
            heading: 0
        });
        expect(model.visible).toBe(false);
        expect(wreck.root.children).toHaveLength(3);
        let contacts = 0;
        let slide = 0;
        for (let frame = 0; frame < 120; frame++) {
            wreck.advance(1 / 30);
            contacts += wreck.sound.contacts.length;
            slide = Math.max(slide, wreck.sound.slide);
        }
        if (kind === 'water') {
            expect(contacts).toBe(0);
            expect(slide).toBe(0);
        } else {
            expect(contacts).toBeGreaterThan(0);
            expect(slide).toBeGreaterThan(0);
        }
        wreck.advance(6);
        expect(wreck.sound.slide).toBe(0);
        expect(wreck.sound.contacts).toEqual([]);
        const p = wreck.root.children[0].position.clone();
        expect(p.x).toBeGreaterThan(0);
        if (kind === 'water') expect(wreck.event.source?.y).toBeLessThan(0);
        else {
            wreck.advance(1);
            expect(wreck.root.children[0].position.distanceTo(p)).toBeLessThan(
                0.01
            );
        }
        wreck.dispose();
        expect(scene.children).toEqual([model]);
        expect(paint.color.getHex()).toBe(0xffffff);
        expect(model.visible).toBe(true);
    }
});

test('multi-material canards retain both sides of their paint', async () => {
    const { splitAirframe } = await import('./wreckage.js');
    const model = new THREE.Group();
    const skins = Array.from(
        { length: 6 },
        () => new THREE.MeshBasicMaterial()
    );
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.5), skins);
    canard.position.set(1.7, 2, 1.9);
    model.add(canard);
    const parts = splitAirframe(model, 'rafale', 2, 0);
    expect(parts.get('Canard R')?.children).toHaveLength(6);
    expect(canard.material).toBe(skins);
});

test('Maverick effects have a smaller flash and fade sooner than Mk-82 effects', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const fx = createImpacts(scene);
    const light = /** @type {THREE.PointLight} */ (scene.children[1]);
    const point = new THREE.Vector3(0, 0, -80);
    fx.hit(point, 'building');
    fx.render(camera, null);
    const flash = light.intensity;
    const size = fx.bombs[0].scale;
    fx.clear();
    fx.hit(point, 'building', 'agm65');
    fx.render(camera, null);
    expect(light.intensity).toBeGreaterThan(0);
    expect(light.intensity).toBeLessThan(flash);
    expect(fx.bombs[0].scale).toBeLessThan(size);
    fx.hit(point, 'building', 'mk82');
    fx.advance(BOMB_LIFETIME * 0.9);
    expect(fx.bombs).toHaveLength(1);
    expect(fx.bombs[0].scale).toBe(size);
    fx.dispose();
});

test('WebGPU wreckage borrows intact panels and disposes only its own fragments on retry', () => {
    const scene = new THREE.Scene();
    scene.userData.gpu = true;
    const model = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint);
    panel.position.set(1, 2, -5);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 12), paint);
    wing.position.y = 2;
    model.add(panel, wing);
    scene.add(model);
    const world = /** @type {any} */ ({
        height: () => 0,
        obstacle: () => '',
        onRunway: () => true
    });
    const wreck = createWreckage(
        scene,
        world,
        model,
        createPlaneState('phantom'),
        {
            speed: 160,
            bank: 0,
            pitch: 0,
            sink: 8,
            heading: 0
        }
    );
    let intact = 0,
        cut = 0,
        released = 0;
    for (const source of [panel, wing])
        source.geometry.addEventListener('dispose', () => {
            throw Error('Disposed live aircraft geometry');
        });
    wreck.root.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        expect(part.material).not.toBe(paint);
        expect(part.material.side).toBe(paint.side);
        expect(Object.hasOwn(part.material, 'customProgramCacheKey')).toBe(
            false
        );
        if (part.geometry === panel.geometry) {
            intact++;
            expect(
                part
                    .getWorldPosition(new THREE.Vector3())
                    .sub(wreck.event.position)
                    .distanceTo(panel.position)
            ).toBeLessThan(1e-5);
        } else {
            cut++;
            expect(part.geometry.attributes.position).not.toBe(
                wing.geometry.attributes.position
            );
            part.geometry.addEventListener('dispose', () => released++);
        }
    });
    expect(intact).toBe(1);
    expect(cut).toBeGreaterThan(1);
    wreck.dispose();
    expect(released).toBe(cut);
    expect(model.visible).toBe(true);
});
