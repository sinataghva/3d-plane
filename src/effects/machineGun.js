import * as THREE from 'three';
import { aircraftCapabilities } from '../aircraft/capabilities.js';

/**
 * @typedef {import('../flight/input.js').KeyboardState} KeyboardState
 * @typedef {import('../flight/physics.js').PlaneState} PlaneState
 */

export const MACHINE_GUN_RANGE = 380;
export const MACHINE_GUN_TRACER_SPEED = 130;
export const MACHINE_GUN_FIRE_INTERVAL = 0.08;

const TRACER_LENGTH = 5.6;
const MUZZLE_LOCAL_POSITIONS = [
    new THREE.Vector3(3.48, -0.02, 0.22),
    new THREE.Vector3(3.48, -0.02, -0.22)
];
const LOCAL_FORWARD = new THREE.Vector3(1, 0, 0);
const CYLINDER_UP = new THREE.Vector3(0, 1, 0);

/**
 * @typedef {object} Tracer
 * @property {THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>} mesh
 * @property {THREE.Vector3} velocity
 * @property {number} distance
 */

/**
 * @param {PlaneState} planeState
 * @returns {THREE.Quaternion}
 */
function getPlaneQuaternion(planeState) {
    if (planeState.attitude) {
        const q = planeState.attitude;
        return new THREE.Quaternion(q.x, q.y, q.z, q.w);
    }
    return new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
            planeState.rollAngle,
            planeState.yawAngle,
            planeState.pitchAngle,
            'YZX'
        )
    );
}

/**
 * @param {PlaneState} planeState
 * @returns {THREE.Vector3}
 */
function getForwardVector(planeState) {
    return LOCAL_FORWARD.clone().applyQuaternion(
        getPlaneQuaternion(planeState)
    );
}

/**
 * @param {PlaneState} planeState
 * @returns {THREE.Vector3[]}
 */
function getMuzzlePositions(planeState) {
    const quaternion = getPlaneQuaternion(planeState);
    const planePosition = new THREE.Vector3(
        planeState.position.x,
        planeState.position.y,
        planeState.position.z
    );

    const muzzles =
        planeState.aircraft === 'mirage'
            ? [
                  new THREE.Vector3(1.75, 0.85, 0.55),
                  new THREE.Vector3(1.75, 0.85, -0.55)
              ]
            : MUZZLE_LOCAL_POSITIONS;
    if (planeState.aircraft === 'mirage') {
        const pivot = new THREE.Vector3(0, 1.4, 0);
        planePosition.add(pivot).sub(pivot.applyQuaternion(quaternion));
    }
    return muzzles.map((localPosition) =>
        localPosition.clone().applyQuaternion(quaternion).add(planePosition)
    );
}

/**
 * @param {THREE.Scene} scene
 */
