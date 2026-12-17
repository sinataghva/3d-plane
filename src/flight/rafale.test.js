import { expect, test } from 'vitest';
import { getActiveFlightWarning } from '../ui/warnings.js';
import { createPlaneState, resetPlaneState } from './physics.js';
import { createInputController } from './input.js';
import { updateJetPhysics } from './jetPhysics.js';
import { getEffectiveStallSpeed } from './flightMetrics.js';
import { flightSnapshot, restoreFlightSnapshot } from './recovery.js';
import { createUnattendedFlight } from './unattendedFlight.js';
import { createParisJet } from '../aircraft/parisJets.js';
import { updateMirage } from '../aircraft/mirage.js';

function flight(kmh = 540, thrust = 0.1, aircraft = 'rafale', hz = 60) {
    const s = createPlaneState(aircraft),
        input = createInputController(aircraft).state;
    Object.assign(s, {
        speed: kmh / 216,
        isAirborne: !!kmh,
        gearDown: !kmh,
        gearExtension: kmh ? 0 : 1,
        thrust,
        enginePower: thrust,
        yawAngle: 0
    });
    if (kmh) s.position.y = 2000;
    function advance(seconds = 1 / hz) {
        for (let i = 0; i < Math.round(seconds * hz); i++)
            updateJetPhysics(s, input, 1 / hz);
    }
    return { s, input, advance };
}

test('Rafale rotates only on request, and the gear can be retracted in the climb', () => {
    const { s, input, advance } = flight(0, 1);
    input.boost = true;
    advance(3.1);
    expect(s.isAirborne).toBe(false);
    input.stickPitch = 1;
    for (let i = 0; i < 60 && !s.isAirborne; i++) advance();
    expect(s.isAirborne).toBe(true);
    expect(s.speed * 216).toBeGreaterThanOrEqual(230);
    expect(s.speed * 216).toBeLessThan(235);
    s.gearDown = false;
    advance(0.4);
    input.stickPitch = 0;
    advance(2);
    expect(s.gearExtension).toBe(0);
    expect(s.position.y).toBeGreaterThan(15);
    expect(s.isCrashed).toBe(false);
    resetPlaneState(s);
    expect(s.rafale).toBeUndefined();
});

test('with stick centered the canard counters an upset and the pitch rate settles', () => {
    const { s, input, advance } = flight();
    advance(2);
    const f = s.rafale;
    if (!f) throw Error('Missing flight computer');
    const initial = f.canard;
    f.alphaRate = 0.45;
    advance();
    expect(f.canard).toBeLessThan(initial);
    const { airplane } = createParisJet('rafale');
    updateMirage(airplane, s, input, 0, 0);
    const parts = airplane.userData.jetParts;
    for (const c of parts.canards) expect(c.rotation.z).toBe(f.canard);
    expect(parts.elevons[0].rotation.z).toBe(f.leftElevon);
    expect(parts.elevons[1].rotation.z).toBe(f.rightElevon);
    advance(0.7);
    expect(Math.abs(f.pitchRate)).toBeLessThan(0.005);
    expect(s.gForce).toBeCloseTo(1, 2);
    input.brake = true;
    advance(0.4);
    expect(f.canard).toBeLessThan(-0.25);
    expect(Math.abs(f.pitchRate)).toBeLessThan(0.04);
});

test('a slow gear-down descent and go-around use velocity independently of nose angle', () => {
    const { s, input, advance } = flight(215, 0.09);
    s.gearDown = true;
    s.gearExtension = 1;
    s.position.y = 6;
    s.pitchAngle = -0.045;
    advance(1);
    expect(s.pitchAngle).toBeGreaterThan(0.07);
    expect(s.verticalSpeed).toBeLessThan(0);
    expect(s.speed).toBeGreaterThan(getEffectiveStallSpeed(s) * 1.18);
    const landing = structuredClone(s);
    for (let i = 0; i < 120; i++) updateJetPhysics(landing, input, 1 / 60);
    expect(landing.isAirborne).toBe(false);
    expect(landing.isCrashed).toBe(false);
    input.boost = true;
    s.thrust = 1;
    input.stickPitch = 0.5;
    advance(1.5);
    expect(s.isAirborne).toBe(true);
    expect(s.verticalSpeed).toBeGreaterThan(0);
});

