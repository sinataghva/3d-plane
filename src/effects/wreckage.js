import * as THREE from 'three';
import { impactSeverity, impactSurface } from '../flight/impact.js';
import { airframes, section } from './wreckageParts.js';

/** Split in aircraft space, even for the display teams' merged, shared skins.
 * The aircraft owns intact geometry and paint textures. Only cut geometry
 * and the darkened material copies belong to the wreck.
 * @param {THREE.Object3D} model @param {string} type @param {number} severity @param {number} bank @param {boolean} [gpu] */
export function splitAirframe(model, type, severity, bank, gpu = false) {
    model.updateWorldMatrix(true, true);
    const inverse = model.matrixWorld.clone().invert();
    if (type === 'atlas')
        inverse.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    /** @type {Map<string,THREE.Group>} */
    const parts = new Map();
    /** @type {Map<THREE.Material,THREE.Material>} */
    const materials = new Map();
    const point = new THREE.Vector3();
    const skip = model.userData.jetParts?.flame;
    function visit(/** @type {THREE.Object3D} */ object) {
        if (object === skip || object === model.userData.propDisc) return;
        if (
            !object.visible &&
            object !== model &&
            object !== model.userData.jetParts?.canopy &&
            object !== model.userData.glazing
        )
            return;
        for (const child of object.children) visit(child);
        if (
            !(object instanceof THREE.Mesh) ||
            object.material.isShaderMaterial ||
            object.material.blending === THREE.AdditiveBlending
        )
            return;
        const geo = object.geometry;
        const local = new THREE.Matrix4().multiplyMatrices(
            inverse,
            object.matrixWorld
        );
        const positions = geo
            .getAttribute('position')
            .clone()
            .applyMatrix4(local);
        const index = geo.index;
        // Fragments share one vertex copy and have individual index buffers.
        /** @type {Record<string,THREE.BufferAttribute|THREE.InterleavedBufferAttribute>|undefined} */
        let fragmentAttributes;
        const n = index ? index.count : positions.count;
        // A Rafale canard has separate top, belly and edge materials.
        const ranges = Array.isArray(object.material)
            ? geo.groups
            : [{ start: 0, count: n, materialIndex: 0 }];
        for (const range of ranges) {
            const skin = Array.isArray(object.material)
                ? object.material[range.materialIndex ?? 0]
                : object.material;
            /** @type {Map<string,number[]>} */
            const buckets = new Map();
            for (let i = range.start; i < range.start + range.count; i += 3) {
                const a = index ? index.getX(i) : i,
                    b = index ? index.getX(i + 1) : i + 1,
                    c = index ? index.getX(i + 2) : i + 2;
                point.set(
                    (positions.getX(a) +
                        positions.getX(b) +
                        positions.getX(c)) /
                        3,
                    (positions.getY(a) +
                        positions.getY(b) +
                        positions.getY(c)) /
                        3,
                    (positions.getZ(a) +
                        positions.getZ(b) +
                        positions.getZ(c)) /
                        3
                );
                const id = section(type, point, severity, bank);
                let indices = buckets.get(id);
                if (!indices) {
                    indices = [];
                    buckets.set(id, indices);
                }
                indices.push(a, b, c);
            }
            let material = materials.get(skin);
            if (!material) {
                const m = skin.clone();
                if (skin.defines) m.defines = { ...skin.defines };
                m.color?.multiplyScalar([0.78, 0.57, 0.34][severity]);
                m.emissive?.setScalar(0);
                // WebGPU keys pipelines on material properties, including
                // own callbacks. Don't shadow inherited defaults on a clone.
                if (!gpu) m.side = THREE.DoubleSide;
                if (m.onBeforeCompile !== skin.onBeforeCompile)
                    m.onBeforeCompile = skin.onBeforeCompile;
                if (m.customProgramCacheKey !== skin.customProgramCacheKey)
                    m.customProgramCacheKey = skin.customProgramCacheKey;
                material = m;
                materials.set(skin, m);
            }
            for (const [name, indices] of buckets) {
                let group = parts.get(name);
                if (!group) {
                    group = new THREE.Group();
                    group.name = name;
                    group.userData.bounds = new THREE.Box3();
                    parts.set(name, group);
                }
                // Most panels move as one piece. Keep their original GPU
                // buffers and only allocate new geometry along a fracture.
                const intact = indices.length === n;
                const g = intact ? geo : new THREE.BufferGeometry();
                if (!intact) {
                    if (!fragmentAttributes) {
                        fragmentAttributes = {};
                        for (const key of Object.keys(geo.attributes))
                            fragmentAttributes[key] =
                                geo.attributes[key].clone();
                    }
                    for (const key of Object.keys(fragmentAttributes))
                        g.setAttribute(key, fragmentAttributes[key]);
                    g.setIndex(indices);
                }
                for (const i of indices)
                    group.userData.bounds.expandByPoint(
                        point.fromBufferAttribute(positions, i)
                    );
                const mesh = new THREE.Mesh(g, material);
                mesh.applyMatrix4(local);
                mesh.userData.borrowedGeometry = intact;
                mesh.castShadow = !gpu || object.castShadow;
                mesh.receiveShadow = !gpu || object.receiveShadow;
                group.add(mesh);
            }
        }
    }
    visit(model);
    return parts;
}

