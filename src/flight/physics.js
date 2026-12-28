import { aircraftCapabilities } from '../aircraft/capabilities.js';
import { alignMirageGear } from '../aircraft/mirage.js';
import { updateJetPhysics } from './jetPhysics.js';
import {
    getGeography,
    groundLevel as terrainGround
} from '../scenery/geography.js';
import * as THREE from 'three';
import {
    GROUND_LEVEL,
    INTERNAL_SPEED_TO_KMH,
    ROBIN_METERS_PER_TICK,
    STALL_SPEED,
    FLAP_STALL_REDUCTION,
    groundPitchLimit,
    getAltitude,
    getRobinPitchPathSpeed,
    getVerticalSpeed,
    getEffectiveStallSpeed
} from './flightMetrics.js';

/**
 * @typedef {import('./input.js').KeyboardState} KeyboardState
 */

/**
 * @typedef {object} PlanePosition
 * @property {number} x
 * @property {number} y
 * @property {number} z
 */

/**
 * Mutable simulation state for the plane.
 *
 * @typedef {object} PlaneState
 * @property {{x:number,y:number,z:number,w:number}} [attitude]
 * @property {ReturnType<typeof import('./rafale.js').createRafaleControls>} [rafale]
 * @property {{remaining:number,reloadSeconds:number,active:number,prediction:{x:number,y:number,z:number,kind:string}|null}} [bombs]
 * @property {boolean} [taxiSteering]
 * @property {boolean} [elevatorManeuver]
 * @property {number} [airbrakeExtension]
 * @property {number} [gearExtension]
 * @property {string} [aircraft]
 * @property {string} [mission]
 * @property {boolean} [afterburner]
 * @property {boolean} [gearDown]
 * @property {boolean} [airbrake]
 * @property {boolean} [smokeOn]
 * @property {number} [enginePower]
 * @property {number} [gForce]
 * @property {PlanePosition} position
 * @property {number} speed
 * @property {number} thrust
 * @property {number} yawAngle
 * @property {number} pitchAngle
 * @property {number} rollAngle
 * @property {number} lift
 * @property {number} flapDeployment
 * @property {number} verticalSpeed
 * @property {boolean} isAirborne
 * @property {boolean} isStalling
 * @property {boolean} isCrashed
 * @property {string} [crashReason]
 * @property {number} crashImpact
 * @property {number} propellerRotation
 */

/**
 * Tunable simulation constants.
 *
 * @typedef {object} PlanePhysics
 * @property {number} acceleration
 * @property {number} maxSpeed
 * @property {number} thrustChangeRate
 * @property {number} minThrust
 * @property {number} maxThrust
 * @property {number} friction
 * @property {number} airDrag
 * @property {number} pitchDrag
 * @property {number} rollDrag
 * @property {number} pitchSpeed
 * @property {number} liftFactor
 * @property {number} neutralLiftFactor
 * @property {number} liftPitchFactor
 * @property {number} flapLiftFactor
 * @property {number} flapDrag
 * @property {number} flapDeploySpeed
 * @property {number} flapApproachAltitude
 * @property {number} flapApproachSpeed
 * @property {number} flapChangeRate
 * @property {number} flapStallReduction
 * @property {number} verticalDamping
 * @property {number} maxClimbRate
 * @property {number} maxSinkRate
 * @property {number} gravitySpeedFactor
 * @property {number} gravity
 * @property {number} minTakeoffSpeed
 * @property {number} takeoffThreshold
 * @property {number} stallSpeed
 * @property {number} stallPitchAngle
 * @property {number} controlAuthoritySpeed
 * @property {number} rotationSpeed
 * @property {number} rollSpeed
 * @property {number} rollRecoverySpeed
 * @property {number} pitchRecoverySpeed
 * @property {number} crashSinkSpeed
 * @property {number} crashPitchAngle
 * @property {number} crashRollAngle
 */

/**
 * @typedef {object} UpdatePlanePhysicsArgs
 * @property {PlaneState} planeState
 * @property {KeyboardState} keyboard
 * @property {PlanePhysics} planePhysics
 * @property {number} delta
 */

/**
 * @typedef {object} SyncPlaneMeshArgs
 * @property {THREE.Object3D} airplane
 * @property {THREE.Object3D} propeller
 * @property {PlaneState} planeState
 */

/**
 * @returns {PlaneState}
 */