export function createMachineGun(scene) {
    const tracerGeometry = new THREE.CylinderGeometry(
        0.065,
        0.014,
        TRACER_LENGTH,
        8
    );
    const tracerMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(3.2, 1.14, 0.28),
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 1
    });
    /** @type {Tracer[]} */
    const tracers = [];
    let fireCooldown = 0;
    /** @type {Tracer[]} */
    const pool = [];
    /** @type {THREE.Mesh[]} */
    const flashes = [];
    let flashTime = 0;
    const flashGeometry = new THREE.SphereGeometry(0.14, 10, 6);
    const haze = new THREE.SphereGeometry(1, 9, 6);
    const smoke = Array.from({ length: 16 }, () => {
        const puff = new THREE.Mesh(
            haze,
            new THREE.MeshBasicMaterial({
                transparent: true,
                opacity: 0,
                depthWrite: false,
                color: 0xb5b6b5
            })
        );
        puff.visible = false;
        return { puff, age: 1 };
    });
    let cursor = 0;

    const flashMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(4, 1.8, 0.4),
        toneMapped: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
    });
    const recycle = (/** @type {Tracer} */ tracer) => {
        scene.remove(tracer.mesh);
        pool.push(tracer);
    };

    /**
     * @param {PlaneState} planeState
     */
    function fireBurst(planeState) {
        const forwardVector = getForwardVector(planeState).normalize();
        const tracerQuaternion = new THREE.Quaternion().setFromUnitVectors(
            CYLINDER_UP,
            forwardVector
        );

        for (const muzzlePosition of getMuzzlePositions(planeState)) {
            if (tracers.length >= 160) break;
            const reused = pool.pop();
            const mesh =
                reused?.mesh ??
                new THREE.Mesh(tracerGeometry, tracerMaterial.clone());
            mesh.scale.y = 1.96;
            const cloud = smoke[cursor++ % smoke.length];
            cloud.age = 0;
            cloud.puff.visible = true;
            cloud.puff.position.copy(muzzlePosition);
            if (!cloud.puff.parent) scene.add(cloud.puff);
            mesh.material.opacity = 1;
            mesh.quaternion.copy(tracerQuaternion);
            mesh.position
                .copy(muzzlePosition)
                .addScaledVector(forwardVector, TRACER_LENGTH * 0.5);
            scene.add(mesh);

            tracers.push({
                mesh,
                velocity: forwardVector
                    .clone()
                    .multiplyScalar(
                        (planeState.aircraft === 'mirage'
                            ? 650
                            : MACHINE_GUN_TRACER_SPEED) +
                            planeState.speed * 60
                    ),
                distance: 0
            });
        }
    }

    return {
        tracers,

        /**
         * @param {object} args
         * @param {PlaneState} args.planeState
         * @param {KeyboardState} args.keyboard
         * @param {number} args.delta
         */
        update({ planeState, keyboard, delta }) {
            if (aircraftCapabilities(planeState.aircraft).weapon !== 'gun') {
                this.clear();
                return;
            }
            if (delta <= 0) return;
            flashTime = Math.max(0, flashTime - delta);
            if (
                planeState.aircraft === 'mirage' &&
                keyboard.space &&
                !planeState.isCrashed
            ) {
                while (flashes.length < 2) {
                    const flash = new THREE.Mesh(flashGeometry, flashMaterial);
                    flashes.push(flash);
                    scene.add(flash);
                }
            }
            fireCooldown = Math.max(0, fireCooldown - delta);

            if (keyboard.space && !planeState.isCrashed && fireCooldown === 0) {
                fireBurst(planeState);
                fireCooldown =
                    planeState.aircraft === 'mirage'
                        ? 0.025
                        : MACHINE_GUN_FIRE_INTERVAL;
                flashTime = 0.022;
            }

            const muzzles = getMuzzlePositions(planeState);
            flashes.forEach((flash, i) => {
                flash.visible =
                    keyboard.space && flashTime > 0 && !planeState.isCrashed;
                flash.quaternion.copy(getPlaneQuaternion(planeState));
                flash.scale.set(5.1 + Math.sin(cursor) * 1.55, 0.8, 0.71);
                flash.position
                    .copy(muzzles[i])
                    .addScaledVector(getForwardVector(planeState), 0.44);
            });
            for (const cloud of smoke) {
                if (!cloud.puff.visible) continue;
                const t = (cloud.age += delta);
                cloud.puff.position.y += delta * 0.9;
                cloud.puff.visible = t < 0.21;
                cloud.puff.scale.setScalar(0.24 + t * 4);
                cloud.puff.material.opacity = Math.max(0, 0.31 - t * 1.48);
            }
            for (let index = tracers.length - 1; index >= 0; index--) {
                const tracer = tracers[index];
                const distanceStep = tracer.velocity.length() * delta;
                tracer.mesh.position.addScaledVector(tracer.velocity, delta);
                tracer.distance += distanceStep;
                tracer.mesh.material.opacity = Math.max(
                    0,
                    1 - tracer.distance / MACHINE_GUN_RANGE
                );

                if (tracer.distance >= MACHINE_GUN_RANGE) {
                    recycle(tracer);
                    tracers.splice(index, 1);
                }
            }
        },

        dispose() {
            this.clear();
            for (const tracer of pool) tracer.mesh.material.dispose();
            pool.length = 0;
            for (const flash of flashes) scene.remove(flash);
            flashes.length = 0;
            haze.dispose();
            for (const { puff } of smoke) {
                scene.remove(puff);
                puff.material.dispose();
            }
            flashGeometry.dispose();
            flashMaterial.dispose();
            tracerGeometry.dispose();
            tracerMaterial.dispose();
        },
        clear() {
            for (const tracer of tracers) {
                recycle(tracer);
            }
            for (const flash of flashes) flash.visible = false;
            for (const { puff } of smoke) puff.visible = false;
            tracers.length = 0;
            fireCooldown = 0;
        }
    };
}
