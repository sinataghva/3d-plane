import * as THREE from 'three';
import { advanceAirborneAttitude } from '../flight/jetAttitude.js';
import { createPlaneState } from '../flight/physics.js';

// Closed entertainment circuit in Paris map metres. A wide outer leg gives
// several minutes between passes with no teleport or mid-flight reset.
const knots = [
    [9150, 280, -11080],
    [8640, 162, -10160],
    [8335, 122, -9520],
    [7920, 113, -9050],
    [7290, 131, -8780],
    [6070, 195, -9430],
    [3850, 506, -11210],
    [1650, 786, -13470],
    [1970, 930, -15880],
    [4950, 1010, -17200],
    [8700, 820, -16300],
    [10500, 580, -14000],
    [9940, 375, -12200]
];
const route = new THREE.CatmullRomCurve3(
    knots.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'centripetal'
);
route.arcLengthDivisions = 1200;
const speed = 103,
    length = route.getLength();
// Average the turn across several seconds so a spline knot cannot snap the wings level.
const turnWindow = 240;
const tangent = new THREE.Vector3(),
    ahead = new THREE.Vector3(),
    behind = new THREE.Vector3();
export const atlasPeriod = length / speed;
const wrap = (/** @type {number} */ t) => THREE.MathUtils.euclideanModulo(t, 1);
/** Visual attitude in radians and altitude relative to the airfield.
 * @param {number} time @param {THREE.Vector3} pos @param {THREE.Euler} attitude */
export function sampleAtlas(time, pos, attitude) {
    const u = wrap(time / atlasPeriod);
    route.getPointAt(u, pos);
    route.getTangentAt(u, tangent);
    route.getTangentAt(wrap(u - turnWindow / length), behind);
    route.getTangentAt(wrap(u + turnWindow / length), ahead);
    const turn = Math.atan2(
        behind.z * ahead.x - behind.x * ahead.z,
        behind.x * ahead.x + behind.z * ahead.z
    );
    const roll = THREE.MathUtils.clamp(
        -Math.atan((turn * speed * speed) / (2 * turnWindow * 9.81)),
        -0.64,
        0.64
    );
    attitude.set(
        -Math.asin(tangent.y),
        Math.atan2(tangent.x, tangent.z),
        roll,
        'YXZ'
    );
}

