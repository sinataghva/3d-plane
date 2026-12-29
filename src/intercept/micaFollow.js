import { MathUtils, Vector3 } from 'three';
import { createFollowView, IMPACT_HOLD } from '../range/weaponFollow.js';
import { createMouseLook } from '../range/mouseLook.js';

/** @typedef {import('./types').Shot} Shot */
/** @typedef {import('./types').Wreck} Wreck */
/** @typedef {import('three').PerspectiveCamera} Camera */

const initialOrbit = 0.32;
const splashHold = 1.35;

// Keep the last player's shot by identity. If it arrives before an older
// missile, the camera must stay on this burst instead of jumping backwards.
export function createMicaFollow() {
    const view = createFollowView();
    const center = new Vector3(),
        velocity = new Vector3(),
        direction = new Vector3(),
        preview = new Vector3();
    /** @type {Shot | undefined} */
    let last;
    /** @type {Wreck | undefined} */
    let wreck;
    let age = Infinity,
        newest = -1;
    return {
        reset() {
            last = undefined;
            wreck = undefined;
            newest = -1;
            age = Infinity;
            view.reset();
        },
        orbit: view.orbit,
        /** @param {readonly Shot[]} shots @param {number} dt @param {readonly Wreck[]} [wrecks] */
        step(shots, dt, wrecks) {
            let shot;
            for (let i = shots.length - 1; i >= 0; i--) {
                if (shots[i].shooter === 'P6') {
                    shot = shots[i];
                    break;
                }
            }
            if (shot && shot.id > newest) {
                last = shot;
                newest = shot.id;
                center.copy(shot);
                view.reset();
                // Look across the plume so the body remains readable on release.
                view.orbit(initialOrbit, 0.06);
            }
            if (!last) return;
            wreck =
                last === shot
                    ? undefined
                    : wrecks?.find((w) => w.shotId === newest);
            if (wreck) {
                if (wreck.landed + 1e-7 >= splashHold) {
                    last = undefined;
                    return;
                }
                // Ease across the gap between the burst and the airframe.
                // Keep streaming centred on the falling drone through splash.
                const blend = MathUtils.smoothstep(age, 0, 0.25);
                velocity.copy(center);
                center.lerpVectors(last, wreck, blend);
                if (!age) velocity.setScalar(0);
                else velocity.subVectors(center, velocity).divideScalar(dt);
                age += dt;
                return;
            }
            if (age === 0 || last === shot) {
                velocity.subVectors(last, center).divideScalar(dt);
                center.copy(last);
                const c = Math.cos(last.pitch);
                direction.set(
                    Math.cos(last.yaw) * c,
                    Math.sin(last.pitch),
                    -Math.sin(last.yaw) * c
                );
            }
            if (last === shot) age = 0;
            else {
                if (!age) velocity.setScalar(0);
                age += dt;
                if (age + 1e-7 >= IMPACT_HOLD) last = undefined;
            }
        },
        get position() {
            return last ? center : null;
        },
        get velocity() {
            return velocity;
        },
        get preview() {
            if (!last || age) return null;
            return preview
                .copy(velocity)
                .multiplyScalar(Math.min(last.remaining, 1.5))
                .clampLength(0, 2000)
                .add(center);
        },
        /** @param {Camera} camera */
        aim(camera) {
            if (!last) return;
            if (!wreck) {
                view.aim(camera, center, direction, age ? 0 : last.remaining);
                return;
            }
            // Arc toward the nearer side of the original flight path, clear
            // of the smoke. Never inherit the wreck's roll or spin.
            const blend = MathUtils.smoothstep(wreck.age, 0.05, 2);
            const angle = wreck.heading - last.yaw + initialOrbit;
            const side = Math.sin(angle) < 0 ? -1 : 1;
            const yaw = -last.yaw + blend * side * Math.asin(Math.cos(angle));
            const pitch = MathUtils.lerp(last.pitch, -0.31, blend);
            const c = Math.cos(pitch);
            direction.set(
                c * Math.cos(yaw),
                Math.sin(pitch),
                c * Math.sin(yaw)
            );
            view.aim(camera, center, direction, 0);
            // Pull back to frame spray or dust on the final approach. A
            // low hit already has a wide view, so skip the second move.
            const height = wreck.clearance;
            const approach =
                MathUtils.smoothstep(
                    wreck.origin.y - wreck.y + height,
                    180,
                    320
                ) *
                (1 - MathUtils.smoothstep(height, 0, 180));
            const range = MathUtils.lerp(15.75, 26, approach);
            // Dolly along the impact view's ray to preserve orbit and roll.
            const start = camera.position.distanceTo(center);
            camera.position.lerp(center, blend * (1 - range / start));
        }
    };
}