test('below stall speed the wing loses lift and can recover with power', () => {
    const { s, input, advance } = flight(152);
    advance(0.6);
    expect(s.isStalling).toBe(true);
    expect(s.verticalSpeed).toBeLessThan(0);
    s.thrust = 1;
    input.boost = true;
    advance(1.5);
    expect(s.isStalling).toBe(false);
    input.stickPitch = 0.25;
    advance(1);
    expect(s.verticalSpeed).toBeGreaterThan(0);
});

test('Rafale accelerates faster than the Mirage but levels off near Mach 1.8', () => {
    function run(aircraft = 'rafale') {
        const { s, input, advance } = flight(300, 1, aircraft);
        input.boost = true;
        let ticks = 0;
        while (s.speed * 216 < 700 && ticks < 600) {
            advance();
            ticks++;
        }
        return { ticks, s, advance };
    }
    const original = run('mirage'),
        rafale = run();
    expect(original.s.rafale).toBeUndefined();
    const gain = original.ticks / rafale.ticks;
    expect(gain).toBeGreaterThan(1.25);
    expect(gain).toBeLessThan(1.3);
    rafale.advance(180);
    expect((rafale.s.speed * 60) / 343).toBeCloseTo(1.8, 1);
});

test.each([false, true])(
    'a vertical climb trades speed for height with boost set to %s',
    (boost) => {
        const { s, input, advance } = flight(700, 1);
        input.boost = boost;
        s.pitchAngle = Math.PI / 2;
        for (let second = 0; second < 10; second++) {
            const {
                speed,
                position: { y }
            } = s;
            advance(1);
            expect(s.position.y).toBeGreaterThan(y);
            expect(s.speed).toBeLessThan(speed);
        }
        expect(s.speed * 216).toBeGreaterThan(boost ? 500 : 400);
        expect(s.speed * 216).toBeLessThan(boost ? 550 : 470);
    }
);

test('climb performance fades progressively and a dive still gains speed', () => {
    function speedAfter(degrees = 0) {
        const { s, input, advance } = flight(700, 1);
        input.boost = true;
        s.pitchAngle = (degrees * Math.PI) / 180;
        advance(3);
        return s.speed * 216;
    }
    const speeds = [-45, 0, 30, 60, 75, 90].map(speedAfter);
    for (let i = 1; i < speeds.length; i++)
        expect(speeds[i]).toBeLessThan(speeds[i - 1]);
    expect(speeds[2]).toBeGreaterThan(700);
    expect(speeds[3]).toBeLessThan(700);
});

test('a stalled vertical climb tips over and recovers without hanging at zero speed', () => {
    const { s, input, advance } = flight(320, 1);
    input.boost = true;
    s.pitchAngle = Math.PI / 2;
    s.yawAngle = 1.25;
    advance(10);
    expect(s.isStalling).toBe(true);
    const lowSpeed = s.speed;
    advance(10);
    expect(s.pitchAngle).toBeLessThan(Math.PI / 3);
    expect(s.yawAngle).toBeCloseTo(1.25, 3);
    expect(s.speed).toBeGreaterThan(lowSpeed);
    expect(s.isStalling).toBe(false);
    expect(s.isCrashed).toBe(false);
});