const { clamp, damp, smoothstep } = THREE.MathUtils;
const cruisePower = 0.4;
const halfPi = Math.PI / 2;
/** @param {number} angle */
const signedAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** @param {Pick<import('../scenery/geography.js').Geography, 'height' | 'obstacle'>} world */
export function createAtlasPilot(world) {
    const base = world.height(8056, -8956);
    const flight = createPlaneState('atlas');
    const position = new THREE.Vector3();
    flight.position = position;
    flight.gearDown = false;
    flight.gearExtension = 0;
    flight.isAirborne = true;
    const attitude = new THREE.Euler();
    const forward = new THREE.Vector3();
    let elapsed = 0;
    let rollRate = 0,
        elevator = 0,
        crashTime = 0;
    /** @type {'script' | 'player' | 'return'} */
    let mode = 'script';
    /** @type {THREE.CubicBezierCurve3 | undefined} */
    let approach;
    let travelled = 0,
        entryBank = 0,
        entrySpeed = speed;
    const destination = new THREE.Vector3();
    const arrival = new THREE.Euler();

    function circuit() {
        sampleAtlas(elapsed, position, attitude);
        position.y += base;
        flight.pitchAngle = -attitude.x;
        flight.yawAngle = attitude.y - halfPi;
        flight.rollAngle = attitude.z;
        flight.speed = speed / 60;
        flight.thrust = flight.enginePower = cruisePower;
        flight.verticalSpeed = flight.speed * Math.sin(flight.pitchAngle);
        flight.isCrashed = flight.isStalling = false;
        delete flight.attitude;
        rollRate = elevator = 0;
    }
    function direction() {
        const { yawAngle, pitchAngle } = flight;
        return forward.set(
            Math.cos(yawAngle) * Math.cos(pitchAngle),
            Math.sin(pitchAngle),
            -Math.sin(yawAngle) * Math.cos(pitchAngle)
        );
    }

    /** @param {number} dt @param {import('../flight/input.js').KeyboardState} input */
    function fly(dt, input) {
        const roll = clamp(
            Number(input.arrowRight) -
                Number(input.arrowLeft) +
                input.stickRoll,
            -1,
            1
        );
        const pitch = clamp(
            Number(input.arrowDown) - Number(input.arrowUp) + input.stickPitch,
            -1,
            1
        );
        const rudder =
            Number(input.a) - Number(input.d) - (input.stickRudder || 0);
        flight.thrust = clamp(
            flight.thrust + (Number(input.w) - Number(input.s)) * dt * 0.42,
            0,
            1
        );
        flight.enginePower = damp(
            flight.enginePower ?? cruisePower,
            flight.thrust,
            0.85,
            dt
        );
        const airspeed = flight.speed * 60;
        const authority = clamp(airspeed / speed, 0.48, 1.15);
        const maxRollRate = 0.48 * authority;
        const targetRollRate = roll
            ? roll * maxRollRate
            : clamp(-flight.rollAngle * 0.75, -maxRollRate, maxRollRate);
        rollRate = damp(rollRate, targetRollRate, 1.7, dt);
        elevator = damp(elevator, pitch, 1.6, dt);

        // Trim supports shallow turns. Steeper banks divert lift sideways. Pulling
        // adds lift and induced drag, and an inverted wing directs lift downward.
        const upright = Math.cos(flight.rollAngle);
        const trim = Math.cos(flight.pitchAngle) / Math.max(0.82, upright);
        const pitchRecovery =
            (1 - Math.abs(elevator)) *
            Math.max(0, upright) *
            clamp(-flight.pitchAngle * 2.8, -0.65, 0.8);
        const requestedG =
            trim + pitchRecovery + elevator * (elevator >= 0 ? 1.5 : 2);
        const availableG = Math.min(2.6, (airspeed / 65) ** 2);
        const normalG = clamp(requestedG, -0.8, availableG);
        const axis = advanceAirborneAttitude(
            flight,
            rollRate,
            rudder * 0.045 * authority,
            normalG,
            dt
        );
        const targetSpeed = 63 + 100 * flight.enginePower;
        const inducedDrag = 1.8 * Math.max(0, normalG * normalG - 1);
        const acceleration =
            (targetSpeed - airspeed) / 8 - 9.81 * axis.y - inducedDrag;
        flight.speed = clamp(airspeed + acceleration * dt, 44, 185) / 60;
        flight.isStalling = requestedG > availableG && airspeed < 80;
        const distance = flight.speed * 60 * dt;
        const steps = Math.ceil(distance);
        forward.set(axis.x, axis.y, axis.z);
        flight.verticalSpeed = forward.y * flight.speed;
        for (let i = 0; i < steps; i++) {
            position.addScaledVector(forward, distance / steps);
            const { x, y, z } = position;
            const clearance = Math.max(
                3,
                21 * Math.abs(Math.sin(flight.rollAngle)),
                21 * Math.abs(Math.sin(flight.pitchAngle))
            );
            if (
                y <= world.height(x, z) + clearance ||
                world.obstacle(x, z, y, clearance)
            ) {
                flight.isCrashed = true;
                flight.speed = flight.verticalSpeed = 0;
                crashTime = 0;
                break;
            }
        }
    }

    function release() {
        if (mode !== 'player') return;
        if (flight.isCrashed) {
            reset();
            return;
        }
        mode = 'return';
        approach = undefined;
        // Pick a leg with room to turn in and a tangent pointing away from us.
        let best = Infinity;
        const offset = new THREE.Vector3();
        direction();
        for (let t = 0; t < atlasPeriod; t += 4) {
            sampleAtlas(t, offset, attitude);
            offset.y += base;
            offset.sub(position);
            const distance = offset.length();
            if (distance < 3600) continue;
            offset.normalize();
            const score =
                distance -
                2300 * offset.dot(forward) -
                3400 * offset.dot(tangent);
            if (score < best) {
                best = score;
                elapsed = t;
            }
        }
        sampleAtlas(elapsed, destination, arrival);
        destination.y += base;
    }

    /** @param {number} dt */
    function rejoin(dt) {
        delete flight.attitude;
        if (!approach) {
            const dx = destination.x - position.x,
                dz = destination.z - position.z;
            const error = signedAngle(Math.atan2(-dz, dx) - flight.yawAngle);
            // Turn toward the intercept before fitting the curve to avoid a hairpin.
            if (Math.abs(error) > 0.65 || Math.abs(flight.pitchAngle) > 0.22) {
                flight.yawAngle += clamp(error, -0.115, 0.115) * dt;
                flight.rollAngle = damp(
                    flight.rollAngle,
                    clamp(-error, -0.85, 0.85),
                    1.5,
                    dt
                );
                flight.pitchAngle = damp(flight.pitchAngle, 0.065, 1.5, dt);
                flight.speed = damp(flight.speed, speed / 60, 0.25, dt);
                position.addScaledVector(direction(), flight.speed * 60 * dt);
                position.y = Math.max(
                    position.y,
                    world.height(position.x, position.z) + 5
                );
                flight.verticalSpeed = flight.speed * forward.y;
                return;
            }
            const handle = Math.min(2500, position.distanceTo(destination) / 3);
            const endDirection = new THREE.Vector3(0, 0, 1).applyEuler(arrival);
            approach = new THREE.CubicBezierCurve3(
                position.clone(),
                position.clone().addScaledVector(direction(), handle),
                destination.clone().addScaledVector(endDirection, -handle),
                destination
            );
            travelled = 0;
            entryBank = flight.rollAngle;
            entrySpeed = flight.speed * 60;
        }
        const distance = approach.getLength();
        travelled += flight.speed * 60 * dt;
        if (travelled >= distance) {
            mode = 'script';
            elapsed += (travelled - distance) / speed;
            circuit();
            return;
        }
        const u = travelled / distance;
        const previousYaw = flight.yawAngle;
        const previousY = position.y;
        approach.getPointAt(u, position);
        const clearance = 5 + 85 * smoothstep(travelled, 0, 800);
        position.y = Math.max(
            position.y,
            world.height(position.x, position.z) + clearance
        );
        approach.getTangentAt(u, forward);
        flight.verticalSpeed = (position.y - previousY) / (60 * dt);
        flight.pitchAngle = Math.asin(
            clamp(flight.verticalSpeed / flight.speed, -1, 1)
        );
        flight.yawAngle = Math.atan2(-forward.z, forward.x);
        const rate = signedAngle(flight.yawAngle - previousYaw) / dt;
        const bank = clamp(
            -Math.atan((rate * flight.speed * 60) / 9.81),
            -0.9,
            0.9
        );
        const blendIn = smoothstep(travelled, 0, 260);
        const blendOut = smoothstep(distance - travelled, 0, 300);
        flight.rollAngle = THREE.MathUtils.lerp(
            arrival.z,
            THREE.MathUtils.lerp(entryBank, bank, blendIn),
            blendOut
        );
        flight.speed =
            THREE.MathUtils.lerp(entrySpeed, speed, smoothstep(u, 0, 0.7)) / 60;
    }

    function reset() {
        mode = 'script';
        elapsed = 0;
        circuit();
    }
    reset();
    return {
        flight,
        release,
        reset,
        get mode() {
            return mode;
        },
        takeControl() {
            if (mode === 'player') return;
            mode = 'player';
            rollRate = elevator = 0;
            flight.thrust = flight.enginePower = clamp(
                (flight.speed * 60 - 63) / 100,
                0,
                1
            );
        },
        /** @param {number} dt @param {import('../flight/input.js').KeyboardState} [input] */
        update(dt, input) {
            if (dt <= 0) return;
            if (mode === 'script') {
                elapsed = (elapsed + dt) % atlasPeriod;
                circuit();
            } else if (mode === 'return') rejoin(dt);
            else if (flight.isCrashed) {
                crashTime += dt;
                if (crashTime >= 2) {
                    elapsed = atlasPeriod * 0.64;
                    circuit();
                    flight.pitchAngle =
                        flight.rollAngle =
                        flight.verticalSpeed =
                            0;
                }
            } else if (input) fly(dt, input);
        }
    };
}