/** @param {THREE.Scene} scene @param {import('../scenery/geography.js').Geography} world
 * @param {THREE.Object3D} model @param {import('../flight/physics.js').PlaneState} state
 * @param {ReturnType<import('../flight/impact.js').impactMotion>} motion */
export function createWreckage(scene, world, model, state, motion) {
    const type = state.aircraft || 'cessna';
    const { scale } = airframes[type];
    const kind = impactSurface(world, state.position, state.crashReason);
    const water = kind === 'water';
    const severity = impactSeverity(motion, kind, type === 'cessna');
    const parts = splitAirframe(
        model,
        type,
        severity,
        motion.bank,
        scene.userData.gpu
    );
    const origin = new THREE.Vector3().copy(state.position);
    if (kind !== 'building') origin.y = world.height(origin.x, origin.z);
    const root = new THREE.Group();
    root.name = type + ' wreckage';
    const heading = motion.heading;
    const pose = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(motion.bank, heading, motion.pitch, 'YZX')
    );
    const up = new THREE.Vector3(0, 1, 0);
    const direction = new THREE.Vector3(
        Math.cos(heading),
        0,
        -Math.sin(heading)
    );
    const forward = Math.min(
        motion.speed * Math.max(0.1, Math.cos(motion.pitch)) * 0.22,
        scale * 15
    );
    const scratch = new THREE.Vector3();
    const spin = new THREE.Quaternion();
    const bodies = Array.from(parts.values(), (part, i) => {
        const main = part.name === 'Hull';
        const bounds = part.userData.bounds;
        const center = bounds.getCenter(new THREE.Vector3());
        for (const child of part.children) child.position.sub(center);
        const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        part.position.copy(center).applyQuaternion(pose).add(origin);
        part.position.y = Math.max(origin.y + 0.25, part.position.y);
        part.quaternion.copy(pose);
        root.add(part);
        const a = i * 2.4 + 0.84;
        const heavy = main || part.name.startsWith('Engine');
        const velocity = direction
            .clone()
            .multiplyScalar(
                forward * (main ? 1 : 0.53 + 0.4 * Math.abs(Math.sin(a)))
            );
        const side = Math.sign(center.z) || Math.sign(Math.cos(a));
        velocity.add(
            scratch
                .set(
                    main ? 0 : Math.sin(a) * 3,
                    main ? 0 : heavy ? 3 : 4 + 3 * Math.abs(Math.sin(a)),
                    main ? 0 : side * (heavy ? 3 : 6 + (i % 4))
                )
                .multiplyScalar(Math.sqrt(scale))
                .applyAxisAngle(up, heading)
        );
        const axis = new THREE.Vector3(
            Math.cos(a),
            0.3,
            Math.sin(a)
        ).normalize();
        const rest = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
                part.name === 'Fin'
                    ? Math.PI / 2
                    : main
                      ? 0.025 * severity
                      : 0.065 * side,
                heading + (main ? 0.08 * severity : Math.sin(a) * 1.6),
                0,
                'YZX'
            )
        );
        return {
            part,
            main,
            half,
            velocity,
            axis,
            rest,
            rate: main ? 0.16 : heavy ? 1.9 : 3 + (i % 3),
            grounded: false,
            sleep: false
        };
    });
    const main = bodies.find((b) => b.main) || bodies[0];
    const source = main?.part.position ?? origin.clone();
    /** @type {import('./impacts.js').Impact} */
    const event = {
        position: origin,
        kind,
        scale,
        age: 0,
        seed: 0.39,
        severity,
        source
    };
    // Keep contact events for this render frame only, including any physics
    // substeps. A resting part must never retrigger a landing sound.
    /** @type {{position:THREE.Vector3, speed:number, name:string}[]} */
    const contacts = [];
    const sound = { aircraft: type, event, contacts, slide: 0 };
    scene.add(root);
    model.visible = false;
    /** @param {number} dt */
    function step(dt) {
        event.age += dt;
        for (const b of bodies) {
            if (b.sleep) continue;
            const p = b.part.position,
                q = b.part.quaternion;
            b.velocity.y -= 15 * dt;
            p.addScaledVector(b.velocity, dt);
            if (!b.grounded)
                q.premultiply(spin.setFromAxisAngle(b.axis, b.rate * dt));
            else q.slerp(b.rest, 1 - Math.exp(-7 * dt));
            const floor = world.height(p.x, p.z);
            // Project the part's oriented half-extents onto the terrain normal.
            scratch.copy(up).applyQuaternion(spin.copy(q).invert());
            const h =
                Math.abs(scratch.x) * b.half.x +
                Math.abs(scratch.y) * b.half.y +
                Math.abs(scratch.z) * b.half.z;
            const bottom = floor + h * (b.main ? 0.8 : 0.89);
            if (p.y <= bottom || b.grounded) {
                p.y = bottom;
                if (water) {
                    const age = event.age;
                    p.y =
                        floor +
                        Math.sin(age * 3 + b.rate) * 0.11 -
                        (b.main ? 0.32 : 0.07) * age;
                    b.part.visible = p.y + h > floor - 0.25;
                    b.sleep = !b.part.visible;
                }
                if (!water && !b.grounded && b.velocity.y < -1.6) {
                    contacts.push({
                        position: p.clone(),
                        speed: -b.velocity.y,
                        name: b.part.name
                    });
                }
                if (!b.grounded && !water && !b.main && b.velocity.y < -4) {
                    b.velocity.y *= -0.33;
                    b.rate *= 0.53;
                } else {
                    b.velocity.y = 0;
                    b.grounded = true;
                }
                b.velocity.multiplyScalar(
                    Math.exp(-(water ? 2 : b.main ? 1.15 : 1.75) * dt)
                );
                if (
                    !water &&
                    b.grounded &&
                    b.velocity.lengthSq() < 0.002 &&
                    q.angleTo(b.rest) < 0.002
                )
                    b.sleep = true;
            }
        }
    }
    return {
        event,
        sound,
        model,
        root,
        heading,
        /** @param {number} dt */
        advance(dt) {
            contacts.length = 0;
            while (dt > 1e-8) {
                const delta = Math.min(dt, 1 / 60);
                step(delta);
                dt -= delta;
            }
            sound.slide =
                !water && main?.grounded && !main.sleep
                    ? Math.hypot(main.velocity.x, main.velocity.z)
                    : 0;
        },
        dispose() {
            scene.remove(root);
            model.visible = true;
            const materials = new Set();
            root.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                    if (!o.userData.borrowedGeometry) o.geometry.dispose();
                    materials.add(o.material);
                }
            });
            for (const m of materials) m.dispose();
        }
    };
}
