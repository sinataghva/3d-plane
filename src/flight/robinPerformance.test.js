import { expect, it } from 'vitest';
import { createInputController } from './input.js';
import {
    createPlanePhysics,
    createPlaneState,
    updatePlanePhysics
} from './physics.js';
import {
    getEffectiveStallSpeed,
    INTERNAL_SPEED_TO_KMH
} from './flightMetrics.js';

/** Fly at fixed pitch and bank until airspeed and vertical speed settle.
 * @param {number} throttle
 * @param {number} pitchDegrees
 * @param {number} [bankDegrees]
 */
function flyTrimmed(throttle, pitchDegrees, bankDegrees = 0) {
    const planeState = createPlaneState();
    const planePhysics = createPlanePhysics();
    const keyboard = createInputController().state;
    Object.assign(planeState, {
        thrust: throttle,
        speed: 2,
        isAirborne: true,
        pitchAngle: (pitchDegrees * Math.PI) / 180
    });
    planeState.position.y = 1000;
    const bank = (bankDegrees * Math.PI) / 180;
    let start = { ...planeState.position };
    let heading = planeState.yawAngle;
    for (let frame = 0; frame < 1800; frame++) {
        if (frame === 1740) {
            start = { ...planeState.position };
            heading = planeState.yawAngle;
        }
        // Supply exactly the desired bank after the normal wings-level assist.
        planeState.rollAngle =
            bank + Math.sign(bank) * planePhysics.rollRecoverySpeed;
        updatePlanePhysics({
            planeState,
            planePhysics,
            keyboard,
            delta: 1 / 60
        });
    }
    const { x, y, z } = planeState.position;
    return {
        speed: planeState.speed * INTERNAL_SPEED_TO_KMH,
        groundSpeed: Math.hypot(x - start.x, z - start.z) * 3.6,
        climb: y - start.y,
        turn: ((heading - planeState.yawAngle) * 180) / Math.PI
    };
}

it.each([
    [0.75, 1.16, 202],
    [1, 0.15, 219]
])(
    'matches indicated speed to map travel at throttle %f',
    (throttle, pitch, expected) => {
        const flight = flyTrimmed(throttle, pitch);
        expect(Math.abs(flight.speed - expected)).toBeLessThan(2);
        expect(Math.abs(flight.climb)).toBeLessThan(0.1);
        expect(flight.groundSpeed).toBeCloseTo(flight.speed, 1);
    }
);
it('climbs at touring-aircraft rates at 160 km/h', () => {
    const flight = flyTrimmed(1, 9.65);
    expect(flight.speed).toBeCloseTo(160, 0);
    expect(flight.climb).toBeGreaterThan(4);
    expect(flight.climb).toBeLessThan(5);
});
it.each([-30, 30])(
    'holds a level turn at %i degrees of bank and 160 km/h',
    (bank) => {
        const flight = flyTrimmed(0.777, 6.38, bank);
        expect(flight.speed).toBeCloseTo(160, 0);
        expect(Math.abs(flight.climb)).toBeLessThan(0.1);
        expect(flight.turn).toBeCloseTo(Math.sign(bank) * 7.3, 1);
    }
);
it('raises the wing stall threshold in a bank and recovers when unloaded', () => {
    const planeState = createPlaneState();
    planeState.isAirborne = true;
    planeState.position.y = 1200;
    const planePhysics = createPlanePhysics();
    const keyboard = createInputController().state;
    for (const [bank, stalls] of [
        [60, true],
        [0, false]
    ]) {
        planeState.speed = 125 / INTERNAL_SPEED_TO_KMH;
        planeState.rollAngle = (Number(bank) * Math.PI) / 180;
        updatePlanePhysics({
            planeState,
            planePhysics,
            keyboard,
            delta: 1 / 60
        });
        expect(planeState.isStalling).toBe(stalls);
    }
    for (const [flaps, threshold] of [
        [0, 100],
        [0.5, 95],
        [1, 90]
    ]) {
        planeState.flapDeployment = flaps;
        expect(
            getEffectiveStallSpeed(planeState) * INTERNAL_SPEED_TO_KMH
        ).toBeCloseTo(threshold);
    }
});
