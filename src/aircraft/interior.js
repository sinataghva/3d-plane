import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { aircraftCapabilities } from './capabilities.js';
import { disposeModel } from './modelResources.js';
import { displaySurface, missionDisplays } from './cockpitDisplays.js';
import { isEditableTarget } from '../flight/input.js';

/** @typedef {import('../flight/physics.js').PlaneState} Flight */
/** @typedef {import('../flight/input.js').KeyboardState} Controls */
const up = new T.Vector3(0, 1, 0);
const forward = new T.Quaternion().setFromAxisAngle(up, -Math.PI / 2);
const clamp = T.MathUtils.clamp;

/** @param {HTMLCanvasElement} canvas @param {(x:number,y:number)=>boolean} onTap */
function freeLook(canvas, onTap) {
    const abort = new AbortController();
    const options = { signal: abort.signal, capture: true };
    let travel = 0;
    let yaw = 0,
        pitch = 0,
        enabled = false,
        held = -1,
        x = 0,
        y = 0,
        down = 0,
        tap = 0;
    const reset = () => {
        yaw = pitch = tap = 0;
    };
    const available = () =>
        enabled &&
        !document.querySelector(
            'dialog[open], body.crash-view, body.photo-mode'
        );
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (!available() || held !== -1 || e.button !== 0) return;
            e.stopImmediatePropagation();
            canvas.setPointerCapture(e.pointerId);
            held = e.pointerId;
            x = e.clientX;
            y = e.clientY;
            travel = 0;
            down = e.timeStamp;
        },
        options
    );
    canvas.addEventListener(
        'pointermove',
        (e) => {
            if (e.pointerId !== held || !available()) return;
            travel += Math.hypot(e.clientX - x, e.clientY - y);
            const k = 1.6 / Math.max(300, canvas.clientHeight);
            yaw = clamp(yaw + (e.clientX - x) * k, -1.23, 1.23);
            pitch = clamp(pitch + (e.clientY - y) * k, -0.87, 0.69);
            x = e.clientX;
            y = e.clientY;
        },
        options
    );
    canvas.addEventListener(
        'pointerup',
        (e) => {
            if (held !== e.pointerId) return;
            if (travel < 5 && e.timeStamp - down < 240 && available()) {
                if (onTap(e.clientX, e.clientY)) tap = 0;
                else if (tap && e.timeStamp - tap < 350) reset();
                else tap = e.timeStamp;
            }
            held = -1;
        },
        options
    );
    canvas.addEventListener(
        'lostpointercapture',
        (e) => {
            if (held === e.pointerId) held = -1;
        },
        options
    );
    window.addEventListener(
        'keydown',
        (e) => {
            if (
                e.key === 'Home' &&
                available() &&
                !isEditableTarget(e.target)
            ) {
                e.preventDefault();
                reset();
            }
        },
        options
    );
    return {
        reset,
        dispose: () => abort.abort(),
        set active(/** @type {boolean} */ on) {
            if (!on) {
                held = -1;
                reset();
            }
            enabled = on;
        },
        /** @param {T.PerspectiveCamera} camera @param {number} downAngle */
        apply(camera, downAngle) {
            camera.rotateY(yaw);
            camera.rotateX(pitch - downAngle);
        }
    };
}

/** @param {T.Group} model @param {string} tier */
function rig(model, tier) {
    const refresh = /** @type {ReturnType<typeof displaySurface>[]} */ ([]);
    const paint = /** @type {Set<T.MeshStandardMaterial>} */ (new Set());
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const kind = o.userData.surface;
        if (kind === 'Paint') {
            paint.add(o.material);
            o.material.side = T.DoubleSide;
        } else if (kind === 'Glass') {
            o.material = new T.MeshStandardMaterial({
                color: 0xb1e5de,
                roughness: 0.19,
                metalness: 0.63,
                transparent: true,
                opacity: 0.155,
                depthWrite: false,
                side: T.DoubleSide
            });
            o.renderOrder = 10;
        } else refresh.push(displaySurface(o, tier));
    });
    const stick = model.getObjectByName('Stick'),
        throttle = model.getObjectByName('Throttle');
    const left = model.getObjectByName('PedalL'),
        right = model.getObjectByName('PedalR');
    const day = new T.Color(0x080a0c);
    const dusk = new T.Color(0x160f0c);
    const night = new T.Color(0x26170f);
    let light = -1;
    return {
        model,
        /** @param {Flight} s @param {Controls} keys @param {HTMLCanvasElement|null} picture @param {number} hour */
        update(s, keys, picture, hour) {
            if (stick) {
                stick.rotation.z =
                    -clamp(
                        +keys.arrowRight - +keys.arrowLeft + keys.stickRoll,
                        -1,
                        1
                    ) * 0.26;
                stick.rotation.x =
                    clamp(
                        +keys.arrowUp - +keys.arrowDown - keys.stickPitch,
                        -1,
                        1
                    ) * 0.25;
            }
            if (throttle)
                throttle.rotation.x = 0.38 - clamp(s.thrust, 0, 1.1) * 0.79;
            const r =
                clamp(+keys.d - +keys.a + (keys.stickRudder || 0), -1, 1) *
                0.045;
            if (left) left.position.z = r;
            if (right) right.position.z = -r;
            const dim = T.MathUtils.smoothstep(hour, 1.35, 2);
            if (light !== hour) {
                light = hour;
                const dark = T.MathUtils.smoothstep(hour, 2, 3);
                for (const material of paint)
                    material.emissive
                        .copy(day)
                        .lerp(dusk, dim)
                        .lerp(night, dark);
            }
            const now = performance.now();
            for (const draw of refresh) draw(s, picture, now, dim);
        }
    };
}

