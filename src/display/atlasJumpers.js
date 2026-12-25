import * as THREE from 'three';
import { exhibitBuilder } from '../aircraft/exhibitGeometry.js';

export const minimumJumpHeight = 150;
export const jumperLoad = 30;
export const jumperReloadSeconds = 30;
const packedSeconds = 1;
const openingSeconds = 0.6;
const releasePoint = new THREE.Vector3(2.6, 0.1, -10.6);
export const dropFeedback = {
    away: 'Jumper away',
    low: 'Raise altitude to drop jumpers.',
    reloading: 'Jumper load reloading.',
    unavailable: 'Drop unavailable here.'
};

function createFigure() {
    const b = exhibitBuilder();
    const suit = 0xe8752c,
        navy = 0x26374a,
        strap = 0xe7d9bb;
    b.oval([0, 0.12, 0], [0.29, 0.43, 0.18], suit);
    b.box([0, 0.17, -0.21], [0.45, 0.58, 0.23], navy);
    b.oval([0, 0.65, 0], [0.18, 0.2, 0.18], 0xf3edda);
    b.oval([0, 0.63, 0.12], [0.15, 0.08, 0.09], navy);
    for (const side of [-1, 1]) {
        b.box([side * 0.15, 0.12, 0.15], [0.065, 0.52, 0.055], strap);
        b.cylinder([side * 0.42, 0.21, 0], 0.075, 0.1, 0.53, suit, [
            0,
            0,
            side * 0.99
        ]);
        b.cylinder([side * 0.18, -0.53, 0], 0.085, 0.13, 0.71, navy, [
            0,
            0,
            side * 0.17
        ]);
        b.box([side * 0.24, -0.9, 0.06], [0.19, 0.15, 0.31], 0x242b2c);
    }
    return b.finish('Display jumper');
}

function createCanopy() {
    const b = exhibitBuilder();
    const gores = 16,
        radius = 4;
    for (let i = 0; i < gores; i++) {
        const angle = (i * 2 * Math.PI) / gores;
        const cloth = new THREE.SphereGeometry(
            1,
            4,
            8,
            angle,
            (2 * Math.PI) / gores,
            0.04,
            Math.PI * 0.49
        );
        cloth.scale(radius, 2.2, radius);
        b.add(
            cloth,
            [0xd45632, 0xf2eee1, 0x36668b, 0xf2eee1][i % 4],
            [0, 4.7, 0]
        );
        const hem = new THREE.Vector3(
            -radius * Math.cos(angle),
            4.7,
            radius * Math.sin(angle)
        );
        const harness = new THREE.Vector3(Math.sign(hem.x) * 0.22, 0.3, 0);
        const line = hem.clone().sub(harness);
        const cord = new THREE.CylinderGeometry(0.017, 0.017, line.length(), 4);
        cord.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                line.normalize()
            )
        );
        b.add(cord, 0xd9d3bb, harness.lerp(hem, 0.5).toArray());
    }
    return b.finish('Display parachute');
}

