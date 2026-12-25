import { expect, it } from 'vitest';
import {
    createPlaneState,
    createPlanePhysics,
    updatePlanePhysics
} from './physics.js';
import { createInputController } from './input.js';
import {
    getVerticalSpeed,
    getSpeedKmh,
    scenerySpeed,
    usesMetricSpeed,
    getEffectiveStallSpeed,
    STALL_SPEED
} from './flightMetrics.js';
import { formatHeading, formatSpeedKmh } from '../ui/hud.js';
import { impactMotion } from './impact.js';
import { getActiveFlightWarning } from '../ui/warnings.js';

it.each([
    ['cessna', 50, 180],
    ['mirage', 120, 432],
    ['phantom', 120, 432],
    ['rafale', 120, 432],
    ['golden-crown', 120, 432],
    ['alpha-jet', 120, 432],
    ['atlas', 120, 432]
])(
    'keeps %s streaming, instruments and impact units consistent',
    (aircraft, ms, kmh) => {
        const state = createPlaneState(aircraft);
        state.speed = 2;
        expect(scenerySpeed(state)).toBe(ms);
        expect(impactMotion(state).speed).toBe(ms);
        expect(getSpeedKmh(state.speed, aircraft)).toBe(kmh);
        expect(formatSpeedKmh(state.speed, aircraft)).toBe(String(kmh));
        expect(usesMetricSpeed(aircraft)).toBe(ms === 120);
    }
);

it.each(['golden-crown', 'alpha-jet', 'atlas'])(
    'keeps %s on its dedicated pilot instead of a primary solver',
    (aircraft) => {
        const planeState = createPlaneState(aircraft);
        expect(() =>
            updatePlanePhysics({
                planeState,
                planePhysics: createPlanePhysics(),
                keyboard: createInputController().state,
                delta: 1 / 60
            })
        ).toThrow(/primary flight solver/);
    }
);

it('reports the actual altitude change, including the nose-directed flight path', () => {
    const state = createPlaneState();
    Object.assign(state, {
        isAirborne: true,
        speed: 1.5,
        thrust: 0.7,
        pitchAngle: 0.2,
        verticalSpeed: -0.02
    });
    state.position.y = 100;
    updatePlanePhysics({
        planeState: state,
        planePhysics: createPlanePhysics(),
        keyboard: createInputController().state,
        delta: 1 / 60
    });
    expect(getVerticalSpeed(state)).toBeCloseTo(state.position.y - 100, 10);
    state.isAirborne = false;
    expect(getVerticalSpeed(state)).toBe(0);
});
it('uses flap-adjusted stall speed consistently in warnings', () => {
    const state = createPlaneState();
    Object.assign(state, { isAirborne: true, speed: 1.14, flapDeployment: 1 });
    state.position.y = 100;
    expect(getEffectiveStallSpeed(state)).toBeCloseTo(1);
    expect(
        getActiveFlightWarning({ planeState: state, stallSpeed: STALL_SPEED })
    ).toBeNull();
});
it('warns about terrain when pitch causes descent despite a positive lift component', () => {
    const state = createPlaneState();
    Object.assign(state, {
        isAirborne: true,
        speed: 1.5,
        pitchAngle: -0.5,
        verticalSpeed: 0.03
    });
    state.position.y = 10;
    expect(
        getActiveFlightWarning({ planeState: state, stallSpeed: STALL_SPEED })
            ?.label
    ).toBe('Terrain');
});
it('normalizes headings through multiple turns and north rounding', () => {
    expect(formatHeading(-Math.PI / 2)).toBe('180');
    expect(formatHeading(Math.PI / 2)).toBe('000');
    expect(formatHeading(Math.PI / 2 + 8 * Math.PI)).toBe('000');
    expect(formatHeading(Math.PI / 2 + 0.001)).toBe('000');
});
