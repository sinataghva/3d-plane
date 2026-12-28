import { aircraftCapabilities } from '../aircraft/capabilities.js';
import { controlRafale, rafaleStallSpeed } from './rafale.js';
import * as THREE from 'three';
const q = new THREE.Quaternion();
const step = new THREE.Quaternion();
const angular = new THREE.Vector3();
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();
const levelRight = new THREE.Vector3();
const levelUp = new THREE.Vector3();
const pitchAxis = new THREE.Vector3(0, 0, 1);
const initial = new THREE.Euler(0, 0, 0, 'YZX');
const clamp = THREE.MathUtils.clamp;
/** @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * Lift acts along the aircraft's own up axis. Elevator therefore turns a banked
 * aircraft, rather than just changing its world elevation. Gravity supplies the
 * complementary curvature. Quaternions allow uninterrupted rolls and loops.
 * @param {import('./physics.js').PlaneState} s
 * @param {{pitch:number,roll:number,rudder:number}} input
 * @param {number} dt
 * @param {number} [maxGroundPitch]
 */
export function updateJetAttitude(
    s,
    { pitch, roll, rudder },
    dt,
    maxGroundPitch = 0
) {
    loadAttitude(s);
    const speed = s.speed * 60;
    const authority = clamp(speed / 80, 0, 1);
    const rafale = aircraftCapabilities(s.aircraft).handling === 'rafale';
    if (!s.isAirborne) {
        const controls = rafale ? controlRafale(s, pitch, roll, 1, dt) : null;
        const rotation = controls
            ? (controls.canard -
                  (controls.leftElevon + controls.rightElevon) / 2) *
              1.15
            : pitch * 0.42;
        s.rollAngle = 0;
        s.pitchAngle = clamp(
            s.pitchAngle + rotation * authority * dt,
            0,
            maxGroundPitch
        );
        if (!pitch) s.pitchAngle *= Math.exp(-2 * dt);
        // Optional low-speed nosewheel steering for apron starts.
        // Blend back to the original rudder before rotation speed.
        let rate = 0.32 * authority;
        if (s.taxiSteering && speed < 22) {
            rate = THREE.MathUtils.lerp(
                Math.min(speed / 16, 0.55),
                rate,
                THREE.MathUtils.smoothstep(speed, 9, 22)
            );
        }
        s.yawAngle += rudder * rate * dt;
        q.setFromEuler(initial.set(0, s.yawAngle, s.pitchAngle, 'YZX'));
        s.gForce = 1;
        s.elevatorManeuver = false;
    } else {
        // Integrate the flight path in wind axes. Only the displayed body
        // attitude includes the Rafale's incidence relative to that path.
        if (rafale && s.rafale)
            q.multiply(
                step.setFromAxisAngle(pitchAxis, -s.rafale.angleOfAttack)
            );
        forward.set(1, 0, 0).applyQuaternion(q);
        up.set(0, 1, 0).applyQuaternion(q);
        right.set(0, 0, 1).applyQuaternion(q);
        const horizontal = Math.hypot(forward.x, forward.z);
        // Preserve bank while elevator is held, including ordinary level turns.
        s.elevatorManeuver = Math.abs(pitch) >= 0.05;
        const leveling = s.elevatorManeuver
            ? 0
            : clamp(horizontal / 0.25, 0, 1);
        const rollRate = roll
            ? roll * 3 * authority
            : clamp(-wrap(s.rollAngle) * 2.5, -2.4, 2.4) * leveling;
        const rudderRate =
            rudder * 0.18 * authority * Math.min(1, 180 / Math.max(1, speed));
        if (rafale) {
            const rollInput =
                roll || clamp(rollRate / Math.max(0.01, 3 * authority), -1, 1);
            const f = controlRafale(s, pitch, rollInput, horizontal, dt);
            const load = s.gForce ?? 1;
            f.pitchRate =
                f.alphaRate + ((load - up.y) * 9.81) / Math.max(55, speed);
            rotateAirborne(s, f.rollRate, rudderRate, load, dt);
            forward.set(1, 0, 0).applyQuaternion(q);
            // At the top of a vertical climb gravity acts along the path,
            // leaving no turning moment. Let the stalled jet tip over in
            // the vertical plane of its last heading instead of hovering.
            const stallSpeed = rafaleStallSpeed(s.position.y);
            if (s.speed < stallSpeed && forward.y > 0) {
                const stall =
                    1 - THREE.MathUtils.smoothstep(s.speed, 0, stallSpeed);
                const fallRate = 1.2 * stall * forward.y;
                levelRight.set(-forward.z, 0, forward.x);
                if (levelRight.lengthSq() < 1e-8)
                    levelRight.set(
                        Math.sin(s.yawAngle),
                        0,
                        Math.cos(s.yawAngle)
                    );
                levelRight.normalize();
                f.pitchRate -= fallRate * levelRight.dot(right);
                q.premultiply(
                    step.setFromAxisAngle(levelRight, -fallRate * dt)
                );
                forward.set(1, 0, 0).applyQuaternion(q);
            }
            const direction = { x: forward.x, y: forward.y, z: forward.z };
            q.multiply(step.setFromAxisAngle(pitchAxis, f.angleOfAttack));
            readAttitude(s);
            return direction;
        }
        const liftAuthority = clamp((speed - 45) / 95, 0, 1);
        const normalG = clamp(
            (horizontal + pitch * (pitch >= 0 ? 8 : 4) * liftAuthority) *
                Math.min(1, (speed / 55) ** 2),
            -3,
            9
        );
        rotateAirborne(s, rollRate, rudderRate, normalG, dt);
        s.gForce = normalG;
    }
    return readAttitude(s);
}

