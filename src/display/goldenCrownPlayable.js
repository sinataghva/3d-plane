import * as THREE from 'three';
import { createUnattendedFlight } from '../flight/unattendedFlight.js';
import { isEditableTarget } from '../flight/input.js';
import './goldenCrownPlayable.css';
/** @param {{display:ReturnType<import('./goldenCrownDisplay.js').createGoldenCrownDisplay>, planeState:import('../flight/physics.js').PlaneState, world:import('../scenery/geography.js').Geography, camera:THREE.PerspectiveCamera, keyboard:import('../flight/input.js').KeyboardState, paused:()=>boolean, onEnter:()=>void}} options */
export function createGoldenCrownPlayable({
    display,
    planeState,
    world,
    camera,
    keyboard,
    paused,
    onEnter
}) {
    const paris = planeState.aircraft === 'rafale';
    const back = paris ? 'Return to Rafale' : 'Return to F-4';
    const button = document.createElement('button');
    button.id = 'golden-crown-fly';
    button.textContent = paris
        ? 'Fly Patrouille de France'
        : 'Fly Golden Crown';
    const crest = document.createElement('img');
    crest.src =
        import.meta.env.BASE_URL +
        (paris
            ? 'textures/paris/patrouille.png'
            : 'textures/golden-crown/team-crest.svg');
    crest.alt = '';
    crest.width = 23;
    crest.height = 28;
    button.prepend(crest);
    button.title = button.textContent + ' (F)';
    button.setAttribute('aria-keyshortcuts', 'F');
    document.body.append(button);
    const returnButton = document.createElement('button');
    returnButton.id = 'golden-crown-return';
    returnButton.textContent = back;
    const serviceEmblem = document.createElement('img');
    serviceEmblem.src =
        import.meta.env.BASE_URL +
        (paris
            ? 'textures/air-forces/french-air-force.svg'
            : 'textures/golden-crown/iiaf-emblem.svg');
    serviceEmblem.alt = '';
    serviceEmblem.width = paris ? 38 : 23;
    serviceEmblem.height = 28;
    returnButton.prepend(serviceEmblem);
    returnButton.setAttribute('aria-label', back);
    returnButton.title = back + ' (F)';
    returnButton.setAttribute('aria-keyshortcuts', 'F');
    returnButton.hidden = true;
    document.body.append(returnButton);
    const toast = document.createElement('output');
    toast.id = 'golden-crown-toast';
    toast.setAttribute('role', 'status');
    toast.hidden = true;
    document.body.append(toast);
    let toastTimer = 0;
    let pendingStatus = '',
        shownStatus = '',
        statusSince = 0;
    function notify(/** @type {string} */ text) {
        clearTimeout(toastTimer);
        toast.textContent = text;
        toast.hidden = false;
        toastTimer = window.setTimeout(() => {
            toast.hidden = true;
        }, 4000);
    }
    const proxy = new THREE.Group();
    proxy.pivot = display.jets[0].jet.pivot?.clone() ?? null;
    proxy.userData = {
        jet: true,
        chaseDistance: paris ? 149 : 100,
        chaseHeight: paris ? 36 : 8,
        cockpitPosition: paris ? [2.36, 2.14] : [5.4, 2.5]
    };
    const flight = { ...display.pilot.flight };
    let hold = createUnattendedFlight(planeState, world);
    const throttle = /** @type {HTMLInputElement|null} */ (
        document.getElementById('touch-throttle')
    );
    const throttleText = document.querySelector('.touch-throttle')?.firstChild;
    const oldThrottleText = throttleText?.textContent;
    const oldThrottleRange = [throttle?.min || '0', throttle?.max || '100'];
    function changeThrottle(/** @type {Event} */ e) {
        if (display.pilot.mode !== 'player' || !throttle) return;
        e.stopImmediatePropagation();
        if (!paused()) display.pilot.setThrottle(Number(throttle.value) / 100);
    }
    throttle?.addEventListener('input', changeThrottle, true);
    const touchAction = document.querySelector('[data-key="space"]');
    const savedTouch = {
        text: touchAction?.textContent || '',
        label: touchAction?.getAttribute('aria-label') || ''
    };
    function clear() {
        window.dispatchEvent(new Event('flight-input-clear'));
        keyboard.bombPresses = 0;
        keyboard.formationPresses = 0;
        camera.userData.flightMode = '';
    }
    function enter() {
        if (paused() || display.pilot.mode === 'player') return;
        onEnter();
        hold = createUnattendedFlight(planeState, world);
        clear();
        display.takeControl();
        if (paris) touchAction?.removeAttribute('hidden');
        returnButton.hidden = false;
        pendingStatus = shownStatus = '';
        button.hidden = true;
        document.body.classList.add('golden-crown-playing');
        if (throttleText) throttleText.textContent = 'Speed ';
        throttle?.setAttribute('aria-label', 'Formation speed');
        if (throttle) {
            throttle.min = '0';
            throttle.max = '100';
        }
        refresh();
    }
    function exit() {
        if (display.pilot.mode !== 'player') return;
        display.release();
        display.jets[0].jet.visible = true;
        if (paris) touchAction?.setAttribute('hidden', '');
        returnButton.hidden = true;
        clearTimeout(toastTimer);
        toast.hidden = true;
        button.hidden = false;
        document.body.classList.remove('golden-crown-playing');
        if (throttleText)
            throttleText.textContent = oldThrottleText || 'Thrust ';
        throttle?.setAttribute('aria-label', 'Thrust percent');
        if (throttle) [throttle.min, throttle.max] = oldThrottleRange;
        if (touchAction) {
            if (paris && touchAction instanceof HTMLButtonElement)
                touchAction.disabled = false;
            touchAction.textContent = savedTouch.text;
            touchAction.setAttribute('aria-label', savedTouch.label);
            touchAction.removeAttribute('title');
        }
        clear();
    }
    button.onclick = enter;
    returnButton.onclick = exit;
    // The shared aircraft action counter captures distinct presses and taps.
    // Gear shortcuts bound to the F-4 must not modify it during possession.
    function keys(/** @type {KeyboardEvent} */ e) {
        if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey)
            return;
        if (
            e.key.toLowerCase() === 'f' &&
            !e.repeat &&
            !paused() &&
            !document.querySelector('dialog[open], #scenery-loading')
        ) {
            e.preventDefault();
            if (display.pilot.mode === 'player') exit();
            else enter();
        }
        if (display.pilot.mode === 'player' && e.key.toLowerCase() === 'g') {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }
    window.addEventListener('keydown', keys, true);
    function refresh() {
        if (display.pilot.mode !== 'player') return;
        display.root.updateMatrixWorld(true);
        display.root.localToWorld(
            proxy.position.copy(display.jets[0].jet.position)
        );
        display.jets[0].jet.getWorldQuaternion(proxy.quaternion);
        Object.assign(flight, display.pilot.flight, {
            position: { ...proxy.position },
            attitude: {
                x: proxy.quaternion.x,
                y: proxy.quaternion.y,
                z: proxy.quaternion.z,
                w: proxy.quaternion.w
            }
        });
        const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(
            proxy.quaternion
        );
        flight.yawAngle = Math.atan2(-forward.z, forward.x);
        if (throttle)
            throttle.value = String(
                ((display.pilot.diagnostics.speedTarget - 55) / 185) * 100
            );
        const speedOutput = document.getElementById('touch-thrust-value');
        if (speedOutput)
            speedOutput.textContent = `${Math.round(display.pilot.diagnostics.speedTarget * 3.6)} km/h`;
        const label = display.pilot.status;
        if (paris) {
            const opening = display.pilot.diagnostics.formationBlend;
            proxy.userData.chaseDistance = 149 + 195 * opening;
            proxy.userData.chaseHeight = 36 + 45 * opening;
        }
        const compact = paris
            ? label === 'Regrouping'
                ? 'Regrouping'
                : 'Éclatement'
            : label.startsWith('Queue another roll')
              ? 'Queue roll'
              : /^(Release solos|Opposed rolls)$/.test(label)
                ? label
                : 'Maneuver';
        const now = performance.now();
        if (pendingStatus !== label) {
            pendingStatus = label;
            statusSince = now;
        }
        if (shownStatus !== label && now - statusSince > 300) {
            shownStatus = label;
            notify(
                label === 'Release solos'
                    ? 'Formation ready · release solos with Space'
                    : label === 'Opposed rolls'
                      ? 'Press Space for one opposed roll'
                      : label.startsWith('Queue another roll')
                        ? `${label} · press Space to queue another`
                        : label
            );
        }
        if (touchAction) {
            if (paris && touchAction instanceof HTMLButtonElement)
                touchAction.disabled = label !== 'Éclatement · Space';
            touchAction.textContent = compact;
            touchAction.setAttribute('title', label);
            touchAction.setAttribute('aria-label', 'Formation maneuver');
        }
    }
    return {
        enter,
        exit,
        refresh,
        proxy,
        flight,
        get active() {
            return display.pilot.mode === 'player';
        },
        /** @param {number} dt */
        advanceF4(dt) {
            hold.update(dt);
        },
        consumeCommands() {
            if (display.pilot.mode !== 'player') return;
            const count =
                (paris ? keyboard.formationPresses : keyboard.bombPresses) || 0;
            keyboard.formationPresses = 0;
            keyboard.bombPresses = 0;
            if (!paused())
                for (let i = 0; i < count; i++) {
                    if (!display.pilot.command()) {
                        const reason = display.pilot.status;
                        shownStatus = pendingStatus = reason;
                        statusSince = performance.now();
                        notify(
                            reason === 'Hold level'
                                ? 'Level the aircraft before starting the maneuver'
                                : reason === 'Gain altitude'
                                  ? 'Climb higher before starting the maneuver'
                                  : reason === 'Hold 288–612 km/h'
                                    ? 'Adjust speed to 288–612 km/h before the maneuver'
                                    : reason.startsWith('Regrouping')
                                      ? 'Wait for regrouping · hold speed and heading'
                                      : reason.startsWith('Solos')
                                        ? 'Wait · ' + reason
                                        : reason
                        );
                    }
                }
        },
        dispose() {
            exit();
            button.remove();
            returnButton.remove();
            toast.remove();
            clearTimeout(toastTimer);
            throttle?.removeEventListener('input', changeThrottle, true);
            window.removeEventListener('keydown', keys, true);
        }
    };
}
