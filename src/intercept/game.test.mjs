import { describe, it, expect, vi } from 'vitest';
import { createGame } from './game.js';
import { createPatrol, contains } from './patrol.js';
import {
    drawWave,
    waveRandom,
    WAVE_INTERVAL,
    GAME_SPEED,
    MAX_DRONES
} from './waves.js';

const dt = 1 / 60;
function trial(mode, missDemo = false, seed = 2026) {
    const world = {
        spawn: { x: 0, y: 0.5, z: 0, yaw: 0 },
        minX: -206848,
        minZ: -190464,
        maxX: 215040,
        maxZ: 190464,
        width: 421888,
        depth: 380928,
        height: vi.fn(() => 5),
        coarseTerrainHeight: vi.fn(() => 7)
    };
    const plane = {
        position: { x: 0, y: 400, z: 0 },
        yawAngle: 0,
        pitchAngle: 0,
        rollAngle: 0
    };
    const stations = Array.from({ length: 8 }, (_, i) => ({
        x: -2,
        y: 1,
        z: i + 1
    }));
    const g = createGame({
        mode,
        world,
        plane,
        stations,
        seed,
        missDemo
    });
    const { state: s, step } = g;
    const run = (frames, aims = []) => {
        for (let i = 0; i < frames; i++) step(dt, aims, false);
    };
    const aim = (d = s.drones[0], distance = 3000) => ({
        id: d.id,
        distance,
        inside: true,
        visual: false,
        radar: false,
        azimuth: 0,
        elevation: 0
    });
    function acquire(a = [aim()]) {
        step(dt, a, true);
        run(26, a);
        expect(s.lock).toBe('locked');
    }
    return { ...g, world, plane, s, run, aim, acquire };
}