test('a sustained 5 G turn costs less speed than in the Mirage', () => {
    function loss(aircraft = 'rafale') {
        const { s, input, advance } = flight(750, 0.1, aircraft);
        const bank = Math.acos(0.2);
        s.rollAngle = bank;
        input.stickPitch = 0.5;
        for (let i = 0; i < 900 && Math.abs(s.yawAngle) < Math.PI; i++) {
            input.stickRoll = (bank - s.rollAngle) * 3;
            advance();
        }
        expect(Math.abs(s.yawAngle)).toBeGreaterThanOrEqual(Math.PI);
        expect(Math.abs(s.position.y - 2000)).toBeLessThan(12);
        return 750 - s.speed * 216;
    }
    const ratio = loss() / loss('mirage');
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(0.85);
});

test('a pull and release agree across frame rates without a rebound', () => {
    function run(hz = 60) {
        const { s, input, advance } = flight(540, 0.26, 'rafale', hz);
        advance(1);
        input.stickPitch = 0.92;
        advance(1.3);
        expect(s.gForce).toBeGreaterThan(7.5);
        input.stickPitch = 0;
        advance(0.1);
        expect(s.rafale?.canard).toBeLessThan(0);
        advance(2);
        expect(Math.abs(s.rafale?.alphaRate ?? 1)).toBeLessThan(0.01);
        expect(s.gForce).toBeCloseTo(
            Math.cos(s.pitchAngle - (s.rafale?.angleOfAttack ?? 0)),
            1
        );
        return s;
    }
    expect(run(30)).toEqual(run(60));
    expect(run(120)).toEqual(run(60));
});

test('switching and recovering preserve the flight vector and independent trim state', () => {
    const { s, input, advance } = flight(300);
    input.stickPitch = 0.4;
    input.stickRoll = 0.5;
    advance(0.6);
    const world = {
        minX: -5000,
        maxX: 5000,
        minZ: -5000,
        maxZ: 5000,
        height: () => 0,
        obstacle: () => null
    };
    const saved = flightSnapshot(s, 'paris');
    const resumed = createPlaneState('rafale');
    expect(restoreFlightSnapshot(saved, resumed, world, 'paris')).toBe(true);
    expect(resumed.rafale).toEqual(s.rafale);
    expect(resumed.rafale).not.toBe(s.rafale);
    const p = { ...s.position };
    createUnattendedFlight(s, world).update(1);
    expect(
        Math.hypot(s.position.x - p.x, s.position.y - p.y, s.position.z - p.z)
    ).toBeCloseTo(s.speed * 60, 5);
    advance();
    expect(saved.state.rafale).toEqual(resumed.rafale);
});

test('actual canard deflection changes lift before the actuator can re-center', () => {
    const { s, input, advance } = flight();
    advance(1);
    const disturbed = structuredClone(s);
    if (!disturbed.rafale) throw Error('Missing flight computer');
    disturbed.rafale.canard += 0.12;
    updateJetPhysics(disturbed, input, 1 / 60);
    advance();
    expect(disturbed.verticalSpeed).toBeGreaterThan(s.verticalSpeed);
    expect(disturbed.pitchAngle).toBeGreaterThan(s.pitchAngle);
});

test.each([
    [215, -0.05, false, 'gear'],
    [215, -0.12, true, 'jet-touchdown'],
    [310, -0.03, true, 'jet-touchdown']
])(
    'touchdown at %i km/h, path %f and gear down %s checks landing limits',
    (speed, path, gearDown, reason) => {
        const { s, advance } = flight(speed);
        s.position.y = 0.6;
        s.pitchAngle = path;
        s.gearDown = gearDown;
        s.gearExtension = Number(gearDown);
        advance(0.2);
        expect(s.isCrashed).toBe(true);
        expect(s.crashReason).toBe(reason);
    }
);

test('thinner air reduces lift and ends a sustained 45-degree boosted climb', () => {
    const { s, input, advance } = flight(700, 1);
    s.position.y = 500;
    s.pitchAngle = Math.PI / 4;
    input.boost = true;
    const lowStall = getEffectiveStallSpeed(s);
    let peak = 0;
    for (let i = 0; i < 120; i++) {
        advance(1);
        peak = Math.max(peak, s.position.y);
    }
    expect(peak).toBeGreaterThan(12000);
    expect(peak).toBeLessThan(17500);
    expect(s.verticalSpeed).toBeLessThan(0);
    expect(getEffectiveStallSpeed(s)).toBeGreaterThan(lowStall * 1.4);
});

