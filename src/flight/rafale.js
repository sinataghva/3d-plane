import { MathUtils } from 'three';

const { clamp } = MathUtils;
export const RAFALE = {
    // Internal speed is metres per 60 Hz tick. These are gameplay targets.
    stallSpeed: 48 / 60,
    minTakeoffSpeed: 230 / 216,
    approach: '210–220 km/h',
    maxTouchdownSpeed: 290 / 216,
    dryThrust: 12.5,
    boostThrust: 8.7,
    spoolTime: 1,
    spoolDownTime: 0.4
};

// Keep display flying at full authority. Use world elevation so passing
// over a ridge doesn't suddenly change engine power or wing lift.
/** @param {number} height */
function thinAir(height) {
    return MathUtils.smoothstep(height, 3000, 17400);
}

/** @param {number} climb Sine of the flight-path angle
 * @param {number} height World metres */
export function rafaleThrustScale(climb, height) {
    const climbAssist = 1 - 0.7 * MathUtils.smoothstep(climb, 0.2, 1);
    return climbAssist * (1 - thinAir(height));
}

/** Clean 1 G stall speed in internal units. @param {number} height */
export function rafaleStallSpeed(height) {
    return RAFALE.stallSpeed / Math.sqrt(1 - 0.84 * thinAir(height));
}

/** Invert the lift curve to find the speed needed for this maneuver.
 * A banked pull needs enough vertical lift to hold altitude. A passing
 * knife-edge during a roll doesn't imply a request for infinite lift.
 * @param {import('./physics.js').PlaneState} s */
export function rafaleWarningSpeed(s) {
    const bankLoad =
        s.elevatorManeuver && (s.gForce ?? 1) > 1
            ? 1 / Math.max(0.25, Math.abs(Math.cos(s.rollAngle)))
            : 1;
    const load = Math.max(
        bankLoad,
        Math.abs(s.gForce ?? 1),
        Math.abs(s.rafale?.requestedG ?? 1)
    );
    return rafaleStallSpeed(s.position.y) * (Math.sqrt(load + 3) - 1);
}

/** Full brake deceleration in m/s². Wheel braking adds to rolling drag.
 * Airbrake effectiveness grows with speed but levels off at high Mach.
 * @param {number} speed Metres per second @param {boolean} airborne */
export function rafaleBraking(speed, airborne) {
    if (!airborne) return 1.85;
    const pressure = (speed / 105) ** 2;
    return (7.5 * pressure) / (1 + pressure);
}

// All angles are radians. The velocity frame pitches away from the body
// by alpha. With no sideslip this also holds in a knife-edge pass or loop.
const maxAlpha = 0.32;
/** @param {import('./physics.js').PlaneState} s */
function liftCapacity(s) {
    const ratio = s.speed / rafaleStallSpeed(s.position.y);
    return Math.min(24, ratio ** 2 + 2 * Math.max(0, ratio - 1));
}

/** @param {number} [alpha] */
export function createRafaleControls(alpha = 0) {
    return {
        angleOfAttack: clamp(alpha, -maxAlpha, maxAlpha),
        alphaRate: 0,
        pitchRate: 0,
        requestedG: 1,
        trim: 0,
        canard: 0,
        leftElevon: 0,
        rightElevon: 0,
        rollRate: 0
    };
}

/** @param {number} current @param {number} target @param {number} dt */
function actuator(current, target, dt) {
    return (
        current +
        clamp(clamp(target, -0.55, 0.55) - current, -3.6 * dt, 3.6 * dt)
    );
}

/** Arcade pitch and roll control. Commands common to both surfaces
 * change trim/drag. Opposing deflections produce a pitching moment.
 * @param {import('./physics.js').PlaneState} s
 * @param {number} pitch @param {number} roll @param {number} horizontal @param {number} dt */
export function controlRafale(s, pitch, roll, horizontal, dt) {
    const speed = s.speed * 60;
    const capacity = liftCapacity(s);
    const f = (s.rafale ??= createRafaleControls(
        s.isAirborne ? (maxAlpha * horizontal) / Math.max(1, capacity) : 0
    ));
    const alpha = f.angleOfAttack;
    const gear = s.gearExtension ?? 0;
    const brake = s.airbrakeExtension ?? 0;
    const authority = clamp(speed / 65, 0, 1);
    const available = Math.min(9, capacity);
    const demand =
        horizontal +
        pitch * (pitch > 0 ? 8 : 4) * clamp((speed - 37) / 78, 0, 1);
    f.requestedG = clamp(demand, -Math.min(3, capacity), available);

    // Low speed or a high load calls for greater incidence. Limit the
    // request before integrating so prolonged pulls cannot wind up trim.
    const target = (maxAlpha * f.requestedG) / Math.max(0.01, capacity);
    const incidenceError = target - alpha;
    const correction = s.isAirborne
        ? clamp(2.1 * incidenceError - 0.065 * f.alphaRate, -0.185, 0.185)
        : pitch * 0.27;
    const trimTarget = s.isAirborne ? 0.39 * alpha + 0.06 * gear : 0;
    f.trim += (trimTarget - f.trim) * (1 - Math.exp(-5 * dt));
    const common = f.trim - brake * 0.34;
    const differential = 0.24 * roll;
    f.canard = actuator(f.canard, common - 0.03 * alpha + correction, dt);
    const elevon = common + 0.03 * alpha - correction;
    f.leftElevon = actuator(f.leftElevon, elevon + differential, dt);
    f.rightElevon = actuator(f.rightElevon, elevon - differential, dt);
    f.rollRate = (authority * 3 * (f.leftElevon - f.rightElevon)) / 0.48;
    if (!s.isAirborne) {
        f.requestedG = 1;
        return f;
    }

    // Positive static pitch feedback is unstable on its own. Only the
    // realized, rate-limited surface positions can oppose that moment.
    const moment = f.canard - (f.leftElevon + f.rightElevon) / 2;
    const acceleration =
        (4.08 * alpha + 68 * moment - 19 * f.alphaRate) *
        Math.max(0.3, authority);
    f.alphaRate += acceleration * dt;
    f.angleOfAttack = clamp(alpha + f.alphaRate * dt, -maxAlpha, maxAlpha);
    if (Math.abs(f.angleOfAttack) === maxAlpha) f.alphaRate = 0;
    s.gForce = clamp((capacity * f.angleOfAttack) / maxAlpha, -3, 9);
    return f;
}
