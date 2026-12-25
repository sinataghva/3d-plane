import { aircraftCapabilities } from '../aircraft/capabilities.js';
import {
    RAFALE,
    rafaleBraking,
    rafaleStallSpeed,
    rafaleThrustScale
} from './rafale.js';
import { jetDrag } from './jetAerodynamics.js';
import { updateJetAttitude } from './jetAttitude.js';
import { groundPitchLimit } from './flightMetrics.js';
import { groundLevel, getGeography } from '../scenery/geography.js';
const clamp = (
    /** @type {number} */ n,
    /** @type {number} */ a,
    /** @type {number} */ b
) => Math.max(a, Math.min(b, n));
/** Arcade jet in world meters and seconds; state speed remains meters per 60 Hz tick. */
const standard = {
    stallSpeed: 0.92,
    minTakeoffSpeed: 1.18,
    maxTouchdownSpeed: 1.9,
    dryThrust: 10,
    boostThrust: 7,
    spoolTime: 1.5
};
/** @param {string} [aircraft] */
export function jetSettings(aircraft) {
    return aircraftCapabilities(aircraft).handling === 'rafale'
        ? RAFALE
        : standard;
}
/** @param {import('./physics.js').PlaneState} s */
export function clearAfterburner(s) {
    s.thrust = Math.min(1, s.thrust);
    s.afterburner = false;
}
/** @param {import('./physics.js').PlaneState} s @param {import('./input.js').KeyboardState} k @param {number} dt */
export function updateJetPhysics(s, k, dt) {
    const profile = jetSettings(s.aircraft);
    const steps = profile === RAFALE ? Math.max(1, Math.ceil(dt * 120)) : 1;
    for (let i = 0; i < steps; i++) stepJet(s, k, dt / steps, profile);
}
/** @param {import('./physics.js').PlaneState} s @param {import('./input.js').KeyboardState} k @param {number} dt
 * @param {ReturnType<typeof jetSettings>} profile */
