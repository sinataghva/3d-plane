import { flightTouchLayout } from '../ui/mobileViewport.js';
import * as THREE from 'three';
import { createUnattendedFlight } from '../flight/unattendedFlight.js';
import { dropFeedback, jumperLoad, minimumJumpHeight } from './atlasJumpers.js';
import { updateFlightGuide } from '../ui/flightGuide.js';
import { isEditableTarget } from '../flight/input.js';
import './goldenCrownPlayable.css';
/** @param {{display:ReturnType<import('./goldenCrownDisplay.js').createGoldenCrownDisplay>, atlas:ReturnType<import('./atlasDisplay.js').createAtlasDisplay>|null, planeState:import('../flight/physics.js').PlaneState, world:import('../scenery/geography.js').Geography, camera:THREE.PerspectiveCamera, keyboard:import('../flight/input.js').KeyboardState, paused:()=>boolean, onEnter:()=>void}} options */
export function createGoldenCrownPlayable({
    display,
    atlas,
    planeState,
    world,
    camera,
    keyboard,
    paused,
    onEnter
}) {
    const touch = flightTouchLayout();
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
    const destination = document.createTextNode(back);
    returnButton.append(destination);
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
    const loadout = document.createElement('div');
    if (atlas) {
        loadout.id = 'atlas-jumper-readout';
        loadout.className = 'bomb-readout';
        loadout.hidden = true;
        document.getElementById('flight-data')?.append(loadout);
    }
    const toast = document.createElement('output');
    toast.id = 'golden-crown-toast';
    toast.setAttribute('role', 'status');
    toast.hidden = true;
    document.body.append(toast);
    let toastTimer = 0;
    let pendingStatus = '',
        shownStatus = '',
        statusSince = 0;
    function notify(/** @type {string} */ text, duration = 4000) {
        clearTimeout(toastTimer);
        if (toast.hidden || toast.textContent !== text)
            toast.textContent = text;
        toast.hidden = false;
        toastTimer = window.setTimeout(() => {
            toast.hidden = true;
        }, duration);
    }
    const proxy = new THREE.Group();
    proxy.pivot = display.jets[0].jet.pivot?.clone() ?? null;
    proxy.userData = {
        jet: true,
        // Frame the outer aircraft of each formation relative to its leader.
        chaseReference: paris ? [-48, -2] : [-52, 0],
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
    const flyingAtlas = () => atlas?.pilot.mode === 'player';
    const active = () => display.pilot.mode === 'player' || flyingAtlas();
    function updateDestination() {
        const label =
            atlas && display.pilot.mode === 'player' ? 'Fly A400M Atlas' : back;
        destination.data = label;
        returnButton.setAttribute('aria-label', label);
        returnButton.title = label + ' (F)';
    }
    /** @param {Event} e */
    function changeThrottle(e) {
        if (!active() || !throttle) return;
        e.stopImmediatePropagation();
        if (paused()) return;
        const value = Number(throttle.value) / 100;
        if (atlas && flyingAtlas()) atlas.pilot.flight.thrust = value;
        else display.pilot.setThrottle(value);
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
        if (paused() || active()) return;
        onEnter();
        hold = createUnattendedFlight(planeState, world);
        clear();
        display.takeControl();
        updateDestination();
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
        if (!active()) return;
        if (flyingAtlas()) {
            atlas?.pilot.release();
            loadout.hidden = true;
            updateFlightGuide('rafale');
        } else display.release();
        document.body.classList.remove('atlas-playing');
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
    function cycle() {
        if (
            paused() ||
            document.querySelector('dialog[open], #scenery-loading')
        )
            return;
        returnButton.blur();
        if (!active()) return enter();
        if (!atlas || flyingAtlas()) return exit();
        display.release();
        display.jets[0].jet.visible = true;
        clear();
        clearTimeout(toastTimer);
        toast.hidden = true;
        document.body.classList.add('atlas-playing');
        if (touchAction instanceof HTMLButtonElement) {
            touchAction.hidden = false;
            touchAction.disabled = false;
            touchAction.textContent = 'Drop jumper';
            touchAction.setAttribute('aria-label', 'Drop jumper');
            touchAction.title = touch.matches
                ? 'Drop jumper'
                : 'Drop jumper (Space)';
        }
        notify(
            touch.matches
                ? `Tap Drop jumper above ${minimumJumpHeight} m`
                : `Space · Drop jumper · ${minimumJumpHeight} m above ground`
        );
        if (throttleText) throttleText.textContent = 'Power ';
        throttle?.setAttribute('aria-label', 'Atlas power percent');
        atlas.pilot.takeControl();
        updateFlightGuide('atlas');
        updateDestination();
        refresh();
    }
    button.onclick = returnButton.onclick = cycle;
    // The shared aircraft action counter captures distinct presses and taps.
    // Gear shortcuts bound to the F-4 must not modify it during possession.
    function keys(/** @type {KeyboardEvent} */ e) {
        if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey)
            return;
        if (e.key.toLowerCase() === 'f' && !e.repeat) {
            e.preventDefault();
            cycle();
        }
        if (active() && e.key.toLowerCase() === 'g') {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }
    window.addEventListener('keydown', keys, true);
    const speedOutput = document.getElementById('touch-thrust-value');
    function refresh() {
        if (atlas && flyingAtlas()) {
            const { remaining, reload } = atlas.jumpers;
            const countdown =
                reload > 0 ? ` · Reloading ${Math.ceil(reload - 1e-8)} s` : '';
            const label = `Jumpers ${remaining}/${jumperLoad}${countdown}`;
            if (loadout.textContent !== label) loadout.textContent = label;
            loadout.hidden = false;
            if (!toast.hidden && !atlas.pilot.flight.isCrashed) {
                const text = toast.textContent;
                const rejected =
                    text === dropFeedback.low ||
                    text === dropFeedback.reloading ||
                    text === dropFeedback.unavailable;
                if (
                    paused() ||
                    (rejected && atlas.jumpers.blocked(atlas.root) !== text)
                )
                    toast.hidden = true;
            }
            const power = Math.round(atlas.pilot.flight.thrust * 100);
            if (throttle) throttle.value = String(power);
            if (speedOutput) speedOutput.textContent = `${power}%`;
            return;
        }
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
        if (speedOutput)
            speedOutput.textContent = `${Math.round(display.pilot.diagnostics.speedTarget * 3.6)} km/h`;
        const label = display.pilot.status;
        if (paris) {
            const opening = display.pilot.diagnostics.formationBlend;
            proxy.userData.chaseDistance = 149 + 195 * opening;
            proxy.userData.chaseHeight = 36 + 45 * opening;
            const reference = proxy.userData.chaseReference;
            reference[0] = THREE.MathUtils.lerp(-48, -86, opening);
            reference[1] = THREE.MathUtils.lerp(-2, -57, opening);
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
                touch.matches &&
                    (compact === 'Release solos' ||
                        compact === 'Opposed rolls' ||
                        compact === 'Queue roll' ||
                        label === 'Éclatement · Space')
                    ? 'Formation ready · Tap ' + compact
                    : label === 'Release solos'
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
            touchAction.setAttribute('title', touch.matches ? compact : label);
            touchAction.setAttribute('aria-label', 'Formation maneuver');
        }
    }
    return {
        enter,
        exit,
        refresh,
        get proxy() {
            return atlas && flyingAtlas() ? atlas.proxy : proxy;
        },
        get flight() {
            return atlas && flyingAtlas() ? atlas.pilot.flight : flight;
        },
        get active() {
            return active();
        },
        get leading() {
            return display.pilot.mode === 'player';
        },
        atlasCrash() {
            clear();
            notify('Atlas impact · Returning to flight');
        },
        atlasRespawn() {
            clear();
            toast.hidden = true;
        },
        /** @param {number} dt */
        advanceF4(dt) {
            hold.update(dt);
        },
        consumeCommands() {
            if (!active()) {
                if (paris) keyboard.formationPresses = 0;
                return;
            }
            const count =
                (paris ? keyboard.formationPresses : keyboard.bombPresses) || 0;
            keyboard.formationPresses = 0;
            keyboard.bombPresses = 0;
            if (atlas && flyingAtlas()) {
                const flight = atlas.pilot.flight;
                if (
                    count &&
                    !paused() &&
                    !flight.isCrashed &&
                    flight.isAirborne &&
                    !document.querySelector('dialog[open], #scenery-loading')
                ) {
                    for (let i = 0; i < count; i++) {
                        notify(
                            atlas.jumpers.release(
                                atlas.root,
                                flight.speed * 60
                            ),
                            2000
                        );
                    }
                }
                return;
            }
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
            loadout.remove();
            clearTimeout(toastTimer);
            throttle?.removeEventListener('input', changeThrottle, true);
            window.removeEventListener('keydown', keys, true);
        }
    };
}