/** Only the current seat is submitted, and only for the main flight camera.
 * @param {T.Scene} scene @param {T.PerspectiveCamera} camera @param {HTMLCanvasElement} canvas
 */
export function createInterior(scene, camera, canvas) {
    let current = /** @type {Flight|undefined} */ (undefined);
    const look = freeLook(canvas, (x, y) => {
        const tools = current && missionDisplays.get(current);
        if (!tools || !active) return false;
        const panel = active.model.getObjectByName('Dials');
        if (!panel) return false;
        const rect = canvas.getBoundingClientRect();
        const point = new T.Vector2(
            (2 * (x - rect.left)) / rect.width - 1,
            1 - (2 * (y - rect.top)) / rect.height
        );
        const ray = new T.Raycaster();
        ray.setFromCamera(point, camera);
        panel.updateWorldMatrix(true, false);
        const uv = ray.intersectObject(panel, false)[0]?.uv;
        if (!uv) return false;
        // The glTF UVs address the original 6×6 dial atlas before cropping.
        const index = Math.floor(uv.x * 6) + Math.floor(uv.y * 6) * 6;
        return tools.tap(String(panel.userData.tiles).split(',')[index]);
    });
    const cache = /** @type {Map<string,ReturnType<typeof rig>|undefined>} */ (
        new Map()
    );
    const tasks = /** @type {Map<string,Promise<void>>} */ (new Map());
    const overlay = document.getElementById('cockpit-overlay');
    const disabled =
        scene.userData.legacy ||
        new URLSearchParams(location.search).get('models') === 'original';
    let active = /** @type {ReturnType<typeof rig>|undefined} */ (undefined);
    let closed = false;
    let airborne = false,
        lastSpeed = 0,
        bob = 0;
    /** @param {T.Group} model */
    function remove(model) {
        model.removeFromParent();
        disposeModel(model);
    }
    /** @param {Flight} s */
    function prepare(s) {
        const name = s.aircraft && aircraftCapabilities(s.aircraft).model;
        if (!name || disabled || closed) return;
        if (!tasks.has(name)) {
            tasks.set(
                name,
                loadModel(
                    import.meta.env.BASE_URL + 'cockpits/' + name + '.glb'
                )
                    .then(({ scene: model }) => {
                        if (closed) return remove(model);
                        try {
                            cache.set(name, rig(model, scene.userData.tier));
                        } catch (error) {
                            remove(model);
                            throw error;
                        }
                    })
                    .catch((e) => {
                        if (closed) return;
                        // Only a completed failure should expose the original
                        // instruments. An in-flight request has no cache entry.
                        cache.set(name, undefined);
                        console.warn(
                            'Cockpit unavailable, retaining instruments',
                            e
                        );
                    })
            );
        }
        return tasks.get(name);
    }
    return {
        prepare,
        /** @param {Flight} state */
        ready(state) {
            if (disabled || closed || !state.aircraft) return true;
            const name = aircraftCapabilities(state.aircraft).model;
            if (cache.has(name)) return true;
            void prepare(state);
            return false;
        },
        /** @param {boolean} on @param {Flight} state @param {T.Object3D} airframe @param {number} dt */
        position(on, state, airframe, dt) {
            const name =
                state.aircraft && aircraftCapabilities(state.aircraft).model;
            if (on) void prepare(state);
            const next = on && name ? cache.get(name) : undefined;
            if (next !== active) {
                active?.model.removeFromParent();
                active = next;
                look.active = !!next;
                look.reset();
                airborne = state.isAirborne;
                lastSpeed = state.speed;
                bob = 0;
                if (next) {
                    scene.add(next.model);
                    if (overlay) overlay.dataset.interior = name;
                } else if (overlay) delete overlay.dataset.interior;
            }
            current = active ? state : undefined;
            if (!active) return;
            const model = active.model;
            model.visible = false;
            model.position.copy(camera.position);
            model.quaternion.copy(airframe.quaternion).multiply(forward);
            // Compress near geometry about the eye, preserving its angular size.
            // This keeps the external hull below the instrument well without
            // another render pass or changing the world's depth range.
            const scale = name === 'robin' ? 0.74 : name === 'atlas' ? 1 : 0.44;
            model.scale.setScalar(scale);
            if (name === 'robin') model.translateX(0.275 * scale);
            if (airborne && !state.isAirborne) bob = -0.019;
            airborne = state.isAirborne;
            bob = T.MathUtils.damp(
                bob,
                clamp((lastSpeed - state.speed) * 0.27, -0.009, 0.009),
                9,
                dt
            );
            lastSpeed = state.speed;
            camera.quaternion.copy(model.quaternion);
            camera.translateY(bob * scale);
            look.apply(
                camera,
                name === 'robin' || name === 'atlas' ? 0.225 : 0.211
            );
            camera.updateMatrixWorld();
        },
        /** @param {Flight} s @param {Controls} keys @param {HTMLCanvasElement|null} picture */
        render(s, keys, picture) {
            if (!active) {
                scene.userData.draw();
                return;
            }
            active.update(s, keys, picture, scene.userData.hour ?? 0);
            active.model.visible = true;
            try {
                scene.userData.draw();
            } finally {
                active.model.visible = false;
            }
        },
        dispose() {
            closed = true;
            look.dispose();
            for (const entry of cache.values()) if (entry) remove(entry.model);
            cache.clear();
            tasks.clear();
            active = undefined;
        }
    };
}