describe('first playable tick and seeded waves', () => {
    it('restarts the same scramble without replaying stale IDs or waiting for takeoff', () => {
        const { s, run, step, reset } = trial('endless');
        expect(s.drones).toHaveLength(0);
        step(0, [], false);
        expect(s.events).toHaveLength(0);
        run(1);
        const first = s.drones.map((d) => [d.x, d.zone]);
        expect(s.events[0]).toMatchObject({ kind: 'start', time: 0 });
        run(WAVE_INTERVAL * 60 - 2);
        expect(s.wave).toBe(1);
        run(1);
        expect(s.drones).toHaveLength(8);
        const last = s.events.at(-1);
        expect(last.time).toBeCloseTo(120);
        expect(last.kind).toBe('wave');
        reset();
        expect(s.events).toHaveLength(0);
        run(1);
        expect(s.drones.map((d) => [d.x, d.zone])).toEqual(first);
        expect(s.events[0].id).toBeGreaterThan(last.id);
    });
    it('schedules every wave on its exact tick through a four-hour sortie', () => {
        const { s, run, acquire, aim, step } = trial('endless');
        run(1);
        for (let wave = 1; wave <= 120; wave++) {
            const targets = s.drones.map((d) => aim(d));
            for (let i = 0; i < 4; i++) {
                acquire(targets);
                step(dt, targets, true);
            }
            const ticksRemaining = Math.round(
                (wave * WAVE_INTERVAL - s.time) * 60
            );
            run(ticksRemaining);
            expect(s.wave).toBe(wave + 1);
            expect(s.time).toBe(wave * WAVE_INTERVAL);
            expect(s.score).toBe(wave * 4);
            expect(s.drones).toHaveLength(4);
            expect(s.events.length).toBeLessThanOrEqual(48);
            expect(s.shots).toHaveLength(0);
        }
    });
    it('uses the five fixed sites with two local objectives and both reserve objectives', () => {
        const { world, plane } = trial('wave');
        const { sectors } = createPatrol(world, plane, 25, false);
        const zonesAt = (x, z) =>
            sectors.filter((s) => contains(s.points, x, z)).map((s) => s.zone);
        const expected = {
            A: ['Kish', 'Abu Dhabi', 'Khalifa Port'],
            B: ['Bandar-e Lengeh', 'Dubaï', 'Charjah'],
            C: ['Qeshm', 'Oumm al-Qaïwaïn', 'Ras el Khaïmah'],
            E: ['Sirik', 'Fujaïrah', 'Dibba'],
            F: ['Bandar-e Jask', 'Sohar', 'Saham']
        };
        const rand = waveRandom(25),
            bag = [];
        const pins = new Map();
        for (let i = 0; i < 10; i++) {
            const routes = drawWave(world, rand, bag);
            const { x, z, zone, origin } = routes[0];
            const [site, ...local] = expected[zone];
            expect(origin).toBe(site);
            expect(zonesAt(x, z)).toEqual([zone]);
            expect(routes.map((r) => r.city).sort()).toEqual(
                [...local, 'Al Aïn', 'Al Madam'].sort()
            );
            for (const r of routes) {
                expect(r).toMatchObject({ x, z, zone, origin });
                expect(zonesAt(r.endX, r.endZ)).toEqual([
                    local.includes(r.city) ? zone : 'D'
                ]);
                const pin = [x, z, r.endX, r.endZ];
                const key = origin + r.city;
                if (pins.has(key)) expect(pin).toEqual(pins.get(key));
                pins.set(key, pin);
                expect(
                    Math.ceil(r.distance / GAME_SPEED / WAVE_INTERVAL) * 4
                ).toBeLessThanOrEqual(MAX_DRONES);
            }
        }
        expect(pins.size).toBe(20);
    });
    it('can display more than 24 concurrent drones without interceptions', () => {
        const { s, run } = trial('endless');
        run(6 * WAVE_INTERVAL * 60);
        expect(s.drones.length).toBeGreaterThan(24);
        expect(s.drones.length).toBeLessThanOrEqual(MAX_DRONES);
    });
    it('keeps flying at ten impacts, stops at eleven and clears all active actors on retry', () => {
        const { s, run, reset, world } = trial('endless');
        for (let i = 0; i < 2400 * 60 && s.impacts < 10; i++) run(1);
        expect(s).toMatchObject({ impacts: 10, score: 0, status: 'running' });
        expect(s.events.at(-1).kind).toBe('warning');
        run(600 * 60);
        expect(s).toMatchObject({
            impacts: 11,
            score: 0,
            status: 'lost',
            shots: [],
            drones: []
        });
        expect(s.pins).toHaveLength(11);
        expect(s.events.at(-1).kind).toBe('defeat');
        expect(world.height).not.toHaveBeenCalled();
        const time = s.time;
        run(600);
        expect(s.time).toBe(time);
        reset();
        expect(s).toMatchObject({
            time: 0,
            wave: 0,
            impacts: 0,
            score: 0,
            ammo: 8,
            pins: [],
            events: [],
            status: 'running'
        });
    });
    it('plays one wave only and reports failure after the fourth miss', () => {
        const { s, run } = trial('wave');
        run((MAX_DRONES / 4) * WAVE_INTERVAL * 60);
        expect(s).toMatchObject({ wave: 1, impacts: 4, status: 'lost' });
    });
});