test('a level 9 G pull bleeds speed even with afterburner', () => {
    const { s, input, advance } = flight(750, 1);
    const bank = Math.acos(1 / 9);
    s.position.y = 5000;
    s.rollAngle = bank;
    input.boost = true;
    input.stickPitch = 1;
    for (let i = 0; i < 600; i++) {
        input.stickRoll = (bank - s.rollAngle) * 3 || 1e-8;
        advance();
    }
    expect(Math.abs(s.position.y - 5000)).toBeLessThan(15);
    expect(s.gForce).toBeGreaterThan(8.8);
    expect(s.speed * 216).toBeLessThan(650);
    expect(s.speed * 216).toBeGreaterThan(500);
});

test('airbrakes slow the Rafale progressively even at Mach 1.8', () => {
    const { s, input, advance } = flight(2220, 0);
    const clean = flight(2220, 0);
    input.brake = true;
    let peak = 0;
    for (let i = 0; i < 180; i++) {
        const speed = s.speed;
        advance();
        peak = Math.max(peak, ((speed - s.speed) * 60 * 60) / 9.81);
    }
    clean.advance(3);
    expect(peak).toBeLessThan(3);
    expect((clean.s.speed - s.speed) * 216).toBeGreaterThan(50);
    const cut = flight(540, 1);
    cut.s.thrust = 0;
    cut.input.brake = true;
    cut.advance(1);
    expect(cut.s.speed * 216).toBeLessThan(540);
});

test('wheel brakes shorten the landing roll while still using several hundred metres', () => {
    function rollout(brake = false) {
        const { s, input, advance } = flight(215, 0);
        s.position.y = 3;
        s.pitchAngle = -Math.PI / 60;
        s.gearDown = true;
        s.gearExtension = 1;
        for (let i = 0; s.isAirborne && i < 240; i++) advance();
        expect(s.isAirborne).toBe(false);
        expect(s.isCrashed).toBe(false);
        const touchdown = s.position.x;
        input.brake = brake;
        advance(35);
        expect(s.speed).toBe(0);
        return s.position.x - touchdown;
    }
    const braked = rollout(true);
    expect(braked).toBeGreaterThan(350);
    expect(braked).toBeLessThan(500);
    expect(rollout()).toBeGreaterThan(1.7 * braked);
});

test('low speed caution accounts for load and bank without penalizing an unloaded roll', () => {
    const { s, input, advance } = flight(210, 0.09);
    const warning = () =>
        getActiveFlightWarning({ planeState: s, stallSpeed: 0.8 });
    const straight = getEffectiveStallSpeed(s);
    s.rollAngle = (75 * Math.PI) / 180;
    expect(warning()).toBeNull();
    input.stickPitch = 1;
    advance(0.5);
    expect(warning()?.label).toBe('Low speed');
    expect(s.isStalling).toBe(false);
    const banked = getEffectiveStallSpeed(s);
    s.rollAngle = 0;
    expect(getEffectiveStallSpeed(s)).toBeGreaterThan(straight);
    expect(getEffectiveStallSpeed(s)).toBeLessThan(banked);
});

test('extended gear limits boosted speed and retracting it restores acceleration', () => {
    const { s, input, advance } = flight(540, 1);
    input.boost = true;
    s.gearDown = true;
    s.gearExtension = 1;
    advance(60);
    expect(s.speed * 216).toBeGreaterThan(500);
    expect(s.speed * 216).toBeLessThan(600);
    s.gearDown = false;
    advance(5);
    expect(s.speed * 216).toBeGreaterThan(800);
});