export function createPlaneState(aircraft = 'cessna') {
    const spawn = getGeography()?.spawn;
    return {
        aircraft,
        afterburner: false,
        gearDown: true,
        gearExtension: 1,
        airbrakeExtension: 0,
        elevatorManeuver: false,
        airbrake: false,
        smokeOn: false,
        enginePower: 0,
        gForce: 1,
        position: spawn
            ? { x: spawn.x, y: spawn.y, z: spawn.z }
            : { x: 0, y: GROUND_LEVEL, z: -120 },
        speed: 0,
        thrust: 0,
        yawAngle: spawn?.yaw ?? -Math.PI / 2,
        pitchAngle: 0,
        rollAngle: 0,
        lift: 0,
        flapDeployment: 0,
        verticalSpeed: 0,
        isAirborne: false,
        isStalling: false,
        isCrashed: false,
        crashImpact: 0,
        propellerRotation: 0
    };
}

/**
 * @param {PlaneState} planeState
 */
export function resetPlaneState(planeState) {
    const nextState = createPlaneState(planeState.aircraft);
    delete planeState.attitude;
    delete planeState.rafale;
    planeState.elevatorManeuver = false;
    planeState.gearExtension = 1;
    planeState.airbrakeExtension = 0;
    Object.assign(planeState, {
        smokeOn: false,
        afterburner: false,
        gearDown: true,
        airbrake: false,
        enginePower: 0,
        gForce: 1
    });
    planeState.position.x = nextState.position.x;
    planeState.position.y = nextState.position.y;
    planeState.position.z = nextState.position.z;
    planeState.speed = nextState.speed;
    planeState.thrust = nextState.thrust;
    planeState.yawAngle = nextState.yawAngle;
    planeState.pitchAngle = nextState.pitchAngle;
    planeState.rollAngle = nextState.rollAngle;
    planeState.lift = nextState.lift;
    planeState.flapDeployment = nextState.flapDeployment;
    planeState.verticalSpeed = nextState.verticalSpeed;
    planeState.isAirborne = nextState.isAirborne;
    planeState.isStalling = nextState.isStalling;
    planeState.isCrashed = nextState.isCrashed;
    planeState.crashImpact = nextState.crashImpact;
    planeState.crashReason = undefined;
    planeState.propellerRotation = nextState.propellerRotation;
}

/**
 * @param {number} current
 * @param {number} target
 * @param {number} maximumDelta
 * @returns {number}
 */
function moveTowards(current, target, maximumDelta) {
    const difference = target - current;
    if (Math.abs(difference) <= maximumDelta) {
        return target;
    }

    return current + Math.sign(difference) * maximumDelta;
}

/**
 * @returns {PlanePhysics}
 */
export function createPlanePhysics() {
    return {
        acceleration: 0.05,
        maxSpeed: 220 / INTERNAL_SPEED_TO_KMH,
        thrustChangeRate: 0.01,
        minThrust: 0,
        maxThrust: 1,
        friction: 0.01,
        airDrag: 0.00836,
        pitchDrag: 0.006,
        rollDrag: 0.004,
        pitchSpeed: 0.012,
        liftFactor: 0.014,
        neutralLiftFactor: 0.211,
        liftPitchFactor: 1.7,
        flapLiftFactor: 0.6,
        flapDrag: 0.001,
        flapDeploySpeed: 1.25,
        flapApproachAltitude: 35,
        flapApproachSpeed: 1.35,
        flapChangeRate: 0.035,
        flapStallReduction: FLAP_STALL_REDUCTION,
        verticalDamping: 0.9,
        maxClimbRate: 0.24,
        maxSinkRate: 0.26,
        gravitySpeedFactor: 0.13,
        gravity: 0.018,
        minTakeoffSpeed: 100 / INTERNAL_SPEED_TO_KMH,
        takeoffThreshold: 0.1,
        stallSpeed: STALL_SPEED,
        stallPitchAngle: 0.44,
        controlAuthoritySpeed: 1.1,
        rotationSpeed: 0.02,
        rollSpeed: 0.022,
        rollRecoverySpeed: 0.009,
        pitchRecoverySpeed: 0.006,
        crashSinkSpeed: 0.18,
        crashPitchAngle: 0.85,
        crashRollAngle: 1.35
    };
}

/**
 * Advances the plane simulation without touching Three.js scene objects.
 *
 * @param {UpdatePlanePhysicsArgs} args
 */
