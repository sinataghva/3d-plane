import { MathUtils } from 'three';
import { rafaleWarningSpeed } from './rafale.js';
import { aircraftCapabilities } from '../aircraft/capabilities.js';
import { FIXED_STEP } from './simulationClock.js';
import { groundLevel } from '../scenery/geography.js';
export const GROUND_LEVEL = 0.5;
export const INTERNAL_VERTICAL_SPEED_TO_MS = 1 / FIXED_STEP;
// Robin speed is stored in arcade units. World positions are in metres.
const ROBIN_METERS_PER_SECOND = aircraftCapabilities('cessna').metersPerSecond;
export const INTERNAL_SPEED_TO_KMH = ROBIN_METERS_PER_SECOND * 3.6;
export const ROBIN_METERS_PER_TICK = ROBIN_METERS_PER_SECOND * FIXED_STEP;
/** Includes the Atlas, which uses metres per tick despite its propellers.
 * @param {string|undefined} aircraft */
export const usesMetricSpeed = (aircraft) =>
    aircraftCapabilities(aircraft).metersPerSecond === 1 / FIXED_STEP;
/** Keep the original instrument and automation multiplication order so saved
 * flight traces retain the same floating-point speed readings.
 * @param {number} speed @param {string} [aircraft] */
export function getSpeedKmh(speed, aircraft) {
    const scale =
        aircraftCapabilities(aircraft).metersPerSecond /
        ROBIN_METERS_PER_SECOND;
    return speed * INTERNAL_SPEED_TO_KMH * scale;
}
/** Horizontal lead distances must use metres per second for every airframe.
 * @param {Pick<import('./physics.js').PlaneState,'aircraft'|'speed'>} state */
export function scenerySpeed(state) {
    return state.speed * aircraftCapabilities(state.aircraft).metersPerSecond;
}
export const STALL_SPEED = 100 / INTERNAL_SPEED_TO_KMH;
export const FLAP_STALL_REDUCTION = 10 / INTERNAL_SPEED_TO_KMH;
/** The nose wheel stays loaded at taxi speed. Allow rotation progressively
 * as takeoff approaches and lower the nose again under braking.
 * @param {number} speed @param {number} takeoffSpeed @param {number} maxPitch radians */
export function groundPitchLimit(speed, takeoffSpeed, maxPitch) {
    return maxPitch * MathUtils.smoothstep(speed / takeoffSpeed, 0.7, 1);
}
/** Pitch-directed contribution to the Robin's flight path, in metres per tick.
 * @param {import('./physics.js').PlaneState} state */
export function getRobinPitchPathSpeed(state) {
    return Math.sin(state.pitchAngle) * state.speed * 0.14;
}

/** @param {import('./physics.js').PlaneState} state */
export function getVerticalSpeed(state) {
    if (aircraftCapabilities(state.aircraft).handling !== 'robin')
        return state.isAirborne && !state.isCrashed ? state.verticalSpeed : 0;
    return state.isAirborne && !state.isCrashed
        ? state.verticalSpeed +
              getRobinPitchPathSpeed(state) * Math.cos(state.rollAngle)
        : 0;
}

/** @param {import('./physics.js').PlaneState} state @param {number} [stallSpeed] @param {number} [flapReduction] */
export function getEffectiveStallSpeed(
    state,
    stallSpeed = STALL_SPEED,
    flapReduction = FLAP_STALL_REDUCTION
) {
    const { handling } = aircraftCapabilities(state.aircraft);
    if (handling === 'rafale') return rafaleWarningSpeed(state);
    if (handling !== 'robin') return 0.92;
    const wingsLevel = stallSpeed - state.flapDeployment * flapReduction;
    // Coordinated-turn load raises stall speed. Limit it to 2 g for arcade rolls.
    const verticalLiftFraction = Math.max(
        0.5,
        Math.abs(Math.cos(state.rollAngle))
    );
    return wingsLevel / Math.sqrt(verticalLiftFraction);
}

/** @param {import('./physics.js').PlaneState} state */
export function getAltitude(state) {
    return Math.max(
        0,
        state.position.y - groundLevel(state.position.x, state.position.z)
    );
}
