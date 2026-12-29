import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { IMPACT_HOLD } from '../range/weaponFollow.js';
import { createMicaFollow } from './micaFollow.js';
import { advanceWrecks, loseControl } from './wrecks.js';

const dt = 1 / 60;
function missile(id, shooter = 'P6') {
    return {
        id,
        shooter,
        x: -180000,
        y: 534,
        z: 120000,
        yaw: 0,
        pitch: 0,
        remaining: 5
    };
}

it('follows only the most recent player launch and keeps its final position through impact', () => {
    const view = createMicaFollow();
    const first = missile(2),
        latest = missile(3),
        team = missile(4, 'P2');
    view.step([team], dt);
    expect(view.position).toBeNull();
    view.step([first], dt);
    latest.z += 720;
    view.step([first, latest, team], dt);
    expect(view.position.z).toBe(latest.z);
    expect(view.velocity.length()).toBe(0);
    latest.x += 50;
    view.step([first, latest, team], dt);
    expect(view.velocity.x).toBeCloseTo(3000);
    expect(view.preview.distanceTo(view.position)).toBeCloseTo(2000);
    latest.x += 33;
    view.step([first, team], dt);
    const center = new Vector3().copy(latest);
    expect(view.position).toEqual(center);
    expect(view.preview).toBeNull();
    expect(view.velocity.length()).toBe(0);
    const camera = new PerspectiveCamera();
    view.aim(camera);
    expect(camera.position.distanceTo(center)).toBeCloseTo(63);
    for (let i = 1; i < Math.round(IMPACT_HOLD / dt) - 1; i++)
        view.step([first, team], dt);
    expect(view.position).toEqual(center);
    view.step([first, team], dt);
    expect(view.position).toBeNull();
    view.step([first], dt);
    expect(view.position).toBeNull();
    view.reset();
    view.step([first], dt);
    expect(view.position.z).toBe(first.z);
});

it('orbits without modifying shot motion and resets the view for another launch', () => {
    const view = createMicaFollow();
    const camera = new PerspectiveCamera();
    const shot = missile(12);
    view.step([shot], dt);
    view.aim(camera);
    const initial = camera.position.clone();
    view.orbit(1, 0.2);
    view.aim(camera);
    expect(camera.position.distanceTo(initial)).toBeGreaterThan(5);
    expect(view.position.distanceTo(shot)).toBe(0);
    view.step([shot, missile(13)], dt);
    view.aim(camera);
    expect(camera.position).toEqual(initial);
    view.reset();
    expect(view.position).toBeNull();
    expect(view.preview).toBeNull();
});

it('keeps the damaged drone framed through splash, even with other wrecks present', () => {
    const view = createMicaFollow();
    const camera = new PerspectiveCamera();
    const shot = missile(2);
    shot.remaining = 0;
    const drone = { ...shot, z: shot.z + 4, yaw: 0.3, speed: 80 };
    const wrecks = [];
    loseControl(wrecks, { ...drone, x: drone.x + 450 }, missile(1));
    loseControl(wrecks, drone, shot);
    const wreck = wrecks[1];
    const world = { height: () => 0, obstacle: () => 'water' };
    view.step([shot], dt);
    view.aim(camera);
    const burst = camera.position.clone();
    view.step([], dt, wrecks);
    view.aim(camera);
    expect(camera.position.distanceTo(burst)).toBeLessThan(0.001);
    expect(view.preview).toBeNull();
    let previous = 15.75;
    for (let i = 0; i < 420 && wreck.landed < 0; i++) {
        advanceWrecks(wrecks, dt, world, shot, view.position);
        view.step([], dt, wrecks);
        view.aim(camera);
        camera.updateMatrixWorld();
        const point = new Vector3().copy(wreck);
        const screen = point.clone().project(camera);
        expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(
            0.4
        );
        expect(camera.position.y - wreck.y).toBeGreaterThan(3);
        if (wreck.age >= 2) {
            expect(view.position).toEqual(point);
            const range = camera.position.distanceTo(point);
            if (wreck.y > 180) expect(range).toBeCloseTo(15.75);
            expect(range).toBeGreaterThanOrEqual(previous - 1e-6);
            expect(range - previous).toBeLessThan(0.5);
            previous = range;
        }
    }
    expect(wreck.water).toBe(true);
    expect(previous).toBeCloseTo(26);
    const splash = camera.position.clone();
    for (let i = 0; i < 80; i++) {
        advanceWrecks(wrecks, dt, world, shot, view.position);
        view.step([], dt, wrecks);
        view.aim(camera);
        expect(view.position).not.toBeNull();
        expect(camera.position).toEqual(splash);
    }
    expect(view.velocity.length()).toBe(0);
    advanceWrecks(wrecks, dt, world, shot, view.position);
    view.step([], dt, wrecks);
    expect(view.position).toBeNull();
});

it('holds the existing wide view for a low hit over land', () => {
    const view = createMicaFollow();
    const camera = new PerspectiveCamera();
    const shot = missile(3);
    const wrecks = [];
    loseControl(wrecks, shot, shot);
    view.step([shot], dt);
    view.step([], dt, wrecks);
    const world = { height: () => shot.y - 20 };
    for (let i = 0; i < 60; i++) {
        advanceWrecks(wrecks, dt, world, shot, view.position);
        view.step([], dt, wrecks);
    }
    view.aim(camera);
    const [wreck] = wrecks;
    expect(wreck.landed).toBeGreaterThan(0);
    expect(wreck.water).toBe(false);
    expect(camera.position.distanceTo(wreck)).toBeGreaterThan(42);
    const position = camera.position.clone();
    for (let i = 0; i < 30; i++) {
        advanceWrecks(wrecks, dt, world, shot, view.position);
        view.step([], dt, wrecks);
    }
    view.aim(camera);
    expect(camera.position).toEqual(position);
});

it('allows orbit during descent and switches to a new player launch', () => {
    const view = createMicaFollow();
    const camera = new PerspectiveCamera();
    const shot = missile(3);
    const wrecks = [];
    loseControl(wrecks, shot, shot);
    view.step([shot], dt);
    view.step([], dt, wrecks);
    view.aim(camera);
    const before = camera.position.clone();
    view.orbit(0.5, 0.15);
    view.aim(camera);
    expect(camera.position.distanceTo(before)).toBeGreaterThan(5);
    const next = { ...missile(4), x: 1000 };
    view.step([next], dt, wrecks);
    expect(view.position.x).toBe(1000);
    expect(view.preview).not.toBeNull();
    expect(view.velocity.length()).toBe(0);
});