/** @param {Pick<import('../scenery/geography.js').Geography, 'height'|'obstacle'|'minX'|'maxX'|'minZ'|'maxZ'>} world */
export function createAtlasJumpers(world) {
    const group = new THREE.Group();
    group.name = 'Paris display jumpers';
    const door = new THREE.Vector3();
    let remaining = jumperLoad;
    let reload = 0;
    let releaseNumber = 0;
    const figure = createFigure(),
        canopy = createCanopy();
    function makeJumper() {
        const root = new THREE.Group();
        const body = figure.clone(),
            chute = canopy.clone();
        // Each figure and chute share their slot's fade, including when a
        // different jumper is still fully opaque.
        body.material = figure.material.clone();
        chute.material = body.material;
        root.add(body, chute);
        root.visible = false;
        group.add(root);
        return {
            root,
            body,
            chute,
            velocity: new THREE.Vector3(),
            age: 0,
            landed: -1
        };
    }
    /** @type {ReturnType<typeof makeJumper>[]} */
    const pool = [];
    /** @param {THREE.Vector3} pos */
    function inside(pos) {
        return (
            pos.x >= world.minX &&
            pos.x <= world.maxX &&
            pos.z >= world.minZ &&
            pos.z <= world.maxZ &&
            Number.isFinite(pos.y)
        );
    }
    /** @param {THREE.Object3D} model */
    function blocked(model) {
        door.copy(releasePoint);
        if (releaseNumber % 2) door.x *= -1;
        model.localToWorld(door);
        if (!inside(door)) return dropFeedback.unavailable;
        const ground = world.height(door.x, door.z);
        if (!Number.isFinite(ground)) return dropFeedback.unavailable;
        if (door.y - ground < minimumJumpHeight) return dropFeedback.low;
        return remaining ? '' : dropFeedback.reloading;
    }
    /** @param {THREE.Object3D} model @param {number} speed metres per simulation second */
    function release(model, speed) {
        const reason = blocked(model);
        if (reason) return reason;
        let j = pool.find((item) => !item.root.visible);
        if (!j) {
            j = makeJumper();
            pool.push(j);
        }
        j.age = 0;
        j.landed = -1;
        j.root.visible = true;
        j.root.position.copy(door);
        j.body.material.transparent = false;
        j.body.material.opacity = 1;
        j.root.rotation.y = Math.atan2(
            model.matrixWorld.elements[8],
            model.matrixWorld.elements[10]
        );
        j.body.rotation.z = -0.65;
        j.chute.visible = false;
        const side = releaseNumber % 2 ? -1 : 1;
        const outward = 7 + (Math.floor(releaseNumber / 2) % 4) * 0.8;
        j.velocity
            .set(side * outward, 0.7, speed)
            .applyQuaternion(model.quaternion);
        releaseNumber++;
        remaining--;
        if (!remaining) reload = jumperReloadSeconds;
        return dropFeedback.away;
    }
    /** @param {number} dt One fixed simulation step. */
    function update(dt) {
        if (reload > 0) {
            reload -= dt;
            // A whole number of fixed steps can leave a floating-point residue.
            if (reload < 1e-8) {
                reload = 0;
                remaining = jumperLoad;
            }
        }
        for (const j of pool) {
            if (!j.root.visible) continue;
            if (j.landed >= 0) {
                j.landed += dt;
                j.body.material.opacity = Math.max(0, 1 - j.landed);
                if (j.landed >= 1) j.root.visible = false;
                continue;
            }
            j.age += dt;
            const opening = THREE.MathUtils.smoothstep(
                j.age,
                packedSeconds,
                packedSeconds + openingSeconds
            );
            j.body.rotation.z = -0.65 * Math.exp(-2 * j.age);
            j.chute.visible = opening > 0;
            if (j.chute.visible)
                j.chute.scale.set(
                    0.05 + 0.95 * opening,
                    Math.sqrt(opening),
                    0.05 + 0.95 * opening
                );
            const drag = Math.exp(-(0.09 + 2.8 * opening) * dt);
            j.velocity.x *= drag;
            j.velocity.z *= drag;
            j.velocity.y -= 9.81 * dt * (1 - opening);
            j.velocity.y = THREE.MathUtils.damp(
                j.velocity.y,
                -5.2,
                3 * opening,
                dt
            );
            const pos = j.root.position;
            const steps = Math.max(1, Math.ceil(j.velocity.length() * dt));
            for (let i = 0; i < steps; i++) {
                pos.addScaledVector(j.velocity, dt / steps);
                if (!inside(pos)) {
                    j.root.visible = false;
                    break;
                }
                const ground = world.height(pos.x, pos.z);
                if (!Number.isFinite(ground)) {
                    j.root.visible = false;
                    break;
                }
                const feet = pos.y - 0.98;
                const obstacle = world.obstacle(pos.x, pos.z, feet, 0.1);
                if (feet <= ground || obstacle) {
                    pos.y = Math.max(pos.y, ground + 0.98);
                    j.landed = 0;
                    j.body.material.transparent = true;
                    j.chute.scale.y *= 0.12;
                    break;
                }
            }
        }
    }
    return {
        group,
        release,
        blocked,
        update,
        get falling() {
            return pool
                .filter((j) => j.root.visible && j.landed < 0)
                .map((j) => j.root.position);
        },
        get remaining() {
            return remaining;
        },
        get reload() {
            return reload;
        },
        get chaseDistance() {
            // Leave room behind the tail while a nearby canopy inflates.
            let extra = 0;
            for (const j of pool) {
                if (!j.root.visible || j.landed >= 0 || j.age > 4) continue;
                const ease = THREE.MathUtils.smoothstep;
                extra = Math.max(
                    extra,
                    76 * ease(j.age, 0.3, 1.65) * (1 - ease(j.age, 2.2, 4))
                );
            }
            return 47 + extra;
        },
        reset() {
            remaining = jumperLoad;
            reload = 0;
            releaseNumber = 0;
            for (const j of pool) j.root.visible = false;
        },
        dispose() {
            group.removeFromParent();
            group.clear();
            for (const j of pool) j.body.material.dispose();
            pool.length = 0;
            for (const mesh of [figure, canopy]) {
                mesh.geometry.dispose();
                mesh.material.dispose();
            }
        }
    };
}