/** Integrate lift and gravity in body axes using the selected aircraft's control rates.
 * @param {import('./physics.js').PlaneState} s @param {number} rollRate
 * @param {number} rudderRate @param {number} normalG @param {number} dt */
export function advanceAirborneAttitude(s, rollRate, rudderRate, normalG, dt) {
    loadAttitude(s);
    up.set(0, 1, 0).applyQuaternion(q);
    right.set(0, 0, 1).applyQuaternion(q);
    rotateAirborne(s, rollRate, rudderRate, normalG, dt);
    s.gForce = normalG;
    return readAttitude(s);
}

/** @param {import('./physics.js').PlaneState} s @param {number} rollRate
 * @param {number} rudderRate @param {number} normalG @param {number} dt */
function rotateAirborne(s, rollRate, rudderRate, normalG, dt) {
    const speed = s.speed * 60;
    const pitchRate = ((normalG - up.y) * 9.81) / Math.max(55, speed);
    const yawRate = (right.y * 9.81) / Math.max(55, speed) + rudderRate;
    angular.set(rollRate, yawRate, pitchRate);
    const rate = angular.length();
    if (rate > 0)
        q.multiply(
            step.setFromAxisAngle(angular.multiplyScalar(1 / rate), rate * dt)
        ).normalize();
}

/** @param {import('./physics.js').PlaneState} s */
function readAttitude(s) {
    forward.set(1, 0, 0).applyQuaternion(q);
    up.set(0, 1, 0).applyQuaternion(q);
    const horizontal = Math.hypot(forward.x, forward.z);
    // Heading is undefined at the poles; retain the last useful map bearing.
    if (horizontal > 0.03)
        s.yawAngle += wrap(Math.atan2(-forward.z, forward.x) - s.yawAngle);
    s.pitchAngle = Math.asin(clamp(forward.y, -1, 1));
    levelRight.set(Math.sin(s.yawAngle), 0, Math.cos(s.yawAngle));
    levelUp.crossVectors(levelRight, forward).normalize();
    if (horizontal > 0.03)
        s.rollAngle = Math.atan2(up.dot(levelRight), up.dot(levelUp));
    s.attitude = { x: q.x, y: q.y, z: q.z, w: q.w };
    // Detached vectors prevent one simulated aircraft from modifying another.
    return { x: forward.x, y: forward.y, z: forward.z };
}

/** @param {import('./physics.js').PlaneState} s */
function loadAttitude(s) {
    if (s.attitude)
        q.set(s.attitude.x, s.attitude.y, s.attitude.z, s.attitude.w);
    else
        q.setFromEuler(
            initial.set(s.rollAngle, s.yawAngle, s.pitchAngle, 'YZX')
        );
}
