import { setAnchor } from '../rendering/localOrigin.js';
import * as T from 'three';
import { TV_LOCK_RANGE, TV_VIEW_RANGE } from './mission.js';
import { createFollowView, IMPACT_HOLD } from './weaponFollow.js';
import { maverickModel } from './models.js';
import { createJetAfterburner } from '../aircraft/jetAfterburner.js';

/** @typedef {ReturnType<typeof import('./mission.js').createMission>['targets'][number]} MissionTarget */
/** @typedef {MissionTarget | import('./sceneryLock.js').SceneryTarget} Target */
const clamp = T.MathUtils.clamp;
const vec = () => new T.Vector3();

// Stabilize a world point until the pilot pans or reaches an aircraft-relative stop.
/** @param {(x:number,z:number)=>number} height
 * @param {(camera:T.PerspectiveCamera,ground:T.Vector3|null,mission:MissionTarget|null)=>Target|null} [pick] */
export function createTV(height, pick) {
    const origin = vec(),
        focus = vec(),
        direction = vec(),
        ray = vec(),
        up = new T.Vector3(0, 1, 0),
        right = vec(),
        local = vec(),
        inverse = new T.Quaternion();
    let anchored = false,
        active = false,
        limited = false,
        nearLimit = false;
    /** @type {Target|null} */ let lock = null;
    let zoom = 1;
    let dx = 0,
        dy = 0;
    /** @param {T.Vector3} point */
    const tooFar = (point) =>
        origin.distanceToSquared(point) >= TV_LOCK_RANGE ** 2;
    function cancel() {
        if (lock) focus.copy(lock.position);
        dx = dy = 0;
        lock = null;
        anchored = true;
    }
    function reset() {
        lock = null;
        active = anchored = limited = nearLimit = false;
        zoom = 1;
        dx = dy = 0;
    }
    /** @param {number} x @param {number} y */
    function pan(x, y) {
        if (!active || lock) return;
        x /= zoom;
        y /= zoom;
        // Preserve fast swipes between frames without letting the camera
        // continue to travel indefinitely after the pointer has stopped.
        dx = clamp((x * dx < 0 ? 0 : dx) + x, -0.55, 0.55);
        dy = clamp((y * dy < 0 ? 0 : dy) + y, -0.55, 0.55);
    }
    /** @param {T.PerspectiveCamera} camera @param {T.Object3D} airplane @param {number} dt */
    function update(camera, airplane, dt) {
        origin.copy(airplane.position);
        const q = airplane.quaternion;
        const eye = camera.position
            .set(11, 0, 0)
            .applyQuaternion(q)
            .add(airplane.position);
        if (!active) {
            active = true;
            direction.set(1, -0.38, 0).normalize().applyQuaternion(q);
        }
        const invalid =
            !!lock && (lock.damage === lock.max || tooFar(lock.position));
        if (lock) {
            if (invalid) cancel();
            else focus.copy(lock.position).y += lock.top * 0.55;
        }
        if (anchored) direction.subVectors(focus, eye).normalize();
        if ((dx || dy) && dt > 0) {
            const step = Math.min(1, (2.5 * dt) / Math.hypot(dx, dy));
            right.crossVectors(direction, up).normalize();
            direction
                .addScaledVector(right, dx * step)
                .addScaledVector(ray.crossVectors(right, direction), -dy * step)
                .normalize();
            anchored = false;
            dx *= 1 - step;
            dy *= 1 - step;
        }
        local.copy(direction).applyQuaternion(inverse.copy(q).invert());
        const a = Math.atan2(local.z, local.x),
            b = Math.asin(clamp(local.y, -1, 1));
        const h = clamp(a, -1.34, 1.34),
            v = clamp(b, -1.45, 0.42);
        nearLimit = Math.abs(a) > 1.21 || b < -1.32 || b > 0.33;
        limited = h !== a || v !== b;
        const lost = invalid || (limited && !!lock);
        if (limited) {
            if (h !== a) dx = 0;
            if (v !== b) dy = 0;
            direction
                .set(
                    Math.cos(v) * Math.cos(h),
                    Math.sin(v),
                    Math.cos(v) * Math.sin(h)
                )
                .applyQuaternion(q);
            lock = null;
            anchored = false;
        }
        if (!anchored && direction.y < 0) {
            let lo = 0,
                hi = 0;
            for (
                let d = 5;
                lo < TV_VIEW_RANGE;
                d = Math.min(TV_VIEW_RANGE, d * 1.24)
            ) {
                ray.copy(eye).addScaledVector(direction, d);
                if (ray.y <= height(ray.x, ray.z)) {
                    hi = d;
                    break;
                }
                lo = d;
            }
            if (hi) {
                for (let i = 0; i < 15; i++) {
                    const mid = (lo + hi) / 2;
                    ray.copy(eye).addScaledVector(direction, mid);
                    if (ray.y <= height(ray.x, ray.z)) hi = mid;
                    else lo = mid;
                }
                focus.copy(eye).addScaledVector(direction, hi);
                anchored = true;
            }
        }
        camera.up.copy(up);
        camera.lookAt(ray.copy(eye).add(direction));
        // Magnify about the reticle without changing the stabilized world point.
        camera.fov =
            2 *
            T.MathUtils.radToDeg(
                Math.atan(Math.tan(T.MathUtils.degToRad(13.5)) / zoom)
            );
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        camera.userData.flightMode = 'maverick';
        return lost;
    }
    // The cockpit's 10 cm near plane leaves metres of depth uncertainty
    // between distant walls. Use the clear space below the TV camera for
    // precision, keeping the near plane well short of the point in view.
    // Scope both overrides to this draw so picking and other views stay intact.
    /** @param {Pick<T.WebGLRenderer, 'render'>} renderer
     * @param {T.Scene} scene @param {T.PerspectiveCamera} camera */
    function render(renderer, scene, camera) {
        const { x, y, z } = camera.position;
        const clearance = y - height(x, z);
        const near = camera.near;
        const fog = scene.fog instanceof T.FogExp2 ? scene.fog : null;
        const density = fog?.density;
        camera.near = Math.max(
            near,
            Math.min(
                1000,
                clearance * 0.25,
                anchored ? camera.position.distanceTo(focus) * 0.1 : Infinity
            )
        );
        camera.updateProjectionMatrix();
        if (fog) fog.density = 0.000026;
        try {
            renderer.render(scene, camera);
        } finally {
            if (fog && density !== undefined) fog.density = density;
            camera.near = near;
            camera.updateProjectionMatrix();
        }
    }
    /** @param {T.PerspectiveCamera} camera @param {MissionTarget[]} targets */
    function select(camera, targets) {
        if (!active || limited) return null;
        let best = 0.093;
        /** @type {MissionTarget|null} */ let candidate = null;
        for (const t of targets) {
            if (t.damage === t.max) continue;
            ray.copy(t.position);
            ray.y += t.top * 0.5;
            ray.project(camera);
            if (Math.abs(ray.z) > 1) continue;
            const score = Math.hypot(ray.x * camera.aspect, ray.y);
            if (score < best) {
                best = score;
                candidate = t;
            }
        }
        lock = pick
            ? pick(camera, anchored ? focus : null, candidate)
            : candidate;
        if (lock && tooFar(lock.position)) lock = null;
        if (lock) {
            anchored = true;
            dx = dy = 0;
            focus.copy(lock.position).y += lock.top * 0.55;
        }
        return lock;
    }
    return {
        get lock() {
            return lock;
        },
        get zoom() {
            return zoom;
        },
        /** @param {number} step */
        magnify(step) {
            zoom = clamp(zoom * (step > 0 ? 2 : 0.5), 1, 8);
        },
        get focus() {
            return anchored ? focus : null;
        },
        get status() {
            return limited
                ? 'GIMBAL LIMIT'
                : nearLimit
                  ? 'NEAR LIMIT'
                  : !anchored
                    ? 'NO GROUND'
                    : lock
                      ? 'LOCKED'
                      : tooFar(focus)
                        ? 'OUT OF RANGE'
                        : 'GROUND HOLD';
        },
        reset,
        cancel,
        pan,
        update,
        render,
        select
    };
}

