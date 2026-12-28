import { expect, it } from 'vitest';
import { createPatrol, contains, supportFlight, sees } from './patrol.js';
import { createTactical } from './tactical.js';

const world = { minX: -206848, minZ: -190464, width: 421888, depth: 380928 };
const plane = { position: { x: 0, y: 500, z: 0 }, yawAngle: Math.PI / 2 };
function setup() {
    const d = { id: 1, x: -10000, z: -10000, y: 1200, yaw: Math.PI / 2 };
    const state = { drones: [d], time: 0, shots: [] };
    const a = { id: 1, visual: false, radar: false };
    const link = createTactical(world, plane, state, [a], 2026);
    const { picture } = link;
    const sites = picture.sensors.filter((s) => s.kind === 'ground');
    for (const s of picture.sensors) s.x = 700000;
    return { link, picture, d, a, sites, state };
}

it('fuses by ID, keeps source and range controls independent, freezes the last known position on signal loss', () => {
    const { link, picture, d, a, sites, state } = setup();
    link.sample();
    expect(picture.tracks).toEqual([]);
    sites[0].x = sites[1].x = d.x;
    sites[0].z = sites[1].z = d.z;
    a.radar = true;
    picture.range = 20000;
    link.sample();
    expect(picture.tracks).toHaveLength(1);
    const r = picture.tracks[0];
    expect(r.sources).toEqual(['P6', 'G1', 'G2']);
    expect(r.heading).toBeCloseTo(0);
    picture.selected = 1;
    a.radar = false;
    state.shots = [{ targetId: 1 }];
    link.sample();
    expect(r).toMatchObject({
        sources: ['G1', 'G2'],
        local: false,
        engaged: true
    });
    d.x = 200000;
    d.yaw = 0;
    state.time = 4;
    link.sample();
    expect(r).toMatchObject({
        x: -10000,
        heading: 0,
        age: 4,
        sources: [],
        engaged: false
    });
    state.time = 9;
    a.visual = true;
    link.sample();
    expect(r).toMatchObject({
        age: 0,
        visual: true,
        local: false,
        x: 200000,
        heading: 90
    });
    expect(picture.selected).toBe(1);
    a.visual = false;
    state.time = 19;
    link.sample();
    expect(picture.tracks).toEqual([]);
    expect(picture.selected).toBeNull();
});
it('transfers a reported crossing only after confirmation, drops resolved tracks and resets selection and pooled participants', () => {
    const { link, picture, state, d, a } = setup();
    a.radar = true;
    d.x = world.minX + 80000;
    d.z = world.minZ + 90000;
    link.sample();
    picture.selected = 1;
    const r = picture.tracks[0],
        pilot = r.owner;
    expect(r.zone).toBe('A');
    d.x += 40000;
    state.time = 1;
    link.sample();
    expect(r.zone).toBe('A');
    a.radar = false;
    state.time = 2;
    link.sample();
    a.radar = true;
    state.time = 4;
    link.sample();
    expect(r.zone).toBe('A');
    state.time = 4.5;
    link.sample();
    expect(r.zone).toBe('B');
    expect(r.owner).not.toBe(pilot);
    state.drones = [];
    link.sample();
    expect(picture.tracks).toHaveLength(0);
    expect(picture.selected).toBeNull();
    const friends = link.friends,
        prior = friends[0];
    link.reset();
    expect(link.friends).toBe(friends);
    expect(friends[0]).not.toBe(prior);
    expect(picture.sensors).toContain(friends[0]);
});
it('keeps all six different sectors assigned and test flights within their zones', () => {
    const assignments = new Set();
    for (let seed = 0; seed < 100; seed++) {
        const p = createPatrol(world, plane, seed * 719, false);
        assignments.add(p.sensors[0].zone);
        expect(new Set(p.sectors.map((s) => s.pilot)).size).toBe(6);
        expect(p.sensors).toHaveLength(10);
        expect(p.sensors[0].id).toBe('P6');
        for (let t = 0; t < 400; t += 10) {
            p.move(t);
            for (const f of p.friends) {
                const s = p.sectors.find((s) => s.pilot === f.id);
                if (!contains(s.points, f.x, f.z))
                    throw Error('Outside zone ' + s.zone);
            }
        }
    }
    expect([...assignments].sort().join('')).toBe('ABCEF');
});
it('holds through short gaps and completes a smooth move despite a reversal', () => {
    const a = { id: 'A1', kind: 'awacs', range: 180000 },
        g = { kind: 'ground', range: 85000, x: 0, z: 0 };
    const samples = [0, 500000].flatMap((x) =>
        [10000, 20000, 30000, 40000].map((z) => [x, z])
    );
    const s = supportFlight(
        a,
        [a, g],
        [
            [0, 0],
            [500000, 0]
        ],
        samples
    );
    s.update(0);
    s.update(10);
    expect(s.status().current).toBe(0);
    g.x = 500000;
    s.update(20);
    g.x = 0;
    s.update(30);
    s.update(40);
    s.update(50);
    expect(s.status().current).toBe(1);
    g.x = 500000;
    const end = 50 + s.status().duration;
    for (let t = 51; t < end + 60; t++) {
        const prev = { ...a };
        s.update(t);
        if (Math.hypot(a.x - prev.x, a.z - prev.z) > 286)
            throw Error('discontinuous movement');
    }
    expect(s.status().current).toBe(1);
    expect(sees(a, { x: a.x + 180000, z: a.z })).toBe(true);
    expect(sees(a, { x: a.x + 180001, z: a.z })).toBe(false);
});

it('reshuffles P6 across sectors on repeated retries of the same sortie', () => {
    const { link, picture } = setup();
    const sectors = new Set();
    for (let i = 0; i < 36; i++) {
        sectors.add(picture.sensors[0].zone);
        link.reset();
    }
    expect([...sectors].sort().join('')).toBe('ABCEF');
});