describe('acquisition and arcade effects', () => {
    it('requires an independent second edge after confirmation and ignores early taps', () => {
        const { s, step, run, aim } = trial('homing');
        run(1);
        const a = [aim(undefined, 16000)];
        step(dt, a, true);
        step(dt, a, true);
        run(24, a);
        expect(s.lock).toBe('seeking');
        step(dt, a, true);
        expect(s.lock).toBe('locked');
        run(4, a);
        expect(s.ammo).toBe(8);
        step(dt, a, true);
        expect(s.shots[0]).toMatchObject({ station: 0, x: -2, y: 401, z: 1 });
        expect(s.ammo).toBe(7);
        run(210);
        expect(s).toMatchObject({
            status: 'won',
            score: 1,
            impacts: 0,
            shots: []
        });
        expect(s.events.map((e) => e.kind)).toEqual([
            'lock',
            'launch',
            'kill',
            'win'
        ]);
    });
    it('rejects >16 km, taps after loss and off-axis switches despite another candidate', () => {
        const { s, step, run, aim, acquire, cancel } = trial('rack');
        run(1);
        const far = [aim(undefined, 16001)];
        step(dt, far, true);
        run(60, far);
        expect(s.lock).toBe('seeking');
        cancel();
        acquire();
        step(dt, [{ ...aim(), inside: false }, aim(s.drones[1])], true);
        expect(s).toMatchObject({
            lock: 'idle',
            targetId: null,
            shots: [],
            ammo: 8
        });
        acquire();
        cancel();
        step(dt, [aim()], true);
        expect(s.shots).toEqual([]);
    });
    it('cannot release a shot during the lock-only demonstration', () => {
        const { s, step, run, aim, acquire } = trial('lock');
        run(1);
        acquire();
        step(dt, [aim()], true);
        expect(s).toMatchObject({ lock: 'locked', ammo: 8 });
    });
    it('consumes eight distinct stations and restores the rack 1800 ticks after launch eight', () => {
        const { s, step, run, aim, acquire } = trial('rack');
        run(1);
        const all = s.drones.map((d) => aim(d));
        for (let i = 0; i < 8; i++) {
            acquire(all);
            step(dt, all, true);
            expect(s.shots.at(-1).station).toBe(i);
            expect(new Set(s.shots.map((q) => q.targetId)).size).toBe(
                s.shots.length
            );
        }
        expect(s).toMatchObject({ ammo: 0, reload: 30 });
        run(1799);
        expect(s).toMatchObject({ score: 8, ammo: 0, shots: [] });
        run(1);
        expect(s).toMatchObject({ ammo: 8, reload: 0 });
        expect(s.events.at(-1).kind).toBe('reload');
    });
    it('pins a nearby impact at ground height without duplicating score', () => {
        const { s, run } = trial('impact');
        run(359);
        expect(s.impacts).toBe(0);
        run(2);
        expect(s).toMatchObject({ impacts: 1, status: 'lost', score: 0 });
        expect(s.pins[0]).toMatchObject({ kind: 'impact', zone: 'Est' });
        expect(s.pins[0].y).toBeCloseTo(5);
    });
    it('wins the 90-second single trial on a timely launch and loses on late release', () => {
        for (const [seconds, expected] of [
            [30, 'won'],
            [89, 'lost']
        ]) {
            const { s, run, step, acquire, aim } = trial('single');
            run(seconds * 60);
            acquire();
            step(dt, [aim()], true);
            run(90 * 60);
            expect(s.status).toBe(expected);
            expect(s.score + s.impacts).toBe(1);
        }
    });
    it('cancels a shot on crash and ignores a stale aim after retry', () => {
        const { plane, s, run, step, acquire, aim, reset } = trial('homing');
        run(1);
        const stale = [aim()];
        acquire(stale);
        step(dt, stale, true);
        plane.isCrashed = true;
        run(1);
        expect(s).toMatchObject({
            status: 'lost',
            shots: [],
            drones: [],
            score: 0
        });
        plane.isCrashed = false;
        reset();
        step(dt, stale, true);
        run(60, stale);
        expect(s).toMatchObject({ targetId: null, ammo: 8, score: 0 });
    });
});

