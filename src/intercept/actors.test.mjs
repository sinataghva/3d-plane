import { afterEach, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createActors } from './actors.js';
import { fallPosition } from './wrecks.js';
import { MAX_DRONES } from './waves.js';

afterEach(() => vi.restoreAllMocks());

async function setup(gpu = true) {
    const scene = new T.Scene();
    scene.userData.gpu = gpu;
    const plane = new T.Group();
    const camera = new T.PerspectiveCamera(60, 1, 0.1, 15000);
    const mount = new T.Mesh(new T.BoxGeometry());
    for (let i = 1; i <= 8; i++) {
        const m = mount.clone();
        m.name = 'MICA ' + i;
        plane.add(m);
    }
    const borrowed = vi.spyOn(mount.geometry, 'dispose');
    const read = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async () => {
            const rotor = new T.Mesh(new T.BoxGeometry());
            rotor.userData.joint = 'propeller';
            rotor.position.x = -1.68;
            const shell = new T.Mesh(new T.BoxGeometry());
            return { scene: new T.Group().add(shell, rotor) };
        });
    const actors = await createActors(scene, camera, { height: 800 }, plane);
    const game = { time: 0, ammo: 8, drones: [], shots: [], events: [] };
    return { scene, camera, read, borrowed, plane, actors, game };
}

const drone = (z, id = 1) => ({ x: 0, y: 0, z, yaw: 0, id });
const shot = (i) => ({ ...drone(-60, i + 1), station: i, pitch: 0, roll: 0 });
const cue = (kind, id) => ({ ...drone(-60, id), time: 0, kind });

it.each([true, false])(
    'shares the approved pair, culls, blends and restores the rack on GPU=%s',
    async (gpu) => {
        const { actors, game, scene, plane, read, borrowed } = await setup(gpu);
        game.drones = [
            drone(90),
            drone(-4200),
            drone(-500),
            drone(-40),
            drone(-10)
        ];
        game.shots = [shot(0)];
        game.ammo = 7;
        actors.update(game);
        expect(actors.stats()).toMatchObject({
            drones: 3,
            full: 2,
            compact: 2,
            mounted: 7,
            shots: 1,
            trails: 1
        });
        expect(plane.children[0].visible).toBe(false);
        expect(plane.children[1].visible).toBe(true);
        game.ammo = 8;
        game.shots = [];
        game.time = 2;
        actors.update(game);
        expect(actors.stats()).toMatchObject({
            mounted: 8,
            shots: 0,
            trails: 0
        });
        expect(read).toHaveBeenCalledTimes(2);
        actors.dispose();
        actors.dispose();
        expect(borrowed).not.toHaveBeenCalled();
        expect(scene.children.length).toBe(0);
    }
);

it('bounds all batches under repeated launches, with no simulation progress while paused', async () => {
    const { actors, game, scene } = await setup();
    game.shots = Array.from({ length: 8 }, (_, i) => shot(i));
    game.drones = Array.from({ length: MAX_DRONES + 8 }, (_, i) =>
        drone(-40, i)
    );
    for (let i = 0; i < 80; i++) {
        game.time = i / 60;
        for (const s of game.shots) s.x += 0.1;
        actors.update(game);
    }
    game.events = Array.from({ length: 48 }, (_, i) => ({
        ...cue(i % 2 ? 'kill' : 'impact', i),
        time: game.time - 0.25
    }));
    actors.update(game);
    const stats = actors.stats();
    expect(stats).toMatchObject({
        bursts: 8,
        impacts: 16,
        trails: 8,
        drones: MAX_DRONES,
        shots: 8
    });
    expect(stats.particles).toBeLessThanOrEqual(1024);
    expect(stats.calls).toBe(7);
    const vertices = scene.getObjectByName('Gulf · trails and airborne bursts')
        .geometry.attributes.position.array;
    expect(vertices.every(Number.isFinite)).toBe(true);
    const paused = vertices.slice();
    actors.update(game);
    expect(actors.stats()).toEqual(stats);
    expect(vertices.every((v, i) => v === paused[i])).toBe(true);
    game.time += 17;
    game.shots = [];
    actors.update(game);
    expect(actors.stats()).toMatchObject({
        trails: 0,
        bursts: 0,
        impacts: 0,
        particles: 0
    });
    actors.reset();
    expect(actors.stats().calls).toBe(0);
    actors.dispose();
});

it('deduplicates impact cues and clears active effects across a retry', async () => {
    const { actors, game } = await setup();
    game.events = [cue('kill', 1), cue('impact', 2)];
    game.time = 0.4;
    actors.update(game);
    actors.update(game);
    expect(actors.stats()).toMatchObject({ impacts: 1, bursts: 1 });
    game.time = 0;
    game.events = [];
    actors.update(game);
    expect(actors.stats()).toMatchObject({
        impacts: 0,
        bursts: 0,
        particles: 0
    });
    game.events = [cue('impact', 2)];
    actors.update(game);
    expect(actors.stats().impacts).toBe(1);
    actors.dispose();
});