export function updatePlanePhysics({
    planeState,
    keyboard,
    planePhysics,
    delta
}) {
    const { handling } = aircraftCapabilities(planeState.aircraft);
    if (handling === 'jet' || handling === 'rafale') {
        updateJetPhysics(planeState, keyboard, delta);
        return;
    }
    // Formation leaders and the Atlas have dedicated pilots in src/display.
    if (handling !== 'robin')
        throw new Error(`No primary flight solver for ${handling}`);
    if (planeState.isCrashed) {
        return;
    }

    const frameScale = Math.min(delta * 60, 3);
    let groundLevel = terrainGround(
        planeState.position.x,
        planeState.position.z
    );
    const altitude = Math.max(0, planeState.position.y - groundLevel);
    const airspeedAuthority = THREE.MathUtils.clamp(
        planeState.speed / planePhysics.controlAuthoritySpeed,
        0,
        1
    );
    const isRolling = planeState.speed > 0.02;

    planeState.propellerRotation +=
        (0.08 + planeState.speed * 0.18 + planeState.thrust * 0.32) *
        frameScale;

    if (keyboard.w) {
        planeState.thrust += planePhysics.thrustChangeRate * frameScale;
    }
    if (keyboard.s) {
        planeState.thrust -= planePhysics.thrustChangeRate * frameScale;
    }
    planeState.thrust = THREE.MathUtils.clamp(
        planeState.thrust,
        planePhysics.minThrust,
        planePhysics.maxThrust
    );

    const targetFlapDeployment =
        !planeState.isAirborne ||
        (altitude < planePhysics.flapApproachAltitude &&
            planeState.speed < planePhysics.flapApproachSpeed)
            ? planeState.speed < planePhysics.flapDeploySpeed
                ? 1
                : 0
            : 0;
    planeState.flapDeployment = moveTowards(
        planeState.flapDeployment,
        targetFlapDeployment,
        planePhysics.flapChangeRate * frameScale
    );

    const attitudeDrag =
        (Math.abs(planeState.pitchAngle) * planePhysics.pitchDrag +
            Math.abs(planeState.rollAngle) * planePhysics.rollDrag) *
        planeState.speed;
    const airDrag = planePhysics.airDrag * planeState.speed * planeState.speed;
    const flapDrag =
        planePhysics.flapDrag *
        planeState.flapDeployment *
        planeState.speed *
        planeState.speed;
    const rollingDrag = planeState.isAirborne ? 0 : planePhysics.friction;
    const throttle = planeState.thrust;
    const thrustAcceleration =
        planePhysics.acceleration * throttle * (1 + 0.8 * (1 - throttle));
    planeState.speed = Math.max(
        0,
        planeState.speed +
            (thrustAcceleration -
                airDrag -
                flapDrag -
                rollingDrag -
                attitudeDrag) *
                frameScale
    );

    const rollInput = THREE.MathUtils.clamp(
        (keyboard.arrowRight ? 1 : 0) -
            (keyboard.arrowLeft ? 1 : 0) +
            (keyboard.stickRoll || 0),
        -1,
        1
    );
    const pitchInput = THREE.MathUtils.clamp(
        (keyboard.arrowDown ? 1 : 0) -
            (keyboard.arrowUp ? 1 : 0) +
            (keyboard.stickPitch || 0),
        -1,
        1
    );
    const rudderInput = THREE.MathUtils.clamp(
        (keyboard.a ? 1 : 0) -
            (keyboard.d ? 1 : 0) -
            (keyboard.stickRudder || 0),
        -1,
        1
    );

    const rollAuthority = planeState.isAirborne ? airspeedAuthority : 0;
    if (rollInput) {
        planeState.rollAngle +=
            rollInput * planePhysics.rollSpeed * rollAuthority * frameScale;
    } else {
        if (Math.abs(planeState.rollAngle) <= planePhysics.rollRecoverySpeed) {
            planeState.rollAngle = 0;
        } else {
            planeState.rollAngle -=
                Math.sign(planeState.rollAngle) *
                planePhysics.rollRecoverySpeed *
                frameScale;
        }
    }

    const pitchAuthority = planeState.isAirborne
        ? airspeedAuthority
        : THREE.MathUtils.clamp(
              (planeState.speed - planePhysics.minTakeoffSpeed * 0.45) /
                  (planePhysics.minTakeoffSpeed * 0.55),
              0,
              1
          );
    if (pitchInput) {
        planeState.pitchAngle +=
            pitchInput * planePhysics.pitchSpeed * pitchAuthority * frameScale;
    } else if (!planeState.isAirborne) {
        if (
            Math.abs(planeState.pitchAngle) <= planePhysics.pitchRecoverySpeed
        ) {
            planeState.pitchAngle = 0;
        } else {
            planeState.pitchAngle -=
                Math.sign(planeState.pitchAngle) *
                planePhysics.pitchRecoverySpeed *
                frameScale;
        }
    } else if (planeState.speed < planePhysics.stallSpeed) {
        planeState.pitchAngle -=
            Math.sign(planeState.pitchAngle) *
            planePhysics.pitchRecoverySpeed *
            0.35 *
            frameScale;
    }

    if (!planeState.isAirborne) {
        planeState.pitchAngle = THREE.MathUtils.clamp(
            planeState.pitchAngle,
            0,
            groundPitchLimit(
                planeState.speed,
                planePhysics.minTakeoffSpeed,
                0.1
            )
        );
    }

    const yawAuthority = planeState.isAirborne
        ? airspeedAuthority
        : THREE.MathUtils.clamp(
              planeState.speed / planePhysics.minTakeoffSpeed,
              0,
              1
          );
    if (planeState.isAirborne) {
        planeState.speed = Math.max(
            0,
            planeState.speed -
                Math.sin(planeState.pitchAngle) *
                    planePhysics.gravitySpeedFactor *
                    frameScale
        );
    }

    const liftSpeedFactor = planeState.speed * planeState.speed;
    const pitchLiftFactor = Math.max(
        0.08,
        planePhysics.neutralLiftFactor +
            planeState.pitchAngle * planePhysics.liftPitchFactor +
            planeState.flapDeployment * planePhysics.flapLiftFactor
    );
    planeState.lift =
        liftSpeedFactor * planePhysics.liftFactor * pitchLiftFactor;
    const bank = planeState.rollAngle;
    const speedMs = (planeState.speed * INTERNAL_SPEED_TO_KMH) / 3.6;
    // Horizontal lift curves the flight path. A gentle pull increases lift
    // and offsets the loss of vertical support in a sustained bank.
    const damping = planePhysics.verticalDamping;
    const pitchLift =
        (getRobinPitchPathSpeed(planeState) * (1 - damping)) / damping;
    const loadFactor = THREE.MathUtils.clamp(
        (planeState.lift + pitchLift) / planePhysics.gravity,
        0,
        2
    );
    const bankRate = planeState.isAirborne
        ? (9.81 * Math.sin(bank) * loadFactor) / Math.max(20, speedMs)
        : 0;
    const rudderRate = planeState.isAirborne
        ? 0.003
        : planePhysics.rotationSpeed;
    planeState.yawAngle +=
        (rudderInput * rudderRate * yawAuthority - bankRate / 60) * frameScale;
    const effectiveStallSpeed = getEffectiveStallSpeed(
        planeState,
        planePhysics.stallSpeed,
        planePhysics.flapStallReduction
    );
    planeState.isStalling =
        altitude > 0 &&
        (planeState.speed < effectiveStallSpeed ||
            planeState.pitchAngle > planePhysics.stallPitchAngle);

    const isTryingToRotate =
        pitchInput > 0 && planeState.speed >= planePhysics.minTakeoffSpeed;
    if (!planeState.isAirborne && isTryingToRotate) {
        planeState.isAirborne = true;
        planeState.verticalSpeed = Math.max(planeState.verticalSpeed, 0.02);
    }

    if (planeState.isAirborne) {
        const stallPenalty = planeState.isStalling
            ? planePhysics.gravity * 1.6
            : 0;
        planeState.verticalSpeed +=
            (planeState.lift * Math.cos(bank) -
                planePhysics.gravity -
                stallPenalty) *
            frameScale;
        planeState.verticalSpeed *= planePhysics.verticalDamping ** frameScale;
        planeState.verticalSpeed = THREE.MathUtils.clamp(
            planeState.verticalSpeed,
            -planePhysics.maxSinkRate,
            planePhysics.maxClimbRate
        );
    } else {
        planeState.verticalSpeed = 0;
        planeState.position.y = groundLevel;
        planeState.isStalling = false;
    }

    const totalVerticalSpeed = getVerticalSpeed(planeState);
    const airspeed = planeState.speed * ROBIN_METERS_PER_TICK;
    const horizontalDistance =
        Math.sqrt(
            Math.max(
                0,
                airspeed * airspeed - totalVerticalSpeed * totalVerticalSpeed
            )
        ) *
        frameScale *
        Math.sign(Math.cos(planeState.pitchAngle));
    planeState.position.x += Math.cos(planeState.yawAngle) * horizontalDistance;
    planeState.position.z -= Math.sin(planeState.yawAngle) * horizontalDistance;

    groundLevel = terrainGround(planeState.position.x, planeState.position.z);
    if (!planeState.isAirborne) planeState.position.y = groundLevel;

    if (planeState.isAirborne) {
        planeState.position.y += totalVerticalSpeed * frameScale;

        if (planeState.position.y <= groundLevel) {
            const impactSpeed = Math.abs(totalVerticalSpeed);
            const hasHardImpact =
                totalVerticalSpeed < -planePhysics.crashSinkSpeed;
            const hasBadAttitude =
                Math.abs(planeState.pitchAngle) >
                    planePhysics.crashPitchAngle ||
                Math.abs(planeState.rollAngle) > planePhysics.crashRollAngle;

            planeState.position.y = groundLevel;
            planeState.verticalSpeed = 0;
            planeState.isAirborne = false;
            planeState.isStalling = false;

            if (hasHardImpact || hasBadAttitude) {
                planeState.speed = 0;
                planeState.thrust = 0;
                planeState.isCrashed = true;
                planeState.crashImpact = impactSpeed;
            } else {
                planeState.rollAngle *= 0.5;
                planeState.crashImpact = 0;
            }
        }
    }

    if (!getGeography() && !planeState.isAirborne) {
        const isNearBarrier =
            Math.abs(planeState.position.z - 144.5) < 2 &&
            Math.abs(planeState.position.x) < 10;

        if (isNearBarrier && planeState.position.z >= 144.5) {
            planeState.position.z = 144.5;
            planeState.speed = 0;
        }

        if (planeState.position.z < -145) {
            planeState.position.z = -145;
        }
    }

    const obstacle = getGeography()?.obstacle(
        planeState.position.x,
        planeState.position.z,
        planeState.position.y
    );
    if (obstacle && !planeState.isCrashed) {
        planeState.isCrashed = true;
        planeState.isAirborne = false;
        planeState.speed = 0;
        planeState.thrust = 0;
        planeState.crashImpact = 1;
        planeState.crashReason = obstacle;
    }

    if (planeState.speed === 0 && !isRolling && !planeState.isAirborne) {
        planeState.rollAngle = 0;
        planeState.pitchAngle = 0;
    }
}