it('keeps seeker ranking independent of the stabilized scope and skips only pending targets', () => {
    const { run, step, aim, acquire, s } = trial('rack');
    run(1);
    const a = aim(s.drones[0]),
        b = aim(s.drones[1]);
    a.seekerScore = 80;
    b.seekerScore = 20;
    b.elevation = 35;
    acquire([a, b]);
    expect(s.targetId).toBe(b.id);
    step(dt, [a, b], true);
    expect(s.shots[0].targetId).toBe(b.id);
    acquire([a, b]);
    expect(s.targetId).toBe(a.id);
});
it('releases the first reservation in the development miss study and permits a retry on that track', () => {
    const { run, step, aim, acquire, s, reset } = trial('homing', true);
    for (let i = 0; i < 2; i++) {
        run(1);
        const track = s.drones[0];
        acquire();
        step(dt, [aim()], true);
        run(60);
        step(dt, [aim()], true);
        run(30, [aim()]);
        expect(s.lock).toBe('seeking');
        expect(s.targetId).toBeNull();
        run(40);
        expect(s.shots).toEqual([]);
        expect(s.events.at(-1).kind).toBe('miss');
        expect(s.drones).toEqual([track]);
        expect(s.score).toBe(0);
        acquire();
        expect(s.targetId).toBe(track.id);
        step(dt, [aim()], true);
        run(180);
        expect(s.score).toBe(1);
        expect(s.status).toBe('won');
        reset();
    }
});

describe('squadron launches', () => {
    const jet = {
        kind: 'fighter',
        id: 'P1',
        x: 0,
        y: 400,
        z: 0,
        pitch: 0,
        yaw: 0,
        roll: 0,
        speed: 240,
        ammo: 8
    };
    it('keeps player acquisition exclusive, shares shot reservations and credits the shooter after handoff', () => {
        const { s, fireFriendly, step, run, aim, acquire } = trial('rack');
        run(1);
        const [a, b, c] = s.drones;
        step(dt, [aim(a)], true);
        expect(fireFriendly(jet, a.id)).toBe(false);
        run(26, [aim(a)]);
        expect(fireFriendly(jet, a.id)).toBe(false);
        const other = { ...jet, id: 'P2' };
        expect(fireFriendly(other, b.id)).toBe(true);
        expect(fireFriendly(jet, b.id)).toBe(false);
        expect(s).toMatchObject({
            ammo: 8,
            reload: 0,
            lock: 'locked',
            targetId: a.id
        });
        expect(other.ammo).toBe(8);
        expect(s.shots[0]).toMatchObject({ shooter: 'P2', targetId: b.id });
        expect(s.events.at(-1)).toMatchObject({
            kind: 'launch',
            shooter: 'P2'
        });
        other.id = 'P4';
        step(dt, [aim(a)], true);
        expect(s.shots[1]).toMatchObject({ shooter: 'P6', targetId: a.id });
        expect(fireFriendly(jet, a.id)).toBe(false);
        acquire([aim(b), aim(c)]);
        expect(s.targetId).toBe(c.id);
        run(200);
        expect(s).toMatchObject({ score: 1, teamScore: 2, ammo: 7, shots: [] });
        expect(
            s.events
                .filter((e) => e.kind === 'kill')
                .map((e) => e.shooter)
                .sort()
        ).toEqual(['P2', 'P6']);
    });
    it('rejects invalid and distant launches, then releases from the moving teammate mount', () => {
        const { s, fireFriendly, run } = trial('rack');
        run(1);
        const target = s.drones[0];
        for (const invalid of [
            { id: 'P6' },
            { ammo: 0 },
            { ammo: 9 },
            { kind: 'awacs' },
            { x: -20000 }
        ]) {
            expect(fireFriendly({ ...jet, ...invalid }, target.id)).toBe(false);
        }
        expect(
            fireFriendly({ ...jet, yaw: Math.PI / 2, ammo: 5 }, target.id)
        ).toBe(true);
        expect(s.shots[0]).toMatchObject({ station: 3, shooter: 'P1' });
        expect(s.shots[0].x).toBeCloseTo(4);
        expect(s.shots[0].z).toBeCloseTo(2);
        expect(s.shots[0].y).toBeCloseTo(399.4);
        run(6);
        expect(s.shots[0].z).toBeCloseTo(2 - 24 - 1.5);
    });
    it('retains the target after a seeded miss and permits another pilot to claim it after a retry', () => {
        const { s, fireFriendly, run, reset } = trial('rack', false, 1536);
        for (let i = 0; i < 2; i++) {
            run(1);
            const d = s.drones[0];
            expect(fireFriendly(jet, d.id)).toBe(true);
            run(180);
            expect(s.events.at(-1)).toMatchObject({
                kind: 'miss',
                shooter: 'P1'
            });
            expect(s).toMatchObject({
                shots: [],
                score: 0,
                teamScore: 0,
                ammo: 8
            });
            expect(s.drones).toContain(d);
            expect(fireFriendly({ ...jet, id: 'P3' }, d.id)).toBe(true);
            run(180);
            expect(s.events.at(-1)).toMatchObject({
                kind: 'kill',
                shooter: 'P3'
            });
            expect(s).toMatchObject({ score: 0, teamScore: 1, ammo: 8 });
            reset();
            expect(s).toMatchObject({
                teamScore: 0,
                score: 0,
                events: [],
                shots: []
            });
        }
    });
    it('retires a late missile on the impact tick before ending the mission', () => {
        const { s, fireFriendly, run, world } = trial('single');
        world.spawn.y = 5;
        run(90 * 60 - 1);
        expect(fireFriendly(jet, s.drones[0].id)).toBe(true);
        run(1);
        expect(s).toMatchObject({
            shots: [],
            drones: [],
            status: 'lost',
            score: 0,
            teamScore: 0,
            impacts: 1
        });
        expect(s.events.at(-2)).toMatchObject({ kind: 'miss', shooter: 'P1' });
        expect(s.events.at(-1).kind).toBe('impact');
    });
    it('leaves the wave stream independent of squadron shot draws', () => {
        const g = trial('endless'),
            other = trial('endless');
        g.run(1);
        other.run(1);
        const d = g.s.drones[0];
        expect(g.fireFriendly({ ...jet, x: d.x - 2000, z: d.z }, d.id)).toBe(
            true
        );
        g.run(WAVE_INTERVAL * 60 - 1);
        other.run(WAVE_INTERVAL * 60 - 1);
        const routes = ({ s }) =>
            s.drones
                .filter((d) => d.wave === 2)
                .map(({ x, y, z, zone, yaw }) => ({ x, y, z, zone, yaw }));
        expect(routes(g)).toEqual(routes(other));
    });
});