/** @param {HTMLCanvasElement} canvas @param {HTMLElement} button */
export function bindMicaFollow(canvas, button) {
    const track = createMicaFollow();
    const events = new AbortController();
    const { signal } = events;
    let key = false,
        pointer = -1,
        drag = -1,
        x = 0,
        y = 0;
    const active = () => (key || pointer >= 0) && !!track.position;
    const mouse = createMouseLook(canvas, signal, () => {});
    function release() {
        key = false;
        pointer = drag = -1;
        mouse.update(false);
    }
    window.addEventListener(
        'keyup',
        (e) => {
            if (e.code === 'KeyU') {
                key = false;
                mouse.update(false);
            }
        },
        { signal }
    );
    button.addEventListener(
        'pointerdown',
        (e) => {
            if (pointer >= 0 || e.button !== 0) return;
            e.preventDefault();
            button.setPointerCapture(e.pointerId);
            pointer = e.pointerId;
        },
        { signal }
    );
    button.addEventListener('contextmenu', (e) => e.preventDefault(), {
        signal
    });
    /** @param {PointerEvent} event */
    function lift(event) {
        if (pointer === event.pointerId) pointer = -1;
        if (drag === event.pointerId) drag = -1;
    }
    window.addEventListener('pointerup', lift, { signal });
    window.addEventListener('pointercancel', lift, { signal });
    window.addEventListener('lostpointercapture', lift, { signal });
    window.addEventListener(
        'mousemove',
        (e) => {
            if (active() && mouse.panning)
                track.orbit(e.movementX * 0.006, e.movementY * 0.005);
        },
        { signal }
    );
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (!active() || e.pointerType !== 'touch' || drag >= 0) return;
            drag = e.pointerId;
            canvas.setPointerCapture(drag);
            x = e.clientX;
            y = e.clientY;
        },
        { signal }
    );
    canvas.addEventListener(
        'pointermove',
        (e) => {
            if (drag !== e.pointerId || !active()) return;
            track.orbit((e.clientX - x) * 0.006, (e.clientY - y) * 0.005);
            x = e.clientX;
            y = e.clientY;
        },
        { signal }
    );
    // Restore the pilot camera before its next update, including orbit zoom
    // and chase smoothing. The temporary viewpoint never drives the seeker.
    const pilot = new Vector3();
    let saved = false;
    /** @type {string} */
    let mode;
    return {
        track,
        release,
        active,
        hold() {
            key = true;
            mouse.update(active());
        },
        /** @param {Camera} camera */
        restore(camera) {
            if (!saved) return;
            saved = false;
            if (camera.userData.flightMode !== 'follow') return;
            camera.position.copy(pilot);
            camera.userData.flightMode = mode;
        },
        /** @param {Camera} camera */
        render(camera) {
            const available = !!track.position;
            if (button.hidden === available) button.hidden = !available;
            if (!active()) return;
            saved = true;
            pilot.copy(camera.position);
            mode = camera.userData.flightMode;
            mouse.update(key);
            track.aim(camera);
        },
        /** @param {readonly Shot[]} shots @param {number} dt @param {readonly Wreck[]} [wrecks] */
        step(shots, dt, wrecks) {
            const wasAvailable = !!track.position;
            track.step(shots, dt, wrecks);
            if (wasAvailable && !track.position) release();
        },
        dispose() {
            events.abort();
        }
    };
}
