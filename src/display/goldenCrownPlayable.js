import { flightTouchLayout } from '../ui/mobileViewport.js';
import * as THREE from 'three';
import { createUnattendedFlight } from '../flight/unattendedFlight.js';
import { dropFeedback, jumperLoad, minimumJumpHeight } from './atlasJumpers.js';
import { updateFlightGuide } from '../ui/flightGuide.js';
import { createAircraftHandoff } from './aircraftHandoff.js';
import { aircraftCapabilities } from '../aircraft/capabilities.js';
import { isEditableTarget } from '../flight/input.js';
import './goldenCrownPlayable.css';
/** @param {{roster:import('../aircraft/roster.js').Roster, display:ReturnType<import('./goldenCrownDisplay.js').createGoldenCrownDisplay>, atlas:ReturnType<import('./atlasDisplay.js').createAtlasDisplay>|null, planeState:import('../flight/physics.js').PlaneState, world:import('../scenery/geography.js').Geography, camera:THREE.PerspectiveCamera, keyboard:import('../flight/input.js').KeyboardState, paused:()=>boolean, onEnter:()=>void}} options */
export function createGoldenCrownPlayable({
    roster,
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
    const { team } = display;
    if (
        planeState.aircraft !== roster.primary ||
        team.id !== roster.formation ||
        atlas?.pilot.flight.aircraft !== roster.transport
    )
        throw new Error('Flight roster does not match the live pilots');
    const patrouille = team.id === 'alpha-jet';
    const back = 'Return to ' + aircraftCapabilities(roster.primary).label;
    const button = document.createElement('button');
    button.id = 'golden-crown-fly';
    button.textContent = 'Fly ' + team.title;
    const crest = document.createElement('img');
    crest.src = import.meta.env.BASE_URL + team.crest;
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
        (patrouille
            ? 'textures/air-forces/french-air-force.svg'
            : 'textures/golden-crown/iiaf-emblem.svg');
    serviceEmblem.alt = '';
    serviceEmblem.width = patrouille ? 38 : 23;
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
        chaseReference: [...team.chaseReference],
        chaseDistance: team.chaseDistance,
        chaseHeight: team.chaseHeight,
        cockpitPosition: [...team.cockpitPosition]
    };
    const flight = { ...display.pilot.flight };
    let hold = createUnattendedFlight(planeState, world);
    const throttle = /** @type {HTMLInputElement|null} */ (
        document.getElementById('touch-throttle')
    );
    const throttleText = document.querySelector('.touch-throttle')?.firstChild;
    const oldThrottleText = throttleText?.textContent;
    const oldThrottleRange = [throttle?.min || '0', throttle?.max || '100'];
    const handoff = createAircraftHandoff(
        roster,
        [
            {
                id: roster.primary,
                label: back,
                release: leavePrimary,
                takeControl: restorePrimary
            },
            {
                id: team.id,
                label: button.textContent,
                release() {
                    display.release();
                    display.jets[0].jet.visible = true;
                },
                takeControl: takeFormation
            },
            ...(atlas && roster.transport
                ? [
                      {
                          id: roster.transport,
                          label:
                              'Fly ' +
                              aircraftCapabilities(roster.transport).label,
                          release() {
                              atlas.pilot.release();
                              loadout.hidden = true;
                              document.body.classList.remove('atlas-playing');
                          },
                          takeControl() {
                              atlas.pilot.takeControl();
                              showTransport();
                          }
                      }
                  ]
                : [])
        ],
        clear,
        () => {
            updateFlightGuide(handoff.activeAircraft, roster);
            if (handoff.active) {
                updateDestination();
                refresh();
            }
        }
    );
    const flyingAtlas = () => handoff.activeAircraft === roster.transport;
    function updateDestination() {
        const label = handoff.nextLabel;
        destination.data = label;
        returnButton.setAttribute('aria-label', label);
        returnButton.title = label + ' (F)';
    }
    /** @param {Event} e */
    function changeThrottle(e) {
        if (!handoff.active || !throttle) return;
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
        label: touchAction?.getAttribute('aria-label') || '',
        hidden: touchAction?.hasAttribute('hidden'),
        disabled:
            touchAction instanceof HTMLButtonElement && touchAction.disabled,
        title: touchAction?.getAttribute('title')
    };
    function clear(aircraft = handoff.activeAircraft) {
        window.dispatchEvent(
            new CustomEvent('flight-input-clear', { detail: { aircraft } })
        );
        camera.userData.flightMode = '';
        clearTimeout(toastTimer);
        toast.hidden = true;
    }
    function leavePrimary() {
        onEnter();
        hold = createUnattendedFlight(planeState, world);
        returnButton.hidden = false;
        button.hidden = true;
        document.body.classList.add('golden-crown-playing');
        if (throttle) {
            throttle.min = '0';
            throttle.max = '100';
        }
    }
    function takeFormation() {
        display.takeControl();
        touchAction?.removeAttribute('hidden');
        pendingStatus = shownStatus = '';
        if (throttleText) throttleText.textContent = 'Speed ';
        throttle?.setAttribute('aria-label', 'Formation speed');
    }
    function restorePrimary() {
        returnButton.hidden = true;
        button.hidden = false;
        document.body.classList.remove('golden-crown-playing');
        if (throttleText)
            throttleText.textContent = oldThrottleText || 'Thrust ';
        throttle?.setAttribute('aria-label', 'Thrust percent');
        if (throttle) [throttle.min, throttle.max] = oldThrottleRange;
        if (touchAction) {
            touchAction.toggleAttribute('hidden', savedTouch.hidden);
            if (touchAction instanceof HTMLButtonElement)
                touchAction.disabled = savedTouch.disabled;
            touchAction.textContent = savedTouch.text;
            touchAction.setAttribute('aria-label', savedTouch.label);
            if (savedTouch.title)
                touchAction.setAttribute('title', savedTouch.title);
            else touchAction.removeAttribute('title');
        }
    }
    function enter() {
        if (!handoff.active) cycle();
    }
    function cycle() {
        if (
            paused() ||
            document.querySelector('dialog[open], #scenery-loading')
        )
            return;
        returnButton.blur();
        handoff.cycle();
    }
    function showTransport() {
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
    }
    button.onclick = returnButton.onclick = cycle;
    // The primary gear shortcut must not affect an unattended aircraft.
    function keys(/** @type {KeyboardEvent} */ e) {
        if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey)
            return;
        if (e.key.toLowerCase() === 'f' && !e.repeat) {
            e.preventDefault();
            cycle();
        }
        if (handoff.active && e.key.toLowerCase() === 'g') {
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
        if (handoff.activeAircraft !== team.id) return;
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
        const label = display.pilot.flight.isCrashed
            ? display.pilot.status +
              (patrouille
                  ? ' · ' + handoff.nextLabel
                  : ' — ' + handoff.nextLabel.replace(/^Return/, 'return'))
            : display.pilot.status;
        if (patrouille) {
            const opening = display.pilot.diagnostics.formationBlend;
            proxy.userData.chaseDistance = team.chaseDistance + 195 * opening;
            proxy.userData.chaseHeight = team.chaseHeight + 45 * opening;
            const reference = proxy.userData.chaseReference;
            reference[0] = THREE.MathUtils.lerp(
                team.chaseReference[0],
                -86,
                opening
            );
            reference[1] = THREE.MathUtils.lerp(
                team.chaseReference[1],
                -57,
                opening
            );
        }
        const compact = patrouille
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
            if (patrouille && touchAction instanceof HTMLButtonElement)
                touchAction.disabled = label !== 'Éclatement · Space';
            touchAction.textContent = compact;
            touchAction.setAttribute('title', touch.matches ? compact : label);
            touchAction.setAttribute('aria-label', 'Formation maneuver');
        }
    }
    return {
        enter,
        exit: handoff.exit,
        cycle,
        crashDestination: handoff.crashDestination,
        get activeAircraft() {
            return handoff.activeAircraft;
        },
        get nextLabel() {
            return handoff.nextLabel;
        },
        refresh,
        get proxy() {
            return atlas && flyingAtlas() ? atlas.proxy : proxy;
        },
        get flight() {
            return atlas && flyingAtlas() ? atlas.pilot.flight : flight;
        },
        get active() {
            return handoff.active;
        },
        get leading() {
            return handoff.activeAircraft === team.id;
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
        advancePrimary(dt) {
            hold.update(dt);
        },
        consumeCommands(safe = true) {
            if (!handoff.active) return;
            const count =
                (flyingAtlas()
                    ? keyboard.dropPresses
                    : keyboard.maneuverPresses) || 0;
            keyboard.maneuverPresses = 0;
            keyboard.dropPresses = 0;
            if (
                !count ||
                !safe ||
                paused() ||
                document.querySelector('dialog[open], #scenery-loading')
            )
                return;
            if (atlas && flyingAtlas()) {
                const flight = atlas.pilot.flight;
                if (!flight.isCrashed && flight.isAirborne) {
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
            if (display.pilot.flight.isCrashed) return;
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
            handoff.exit();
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