describe('MICA visual aftermath', () => {
    it.each(['water', 'land'])(
        'bursts beside the drone and finishes on %s without scoring twice',
        (surface) => {
            const { s, run, acquire, step, aim, world, reset } =
                trial('homing');
            world.obstacle = () => surface;
            run(1);
            acquire();
            step(dt, [aim()], true);
            const [shot] = s.shots;
            for (let i = 0; i < 240 && !s.wrecks.length; i++) run(1);
            const [wreck] = s.wrecks;
            expect(wreck.shotId).toBe(shot.id);
            const flash = s.events.find((e) => e.kind === 'kill');
            expect(
                Math.hypot(flash.x - wreck.x, flash.z - wreck.z)
            ).toBeCloseTo(4);
            expect(flash.y).toBeGreaterThan(wreck.y);
            expect(s.drones).toHaveLength(0);
            const time = s.time;
            run(60);
            expect(wreck.y).toBeLessThan(wreck.origin.y);
            expect(wreck.roll).toBeGreaterThan(Math.PI);
            expect(wreck.landed).toBe(-1);
            run(180);
            expect(wreck.landed).toBeGreaterThan(0);
            expect(wreck.y).toBe(5);
            expect(wreck.water).toBe(surface === 'water');
            expect(s).toMatchObject({
                time,
                status: 'won',
                score: 1,
                teamScore: 1,
                impacts: 0,
                pins: []
            });
            run(160);
            expect(s.wrecks).toHaveLength(0);
            reset();
            expect(s.score).toBe(0);
        }
    );
});