/** Mount the same soft, view-dependent glow used by the jets at the nozzle.
 * @param {T.Mesh} model */
export function addMaverickPlume(model) {
    const flame = new T.Group();
    flame.name = 'Maverick exhaust';
    flame.position.x = -1.214;
    model.add(flame);
    const animate = createJetAfterburner(flame, undefined, 0.275);
    return (/** @type {number} */ age) => animate(age > 0, age === 0, age);
}

// Arcade flight animation between the visible store and the selected prop.
/** @param {T.Scene} scene @param {T.Object3D} airplane @param {(target:Target,p:T.Vector3)=>void} onArrival
 * @param {(side:number)=>void} [onLaunch] */
export function createMavericks(scene, airplane, onArrival, onLaunch) {
    const template = maverickModel();
    /** @type {T.Mesh[]} */ const mounts = [];
    /** @typedef {{mesh:T.Mesh,plume:ReturnType<typeof addMaverickPlume>,trail:T.Line,history:Float64Array,target:Target|null,start:T.Vector3,forward:T.Vector3,age:number,duration:number,velocity:T.Vector3,id:string}} Flight */
    /** @type {Flight[]} */ const flights = [];
    const rails = new T.Group();
    airplane.add(rails);
    const railGeo = new T.BoxGeometry(2.1, 0.14, 0.8);
    const railPaint = new T.MeshStandardMaterial({ color: 0x757b73 });
    for (const side of [-1, 1]) {
        const rail = new T.Mesh(railGeo, railPaint);
        rail.position.set(0.03, 0.43, side * 2.35);
        rails.add(rail);
    }
    for (const offset of [-0.38, 0.38, 0])
        for (const side of [-1, 1]) {
            const mesh = template.clone();
            mesh.position.set(
                0.25,
                offset === 0 ? -0.19 : 0.14,
                side * (2.35 + offset)
            );
            rails.add(mesh);
            mounts.push(mesh);
        }
    const axis = new T.Vector3(1, 0, 0);
    // Let the thin wake fade behind the glow instead of drawing a solid line.
    const fade = new T.BufferAttribute(new Float32Array(24 * 4), 4);
    for (let i = 0; i < fade.count; i++)
        fade.setXYZW(i, 1, 1, 1, (i / (fade.count - 1)) ** 1.5);
    const wake = new T.LineBasicMaterial({
        color: 0xfff8eb,
        vertexColors: true,
        transparent: true,
        opacity: 0.38,
        depthWrite: false
    });
    for (let i = 0; i < 6; i++) {
        const mesh = template.clone();
        const trail = new T.Line(
            new T.BufferGeometry()
                .setAttribute(
                    'position',
                    new T.BufferAttribute(new Float32Array(24 * 3), 3)
                )
                .setAttribute('color', fade),
            wake
        );
        trail.frustumCulled = false;
        scene.add(mesh, trail);
        flights.push({
            mesh,
            plume: addMaverickPlume(mesh),
            trail,
            history: new Float64Array(24 * 3),
            target: null,
            start: vec(),
            forward: vec(),
            velocity: vec(),
            id: '',
            age: 0,
            duration: 0
        });
    }
    let count = 0,
        capacity = 0,
        reload = 0;
    /** @type {Flight|null} */ let last = null;
    let serial = 0;
    const preview = vec();
    const impact = vec();
    const view = createFollowView();
    let linger = 0;
    function reset(n = capacity) {
        linger = 0;
        view.reset();
        capacity = count = n;
        reload = 0;
        last = null;
        for (const f of flights) {
            f.target = null;
            f.mesh.visible = f.trail.visible = false;
        }
        rails.visible = !!n;
    }
    /** @param {boolean} hide */
    function render(hide) {
        rails.visible = capacity > 0 && !hide;
        mounts.forEach(
            (m, i) => (m.visible = i < capacity && i >= capacity - count)
        );
    }
    // The wake follows a pooled projectile. Repack from unrounded
    // history so crossing a render cell never shifts an older point.
    /** @param {Flight} f @param {T.Vector3} point @param {boolean} restart */
    function sampleWake(f, point, restart) {
        const { trail, history } = f;
        const positions = trail.geometry.attributes.position;
        const origin = setAnchor(trail.position, point);
        if (restart) {
            for (let i = 0; i < history.length; i += 3)
                point.toArray(history, i);
        } else {
            history.copyWithin(0, 3);
            point.toArray(history, history.length - 3);
        }
        for (let i = 0; i < positions.count; i++) {
            const start = i * 3;
            positions.setXYZ(
                i,
                history[start] - origin.x,
                history[start + 1] - origin.y,
                history[start + 2] - origin.z
            );
        }
        positions.needsUpdate = true;
    }
    /** @param {Target} t */
    function launch(t) {
        const f = flights.find((p) => !p.target);
        if (!count || !f || !t) return false;
        const mount = mounts[capacity - count];
        mount.getWorldPosition(f.start);
        f.age = 0;
        f.plume(0);
        f.target = t;
        f.duration = clamp(f.start.distanceTo(t.position) / 310, 2.1, 8);
        f.forward.copy(axis).applyQuaternion(airplane.quaternion);
        f.mesh.position.copy(f.start);
        f.id = 'missile' + ++serial;
        // A follow request can precede the first simulation step.
        pointAt(f.velocity, f, t, 1 / 60)
            .sub(f.start)
            .multiplyScalar(60);
        f.trail.visible = f.mesh.visible = true;
        sampleWake(f, f.start, true);
        last = f;
        linger = 0;
        view.reset();
        if (!--count) reload = 30;
        onLaunch?.(Math.sign(mount.position.z));
        return true;
    }
    const next = vec(),
        dir = vec();
    /** @param {T.Vector3} out @param {Flight} f @param {Target} t @param {number} age */
    function pointAt(out, f, t, age) {
        const u = Math.min(1, age / f.duration);
        const arc = Math.sin(Math.PI * u);
        out.lerpVectors(f.start, t.position, u).addScaledVector(
            f.forward,
            arc * 45
        );
        out.y += arc * 22 + t.top * u * 0.38;
        return out;
    }
    /** @param {number} dt */
    function step(dt) {
        linger = Math.max(0, linger - dt);
        if (reload > 0) {
            reload -= dt;
            if (reload < 1e-8) {
                reload = 0;
                count = capacity;
            }
        }
        for (const f of flights) {
            const t = f.target;
            if (!t) continue;
            f.age += dt;
            f.plume(f.age);
            pointAt(next, f, t, f.age);
            dir.subVectors(next, f.mesh.position);
            if (dt > 0) f.velocity.copy(dir).divideScalar(dt);
            dir.normalize();
            f.mesh.quaternion.setFromUnitVectors(axis, dir);
            f.mesh.position.copy(next);
            sampleWake(f, next, false);
            if (f.age >= f.duration || t.damage === t.max) {
                f.target = null;
                f.mesh.visible = f.trail.visible = false;
                if (f.age >= f.duration && t.damage < t.max) {
                    if (f === last) {
                        impact.copy(next);
                        linger = IMPACT_HOLD;
                    }
                    onArrival(t, next.clone());
                }
            }
        }
    }
    // The camera orbits this point. Scenery must stay centered on it even
    // when the camera pulls back or the missile mesh disappears on impact.
    const followPosition = () =>
        last?.target ? last.mesh.position : linger > 0 ? impact : null;
    /** @param {T.PerspectiveCamera} camera */
    function follow(camera) {
        const center = followPosition();
        if (!last || !center) return false;
        // Pull back for the blast, preserving the pilot's orbit angle.
        const remaining = last.target ? last.duration - last.age : 0;
        dir.copy(axis).applyQuaternion(last.mesh.quaternion);
        view.aim(camera, center, dir, remaining);
        return true;
    }
    reset();
    return {
        /** @param {number} left @param {number} timer */
        restoreStores(left, timer) {
            if (
                !Number.isInteger(left) ||
                left < 0 ||
                left > capacity ||
                !Number.isFinite(timer) ||
                timer < 0 ||
                timer > 30 ||
                Boolean(timer) !== (capacity > 0 && left === 0)
            )
                return;
            count = left;
            reload = timer;
        },
        /** @param {import('../scenery/collisionPages.js').Actor[]} actors */
        appendContacts(actors) {
            for (const f of flights) {
                if (!f.target) continue;
                const { x, z } = f.mesh.position;
                actors.push({
                    id: f.id,
                    x,
                    z,
                    vx: f.velocity.x,
                    vz: f.velocity.z
                });
            }
        },
        get followVelocity() {
            return last?.target ? last.velocity : null;
        },
        get followPreview() {
            if (!last?.target) return null;
            // Only the latest launch is selectable. Forecast along the same
            // arc, stopping at impact or one local sector ahead.
            pointAt(preview, last, last.target, last.age + 1.5);
            const p = last.mesh.position;
            return preview.sub(p).clampLength(0, 2000).add(p);
        },
        get count() {
            return count;
        },
        get reload() {
            return reload;
        },
        orbit: view.orbit,
        get followPosition() {
            return followPosition();
        },
        get canFollow() {
            return followPosition() !== null;
        },
        get flying() {
            return !!last?.target;
        },
        reset,
        render,
        step,
        launch,
        follow
    };
}
