import * as THREE from 'three';
import { createWreckage } from '../effects/wreckage.js';
import { aircraftCapabilities } from '../aircraft/capabilities.js';

/** @param {THREE.Scene} scene @param {import('../scenery/geography.js').Geography} world
 * @param {THREE.PerspectiveCamera} camera @param {import('three/addons/controls/OrbitControls.js').OrbitControls} controls
 * @param {HTMLElement} overlay
 * @param {()=>{cycle:()=>void, crashDestination:(id:string)=>string}|null} [getHandoff] */
export function createCrashView(
    scene,
    world,
    camera,
    controls,
    overlay,
    getHandoff
) {
    /** @type {ReturnType<typeof createWreckage>|null} */
    let wreck = null;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const target = new THREE.Vector3();
    const entryPosition = new THREE.Vector3();
    const entryRotation = new THREE.Quaternion();
    let easeIn = false;
    let entryFov = 56;
    const retry = document.getElementById('crash-retry');
    const change = document.getElementById('crash-switch');
    const title = document.getElementById('crash-title');
    const reason = document.getElementById('crash-reason');
    const switchAircraft = () => getHandoff?.()?.cycle();
    change?.addEventListener('click', switchAircraft);
    let manual = false;
    const takeOver = () => {
        if (wreck) manual = true;
    };
    controls.addEventListener('start', takeOver);
    let previous = {
        maxPolarAngle: controls.maxPolarAngle,
        minDistance: controls.minDistance,
        enablePan: controls.enablePan
    };
    function clear() {
        if (!wreck) return;
        wreck.dispose();
        wreck = null;
        overlay.hidden = true;
        document.body.classList.remove('crash-view');
        Object.assign(controls, previous);
        camera.userData.flightMode = '';
    }
    return {
        get event() {
            return wreck?.event ?? null;
        },
        get sound() {
            return wreck?.sound ?? null;
        },
        get model() {
            return wreck?.model;
        },
        get count() {
            return wreck?.root.children.length ?? 0;
        },
        clear,
        /** @param {THREE.Object3D} model @param {import('../flight/physics.js').PlaneState} state
         * @param {ReturnType<import('../flight/impact.js').impactMotion>} motion @param {string} description */
        begin(model, state, motion, description) {
            clear();
            wreck = createWreckage(scene, world, model, state, motion);
            manual = false;
            const mode = camera.userData.flightMode;
            easeIn =
                (mode === 'chase' || mode === 'preview') && !reduced.matches;
            entryFov = camera.fov;
            entryPosition.copy(camera.position);
            entryRotation.copy(camera.quaternion);
            previous = {
                maxPolarAngle: controls.maxPolarAngle,
                minDistance: controls.minDistance,
                enablePan: controls.enablePan
            };
            controls.enablePan = false;
            controls.maxPolarAngle = Math.PI * 0.489;
            controls.minDistance = 5 * wreck.event.scale;
            const key = state.aircraft;
            const next = getHandoff?.()?.crashDestination(key ?? '') ?? '';
            if (retry) retry.hidden = !!next;
            if (change) {
                change.hidden = !next;
                change.textContent = next;
            }
            if (title)
                title.textContent =
                    wreck.event.kind === 'water'
                        ? 'Water impact'
                        : wreck.event.kind === 'building'
                          ? 'Building impact'
                          : wreck.event.severity === 2
                            ? 'Aircraft lost'
                            : 'Crash landing';
            if (reason)
                reason.textContent =
                    aircraftCapabilities(key).role === 'transport'
                        ? 'Returning to flight…'
                        : next
                          ? 'Formation lead down.'
                          : description;
            document.body.classList.add('crash-view');
            overlay.hidden = false;
            window.dispatchEvent(new Event('flight-input-clear'));
        },
        /** @param {number} delta */
        update(delta) {
            if (!wreck) return;
            wreck.model.visible = false;
            wreck.advance(delta);
            const { event, heading } = wreck;
            const { age: t, position, scale: s, source } = event;
            const ease = THREE.MathUtils.smoothstep(t, 0, 2.1);
            const focus = target.copy(position);
            if (source)
                focus.lerp(
                    source,
                    0.63 * THREE.MathUtils.smoothstep(t, 0.12, 2)
                );
            focus.y =
                Math.max(world.height(focus.x, focus.z), focus.y) +
                s * (1.3 + ease);
            if (manual) {
                camera.position.add(focus).sub(controls.target);
                controls.target.copy(focus);
                controls.update();
                return;
            }
            const arc = reduced.matches
                ? 1.12
                : 0.23 +
                  ease * 0.83 +
                  0.24 * THREE.MathUtils.smoothstep(t, 1.8, 5.4);
            const shake = reduced.matches ? 0 : Math.exp(-t * 8) * s;
            const radius = s * (reduced.matches ? 32 : 23 + ease * 9);
            camera.position
                .set(
                    -Math.cos(heading + arc) * radius +
                        shake * Math.sin(t * 74),
                    s * (reduced.matches ? 12 : 8 + ease * 4) +
                        shake * Math.cos(t * 92),
                    Math.sin(heading + arc) * radius
                )
                .add(focus);
            // Keep the first impact frame in the current view. An instant
            // camera cut also compiles newly visible scenery on that frame.
            const blend = easeIn
                ? 1 - THREE.MathUtils.smoothstep(t, 0, 0.5)
                : 0;
            if (blend) camera.position.lerp(entryPosition, blend);
            camera.position.y = Math.max(
                camera.position.y,
                world.height(camera.position.x, camera.position.z) + 2
            );
            const fov = THREE.MathUtils.lerp(56, entryFov, blend);
            if (camera.fov !== fov) {
                camera.fov = fov;
                camera.updateProjectionMatrix();
            }
            camera.up.set(0, 1, 0);
            camera.lookAt(focus);
            if (blend) camera.quaternion.slerp(entryRotation, blend);
            controls.target.copy(focus);
        },
        dispose() {
            clear();
            change?.removeEventListener('click', switchAircraft);
            controls.removeEventListener('start', takeOver);
        }
    };
}