it('keeps the body, propeller, projectile and trail local across an anchor crossing', async () => {
    const { actors, camera, scene, game } = await setup();
    const seam = 500096;
    const offset = { x: seam + 0.013, y: 1100.125, z: -seam - 40.013 };
    game.drones = [{ ...drone(0), ...offset }];
    game.shots = [{ ...shot(0), ...offset }];
    const batch = scene.getObjectByName('Gulf · arcade flight');
    const trail = scene.getObjectByName('Gulf · trails and airborne bursts');
    for (const dx of [-0.002, 0.002, -0.002]) {
        camera.position.set(seam + dx, 1100, -seam);
        actors.update(game);
        const active = batch.children.filter((child) => child.visible);
        expect(active.length).toBeGreaterThanOrEqual(3);
        for (const mesh of active) {
            const m = new T.Matrix4();
            mesh.getMatrixAt(0, m);
            const position = mesh.localToWorld(
                new T.Vector3().setFromMatrixPosition(m)
            );
            expect(
                Math.min(
                    Math.abs(position.x - offset.x),
                    Math.abs(position.x - offset.x + 1.68)
                )
            ).toBeLessThan(0.00005);
            expect(position.z).toBeCloseTo(offset.z, 4);
        }
        expect(trail.visible).toBe(true);
        const vertex = new T.Vector3().fromBufferAttribute(
            trail.geometry.attributes.position,
            0
        );
        expect(vertex.length()).toBeLessThan(300);
        expect(trail.localToWorld(vertex).distanceTo(offset)).toBeLessThan(10);
    }
    actors.dispose();
});

it('loads the regular mission aircraft URLs and keeps distant bursts inside the existing batch', async () => {
    const { actors, game, read } = await setup();
    expect(read.mock.calls.map(([url]) => url)).toEqual([
        import.meta.env.BASE_URL + 'aircraft/provence/shahed/compact.glb',
        import.meta.env.BASE_URL + 'aircraft/provence/shahed/full.glb'
    ]);
    game.events = [{ ...cue('kill', 1), z: -13000 }];
    game.time = 0.2;
    actors.update(game);
    const air = actors.stats();
    expect(air.calls).toBe(1);
    expect(air.particles).toBeGreaterThan(0);
    expect(air.particles).toBeLessThan(20);
    game.time = 4;
    actors.update(game);
    expect(actors.stats().particles).toBe(0);
    game.events.push({ ...cue('impact', 2), time: 4 });
    actors.update(game);
    expect(actors.stats()).toMatchObject({ particles: 1, impacts: 1 });
    game.time = 5;
    actors.update(game);
    expect(actors.stats()).toMatchObject({ particles: 0, impacts: 1 });
    actors.dispose();
});

it('separates same-rail squadron trails and reserves player mounts for player launches', async () => {
    const { actors, game } = await setup();
    game.shots = Array.from({ length: 12 }, (_, i) => ({
        ...shot(i % 2),
        id: i + 1,
        shooter: 'P' + (Math.floor(i / 2) + 1),
        x: i - 6
    }));
    game.ammo = 6;
    actors.update(game);
    expect(actors.stats()).toMatchObject({ shots: 12, mounted: 6, trails: 12 });
    game.time = 0.1;
    game.shots = game.shots.filter((s) => s.shooter !== 'P6');
    game.ammo = 8;
    actors.update(game);
    expect(actors.stats()).toMatchObject({ shots: 10, mounted: 8, trails: 12 });
    game.time = 1.6;
    actors.update(game);
    expect(actors.stats()).toMatchObject({ shots: 10, mounted: 8, trails: 10 });
    actors.reset();
    expect(actors.stats()).toMatchObject({ shots: 0, mounted: 8, trails: 0 });
    actors.dispose();
});

it('keeps the first smoke segment behind the nozzle between fast flight samples', async () => {
    const { actors, game, scene } = await setup();
    const missile = shot(0);
    game.shots = [missile];
    const trail = scene.getObjectByName('Gulf · trails and airborne bursts');
    actors.update(game);
    for (const time of [1 / 30, 1 / 20]) {
        game.time = time;
        missile.x = time * 2400;
        actors.update(game);
        const { position, color } = trail.geometry.attributes;
        let smoke = 0;
        for (let i = 0; i < (trail.geometry.drawRange.count / 6) * 4; i++) {
            if (color.getX(i) > 1) continue;
            smoke++;
            expect(position.getX(i) + trail.position.x).toBeLessThanOrEqual(
                missile.x - 1.54
            );
        }
        expect(smoke).toBeGreaterThan(0);
    }
    actors.dispose();
});

