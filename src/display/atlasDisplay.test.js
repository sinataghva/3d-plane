import { expect, test } from 'vitest';
import { Vector3, Euler } from 'three';
import { createInputController } from '../flight/input.js';
import { updateJetAttitude } from '../flight/jetAttitude.js';
import { createAtlasPilot, sampleAtlas, atlasPeriod } from './atlasPilot.js';

test('Atlas follows a continuous transport flypast through the circuit seam', () => {
    const pos = new Vector3(),
        before = new Vector3(),
        attitude = new Euler();
    sampleAtlas(-0.2, before, attitude);
    let lastBank = attitude.z;
    for (let time = 0; time < atlasPeriod + 1; time += 0.2) {
        sampleAtlas(time, pos, attitude);
        expect(pos.distanceTo(before) / 0.2).toBeCloseTo(103, -1);
        expect(pos.y).toBeGreaterThan(108);
        expect(Math.abs(attitude.z)).toBeLessThan(0.65);
        expect(Math.abs(attitude.z - lastBank) / 0.2).toBeLessThan(0.34);
        before.copy(pos);
        lastBank = attitude.z;
    }
    sampleAtlas(atlasPeriod, pos, attitude);
    sampleAtlas(0, before, attitude);
    expect(pos.distanceTo(before)).toBeLessThan(0.001);
});

/** @type {Parameters<typeof createAtlasPilot>[0]} */
const world = { height: () => 55, obstacle: () => '' };
const dt = 1 / 60;

test('a level Atlas takes a deliberate bank input and builds power progressively', () => {
    const pilot = createAtlasPilot(world);
    const { state } = createInputController('rafale');
    pilot.takeControl();
    const flight = pilot.flight;
    flight.pitchAngle = flight.rollAngle = 0;
    const jet = { ...flight, aircraft: 'rafale' };
    state.arrowRight = true;
    let jetTicks = 0,
        atlasTicks = 0;
    while (jet.rollAngle < Math.PI / 6 && jetTicks < 60) {
        updateJetAttitude(jet, { roll: 1, pitch: 0, rudder: 0 }, dt);
        jetTicks++;
    }
    while (flight.rollAngle < Math.PI / 6 && atlasTicks < 180) {
        pilot.update(dt, state);
        atlasTicks++;
    }
    expect(atlasTicks * dt).toBeGreaterThan(1.4);
    expect(atlasTicks * dt).toBeLessThan(2);
    expect(atlasTicks).toBeGreaterThan(7 * jetTicks);
    state.arrowRight = false;
    state.w = true;
    for (let i = 0; i < 480; i++) pilot.update(dt, state);
    expect(Math.abs(flight.rollAngle)).toBeLessThan(0.02);
    expect(flight.thrust).toBe(1);
    expect(flight.enginePower).toBeLessThan(1);
    expect(flight.speed * 60).toBeGreaterThan(103);
    expect(flight.afterburner).toBe(false);
});

test.each([-1, 1])(
    'Atlas can roll through inverted and recover in direction %i',
    (side) => {
        const pilot = createAtlasPilot(world);
        const { state } = createInputController('rafale');
        pilot.takeControl();
        const f = pilot.flight;
        f.position.y = 4000;
        f.pitchAngle = f.rollAngle = 0;
        state.stickRoll = side;
        let rotation = 0;
        let prior = 0;
        let atKnifeEdge = 0;
        let atInverted = 0;
        for (let i = 0; i < 1800 && rotation < 2 * Math.PI; i++) {
            pilot.update(dt, state);
            const change = f.rollAngle - prior;
            rotation += side * Math.atan2(Math.sin(change), Math.cos(change));
            prior = f.rollAngle;
            if (!atKnifeEdge && rotation >= Math.PI / 2)
                atKnifeEdge = f.position.y;
            if (!atInverted && rotation >= Math.PI) atInverted = f.position.y;
            expect(Math.abs(f.gForce ?? NaN)).toBeLessThan(3);
        }
        expect(rotation).toBeGreaterThanOrEqual(2 * Math.PI);
        expect(atInverted).toBeLessThan(atKnifeEdge - 20);
        state.stickRoll = 0;
        for (let i = 0; i < 600; i++) pilot.update(dt, state);
        expect(Math.abs(f.rollAngle)).toBeLessThan(0.05);
        expect(f.isCrashed).toBe(false);
    }
);

test('release from a detour and retake during the return preserve position and attitude', () => {
    const pilot = createAtlasPilot(world);
    const { state } = createInputController('rafale');
    const f = pilot.flight;
    pilot.update(135);
    pilot.takeControl();
    f.pitchAngle = 0;
    state.arrowRight = true;
    for (let i = 0; i < 120; i++) pilot.update(dt, state);
    state.arrowRight = false;
    for (let i = 0; i < 3600; i++) pilot.update(dt, state);
    const before = structuredClone(f);
    pilot.release();
    expect(f).toEqual(before);
    for (let i = 0; i < 300; i++) pilot.update(dt);
    expect(pilot.mode).toBe('return');
    const returning = structuredClone(f);
    pilot.takeControl();
    expect(f.position).toEqual(returning.position);
    expect(f.rollAngle).toBe(returning.rollAngle);
    expect(f.speed).toBe(returning.speed);
    pilot.release();
    const previous = new Vector3();
    let largestStep = 0;
    for (let i = 0; i < 18000 && pilot.mode === 'return'; i++) {
        previous.copy(f.position);
        pilot.update(dt);
        largestStep = Math.max(largestStep, previous.distanceTo(f.position));
    }
    expect(pilot.mode).toBe('script');
    expect(largestStep).toBeLessThan(2);
    expect(f.speed * 60).toBeCloseTo(103);
});

test.each(['terrain', 'building'])(
    'Atlas respawns airborne after %s impact',
    (kind) => {
        const pilot = createAtlasPilot({
            ...world,
            obstacle: (x, z, y) =>
                kind === 'building' && y < 200 ? 'building' : ''
        });
        const { state } = createInputController('rafale');
        pilot.takeControl();
        const flight = pilot.flight;
        flight.position.y = kind === 'terrain' ? 57 : 150;
        pilot.update(dt, state);
        expect(flight.isCrashed).toBe(true);
        for (let i = 0; i < 122; i++) pilot.update(dt, state);
        expect(pilot.mode).toBe('player');
        expect(flight.isCrashed).toBe(false);
        expect(flight.position.y).toBeGreaterThan(600);
        expect(flight.speed * 60).toBeCloseTo(103);
        expect(flight.gearDown).toBe(false);
        expect(flight.rollAngle).toBe(0);
    }
);
