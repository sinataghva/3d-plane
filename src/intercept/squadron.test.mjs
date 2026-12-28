import { expect, it, vi } from 'vitest';
import { createWingman } from './squadron.js';
import { drawWave, waveRandom } from './waves.js';

it('uses each origin once per shuffled set of five with four distinct objectives per launch', () => {
    const world = { minX: 0, minZ: 0, width: 421888, depth: 380928 };
    const remaining = [],
        random = waveRandom(209);
    for (let i = 0; i < 20; i++) {
        const origins = new Set();
        for (let j = 0; j < 5; j++) {
            const wave = drawWave(world, random, remaining);
            expect(new Set(wave.map((d) => d.city)).size).toBe(4);
            expect(new Set(wave.map((d) => d.origin)).size).toBe(1);
            origins.add(wave[0].origin);
        }
        expect(origins.size).toBe(5);
        expect(remaining).toEqual([]);
    }
});
it('waits for a free current report, spends its own last store and reloads in 30 seconds', () => {
    const jet = { id: 'P3', x: 0, y: 3300, z: 0, yaw: 0 };
    const fire = vi.fn(() => true);
    const fly = createWingman(jet, 2, {
        departure: { update: () => false },
        fire
    });
    jet.ammo = 1;
    const r = {
        id: 7,
        owner: 'P6',
        x: 9000,
        y: 1200,
        z: 0,
        heading: 90,
        speed: 200,
        age: 0,
        engaged: false
    };
    let tick = 0;
    function step(n) {
        while (n--) fly(++tick / 60, [r]);
    }
    step(36);
    r.owner = 'P3';
    r.engaged = true;
    step(36);
    r.engaged = false;
    r.age = 2;
    step(36);
    expect(fire).not.toHaveBeenCalled();
    r.age = 0;
    while (!fire.mock.calls.length && tick < 200) step(1);
    expect(fire).toHaveBeenCalledWith(jet, 7);
    expect(jet.ammo).toBe(0);
    r.engaged = true;
    step(1799);
    expect(jet.ammo).toBe(0);
    step(1);
    expect(jet.ammo).toBe(8);
    expect(fire).toHaveBeenCalledTimes(1);
});