it('keeps the close MICA exhaust steady across smoke sample boundaries', async () => {
    const { actors, camera, scene, game } = await setup();
    const missile = shot(0);
    game.shots = [missile];
    const trail = scene.getObjectByName('Gulf · trails and airborne bursts');
    const geo = trail.geometry;
    let initial;
    for (let i = 0; i < 24; i++) {
        game.time = i / 120;
        missile.x = i * 10;
        camera.position.set(missile.x - 9, 3, missile.z + 3);
        camera.lookAt(missile.x, 0, missile.z);
        actors.update(game);
        const { position, color } = geo.attributes;
        const hot = [];
        for (let j = 0; j < (geo.drawRange.count / 6) * 4; j++) {
            if (color.getX(j) <= 1) continue;
            const x = position.getX(j) + trail.position.x - missile.x;
            expect(x).toBeGreaterThan(-3.6);
            expect(Math.abs(position.getY(j))).toBeLessThan(0.21);
            hot.push([x, position.getY(j), position.getZ(j), color.getW(j)]);
        }
        expect(hot.length).toBeGreaterThan(0);
        initial ??= hot;
        expect(hot).toHaveLength(initial.length);
        hot.forEach((v, j) =>
            v.forEach((n, k) => expect(n).toBeCloseTo(initial[j][k], 4))
        );
    }
    actors.dispose();
});

it('advects the close MICA wake only while the simulation clock advances', async () => {
    const { actors, camera, scene, game } = await setup();
    const missile = shot(0);
    game.shots = [missile];
    camera.position.set(-9, 3, missile.z + 3);
    camera.lookAt(missile.x, 0, missile.z);
    const geo = scene.getObjectByName(
        'Gulf · trails and airborne bursts'
    ).geometry;
    function frame(time) {
        game.time = time;
        actors.update(game);
        const { position, color } = geo.attributes;
        const wake = [];
        for (let i = 0; i < (geo.drawRange.count / 6) * 4; i += 4) {
            if (color.getX(i) > 1) continue;
            const x = (position.getX(i) + position.getX(i + 2)) / 2;
            expect(x).toBeLessThan(-1.55);
            wake.push(x);
        }
        return wake;
    }
    const initial = frame(0);
    const moving = frame(1 / 120);
    expect(moving).not.toEqual(initial);
    expect(frame(1 / 120)).toEqual(moving);
    actors.dispose();
});

it('keeps wreck smoke round and continuous at high descent speed and still on pause', async () => {
    const { actors, game, scene } = await setup();
    const w = {
        ...shot(0),
        origin: { ...drone(-60), y: 850 },
        shotId: 2,
        age: 5,
        speed: 60,
        heading: 0,
        landed: -1
    };
    fallPosition(w, w.age, w);
    game.wrecks = [w];
    game.time = w.age;
    actors.update(game);
    const geo = scene.getObjectByName(
        'Gulf · trails and airborne bursts'
    ).geometry;
    const { position, color } = geo.attributes;
    const vertex = (i) => new T.Vector3().fromBufferAttribute(position, i);
    const count = (geo.drawRange.count / 6) * 4;
    const centres = [];
    for (let i = 0; i < count; i += 4) {
        if (color.getX(i) > 1) continue; // Wing fire
        const corner = vertex(i);
        expect(corner.distanceTo(vertex(i + 1))).toBeCloseTo(
            corner.distanceTo(vertex(i + 3)),
            3
        );
        centres.push((position.getY(i) + position.getY(i + 2)) / 2);
    }
    expect(centres.length).toBeGreaterThan(20);
    for (let i = 1; i < 20; i++) {
        expect(centres[i] - centres[i - 1]).toBeGreaterThan(0);
        expect(centres[i] - centres[i - 1]).toBeLessThan(0.6);
    }
    const frozen = position.array.slice(0, count * 3);
    actors.update(game);
    expect(position.array.slice(0, count * 3)).toEqual(frozen);
    actors.dispose();
});

it('draws a damaged body outside the live drone count and clears both on reset', async () => {
    const { actors, game, scene } = await setup();
    const w = {
        ...shot(0),
        origin: drone(-60),
        shotId: 2,
        age: 0.2,
        speed: 60,
        heading: 0,
        landed: -1,
        water: false
    };
    game.wrecks = [w];
    actors.update(game);
    expect(actors.stats()).toMatchObject({ wrecks: 1, drones: 0 });
    const geo = scene.getObjectByName(
        'Gulf · trails and airborne bursts'
    ).geometry;
    const hasFire = () => {
        for (let i = 0; i < (geo.drawRange.count / 6) * 4; i += 4) {
            if (geo.attributes.color.getX(i) > 1) return true;
        }
        return false;
    };
    expect(hasFire()).toBe(true);
    w.landed = 0.4;
    w.water = true;
    actors.update(game);
    expect(hasFire()).toBe(false);
    expect(actors.stats().wrecks).toBe(0);
    expect(actors.stats().particles).toBeGreaterThan(0);
    actors.reset();
    expect(actors.stats()).toMatchObject({ wrecks: 0, particles: 0 });
    actors.dispose();
});