function stepJet(s, k, dt, profile) {
    if (s.isCrashed) {
        clearAfterburner(s);
        return;
    }
    if (k.w) s.thrust = Math.min(1, s.thrust + dt * 0.7);
    if (k.s) s.thrust = Math.max(0, s.thrust - dt * 0.7);
    s.afterburner = Boolean((k.w || k.boost) && !k.s && s.thrust >= 1);
    s.thrust = s.afterburner ? 1.1 : Math.min(1, s.thrust);
    const power = s.enginePower ?? 0;
    const powerChange = Math.min(s.thrust, 1) - power;
    // Let idle and brake commands take effect promptly even after full thrust.
    const spool =
        profile === RAFALE && powerChange < 0
            ? RAFALE.spoolDownTime
            : profile.spoolTime;
    s.enginePower = power + powerChange * (1 - Math.exp(-dt / spool));
    if (k.brake !== undefined || k.s)
        s.airbrake = Boolean(k.brake || (k.s && s.thrust <= 0));
    const brakeTarget = s.airbrake ? 1 : 0;
    s.airbrakeExtension =
        (s.airbrakeExtension ?? 0) +
        Math.sign(brakeTarget - (s.airbrakeExtension ?? 0)) *
            Math.min(
                Math.abs(brakeTarget - (s.airbrakeExtension ?? 0)),
                dt / 0.35
            );
    const speed = s.speed * 60;
    const pitch = clamp(
        (k.arrowDown ? 1 : 0) - (k.arrowUp ? 1 : 0) + k.stickPitch,
        -1,
        1
    );
    const roll = clamp(
        (k.arrowRight ? 1 : 0) - (k.arrowLeft ? 1 : 0) + k.stickRoll,
        -1,
        1
    );
    const rudder = (k.a ? 1 : 0) - (k.d ? 1 : 0) - (k.stickRudder || 0);
    // Leave room above each liftoff angle while keeping the tail clear.
    const maxPitch = s.isAirborne
        ? 0
        : groundPitchLimit(
              s.speed,
              profile.minTakeoffSpeed,
              profile === RAFALE ? 0.12 : 0.075
          );
    const direction = updateJetAttitude(
        s,
        { pitch, roll, rudder },
        dt,
        maxPitch
    );
    const targetGear = s.gearDown ? 1 : 0;
    const extension = s.gearExtension ?? targetGear;
    s.gearExtension =
        extension +
        Math.sign(targetGear - extension) *
            Math.min(Math.abs(targetGear - extension), dt / 1.6);
    const gear = s.gearExtension;
    const braking = s.rafale
        ? s.airbrakeExtension * rafaleBraking(speed, s.isAirborne)
        : s.airbrake
          ? s.isAirborne
              ? 0.0006 * speed * speed
              : 13
          : 0;
    const drag = jetDrag(speed, {
        gear,
        gForce: s.gForce ?? 1,
        rudder,
        airborne: s.isAirborne,
        rafale: s.rafale
    });
    const thrust =
        profile.dryThrust * s.enginePower +
        (s.afterburner ? profile.boostThrust : 0);
    const climb = s.isAirborne ? direction.y : 0;
    const acceleration =
        thrust * (s.rafale ? rafaleThrustScale(climb, s.position.y) : 1) -
        drag -
        braking -
        9.81 * climb;
    s.speed = Math.max(0, speed + acceleration * dt) / 60;
    if (
        !s.isAirborne &&
        s.speed >= profile.minTakeoffSpeed &&
        pitch > 0 &&
        s.pitchAngle > (s.rafale ? 0.11 : 0.055)
    ) {
        s.isAirborne = true;
        if (s.rafale) {
            // The nose has already rotated on the runway. Start with a
            // shallow climbing velocity, independent of the body angle.
            s.rafale.angleOfAttack = s.pitchAngle - 0.04;
            direction.x = Math.cos(s.yawAngle) * Math.cos(0.04);
            direction.z = -Math.sin(s.yawAngle) * Math.cos(0.04);
            direction.y = Math.sin(0.04);
        }
    }
    s.isStalling =
        s.isAirborne &&
        s.speed <
            (s.rafale ? rafaleStallSpeed(s.position.y) : profile.stallSpeed);
    s.verticalSpeed = s.isAirborne
        ? direction.y * s.speed - (s.isStalling && !s.rafale ? 14 / 60 : 0)
        : 0;
    const old = { ...s.position };
    s.position.x += direction.x * s.speed * 60 * dt;
    s.position.z += direction.z * s.speed * 60 * dt;
    s.position.y += s.verticalSpeed * 60 * dt;
    const ground = groundLevel(s.position.x, s.position.z);
    if (s.position.y <= ground || !s.isAirborne) {
        if (
            s.isAirborne &&
            (s.gearExtension < 0.98 ||
                s.verticalSpeed * 60 < -5 ||
                Math.abs(s.rollAngle) > 0.2 ||
                s.pitchAngle < -0.12 ||
                s.speed > profile.maxTouchdownSpeed)
        ) {
            s.isCrashed = true;
            s.crashReason = s.gearExtension < 0.98 ? 'gear' : 'jet-touchdown';
        }
        s.position.y = ground;
        s.isAirborne = false;
        if (s.rafale) {
            s.rafale.angleOfAttack = 0;
            s.rafale.alphaRate = 0;
            s.rafale.pitchRate = 0;
        }
        s.verticalSpeed = 0;
        s.isStalling = false;
    }
    // Sweep at <=1 m spacing, including intermediate terrain: fast jets cannot skip narrow obstacles.
    const steps = Math.ceil(
        Math.hypot(
            s.position.x - old.x,
            s.position.y - old.y,
            s.position.z - old.z
        )
    );
    for (let i = 1; i <= steps && !s.isCrashed; i++) {
        const t = i / steps,
            x = old.x + (s.position.x - old.x) * t,
            y = old.y + (s.position.y - old.y) * t,
            z = old.z + (s.position.z - old.z) * t;
        const obstacle = getGeography()?.obstacle(x, z, y);
        if (obstacle || (s.isAirborne && y < groundLevel(x, z) - 0.2)) {
            s.isCrashed = true;
            s.crashReason = obstacle || 'terrain';
            s.position = { x, y, z };
        }
    }
    if (s.isCrashed) {
        s.speed = 0;
        s.thrust = 0;
        s.isAirborne = false;
        clearAfterburner(s);
    }
}