/**
 * Applies plain simulation state to the rendered Three.js objects.
 *
 * @param {SyncPlaneMeshArgs} args
 */
export function syncPlaneMesh({ airplane, propeller, planeState }) {
    airplane.position.set(
        planeState.position.x,
        planeState.position.y,
        planeState.position.z
    );
    const airframe = aircraftCapabilities(planeState.aircraft);
    if (airframe.jet && planeState.attitude) {
        const q = planeState.attitude;
        airplane.quaternion.set(q.x, q.y, q.z, q.w);
    } else
        airplane.quaternion.setFromEuler(
            new THREE.Euler(
                planeState.rollAngle,
                planeState.yawAngle,
                planeState.pitchAngle,
                'YZX'
            )
        );
    let pivotY = airplane.pivot?.y ?? 0;
    if (
        airframe.model === 'mirage' &&
        !planeState.isAirborne &&
        !planeState.isCrashed &&
        planeState.gearDown
    ) {
        const world = getGeography();
        if (world) {
            alignMirageGear(airplane, planeState.yawAngle, world.height);
            pivotY = 0; // Slope alignment already cancels the model pivot.
        }
    }
    // Rotate about the main tyres. As the flight path rises off the runway,
    // the actual climb replaces this small visual correction.
    let pitch = planeState.pitchAngle;
    if (pitch > 0 && !planeState.isCrashed && planeState.gearDown) {
        const mainX =
            airplane.userData.mainGearX ??
            airplane.userData.jetParts?.gearLegs?.find(
                (/** @type {THREE.Object3D} */ leg) => leg.position.x < 0
            )?.position.x;
        if (mainX !== undefined) {
            const clearance = planeState.isAirborne
                ? getAltitude(planeState)
                : 0;
            const store = airplane.userData.storeClearance;
            if (store && planeState.bombs?.remaining) {
                const limit = Math.asin(
                    Math.min(1, (clearance + store.height) / store.aft)
                );
                if (pitch > limit) {
                    airplane.rotateZ(limit - pitch);
                    pitch = limit;
                }
            }
            const lift =
                -mainX * Math.sin(pitch) -
                (pivotY + GROUND_LEVEL) * (1 - Math.cos(pitch));
            airplane.position.y += Math.max(0, lift - clearance);
        }
    }
    propeller.rotation.x = planeState.propellerRotation;
}
