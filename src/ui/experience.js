import { flightTouchLayout } from './mobileViewport.js';
import { RAFALE } from '../flight/rafale.js';
import { bindMenuSounds } from '../audio/menuAudio.js';
import { aircraftCapabilities, isJet } from '../aircraft/capabilities.js';
import { isEditableTarget } from '../flight/input.js';
import { jetWaypoints } from '../flight/jetNavigation.js';
import { getGeography } from '../scenery/geography.js';
import { getAltitude } from '../flight/flightMetrics.js';
import { getVerticalSpeed } from '../flight/flightMetrics.js';

/** Show a short, nonblocking landing notification; repeated landings reset it. */
const landingTimers = new WeakMap();
/** @param {HTMLElement} element @param {string} message */
export function showLandingFeedback(element, message) {
    clearTimeout(landingTimers.get(element));
    element.textContent = message;
    element.hidden = false;
    // On touch, CSS pauses the countdown while an alert or radio caption
    // occupies the same row. Reset the animation for consecutive messages.
    element.classList.remove('touch-feedback');
    for (const animation of element.getAnimations()) animation.cancel();
    if (flightTouchLayout().matches) {
        element.classList.add('touch-feedback');
        element.onanimationend = () => {
            element.hidden = true;
        };
        return;
    }
    element.animate(
        [
            { opacity: 1, offset: 0 },
            { opacity: 1, offset: 0.85 },
            { opacity: 0, offset: 1 }
        ],
        { duration: 3000, fill: 'forwards' }
    );
    landingTimers.set(
        element,
        setTimeout(() => {
            element.hidden = true;
        }, 3000)
    );
}

/** @param {import('../flight/physics.js').PlaneState} state */
export function isOnRunway(state) {
    const world = getGeography();
    if (world) return world.onRunway(state.position.x, state.position.z);
    return (
        Math.abs(state.position.x) <= 10 && Math.abs(state.position.z) <= 150
    );
}

/**
 * @param {import('../flight/physics.js').PlaneState} before
 * @param {import('../flight/physics.js').PlaneState} after
 */
export function describeTouchdown(before, after) {
    if (after.crashReason === 'gear')
        return 'Gear-up touchdown. Extend the landing gear before landing.';
    if (after.crashReason === 'jet-touchdown')
        return `Landing limits exceeded. Approach at ${aircraftCapabilities(after.aircraft).handling === 'rafale' ? RAFALE.approach : '260–340 km/h'}, wings level, with gear down and less than 5 m/s descent.`;
    const sink = Math.max(0, -getVerticalSpeed(before) * 60);
    if (after.crashReason === 'water')
        return isJet(after.aircraft)
            ? 'Water impact. Return to the runway for a safe touchdown.'
            : 'Water landing. Return to the grass runway for a safe touchdown.';
    if (after.crashReason === 'building')
        return 'Building impact. Climb above rooftops before crossing the town.';
    if (after.isCrashed) {
        return Math.abs(before.rollAngle) > 1.35
            ? 'Wings struck the ground. Level your bank before touchdown.'
            : Math.abs(before.pitchAngle) > 0.85
              ? 'Pitch was too steep at impact. Ease the nose toward the horizon.'
              : 'Descent was too fast. Add thrust and gently raise the nose earlier.';
    }
    return `${isOnRunway(after) ? 'Runway landing' : 'Off-field landing'} · ${sink < 2 ? 'Smooth' : sink < 5 ? 'Firm' : 'Hard'} touchdown · ${sink.toFixed(1)} m/s descent.`;
}

/**
 * @param {{planeState: import('../flight/physics.js').PlaneState,
 * cameraMode: import('../rendering/camera.js').CameraMode,
 * airfield: string, onRestart: () => void, onTakeControl: () => void}} options
 */
export function createExperience({
    planeState,
    cameraMode,
    airfield,
    onRestart,
    onTakeControl
}) {
    const guide = /** @type {HTMLSelectElement} */ (
        document.getElementById('guide-mode')
    );
    const interception = planeState.mission === 'al-dhafra';
    if (interception) guide.options[0].text = 'Interception';
    const card = /** @type {HTMLElement} */ (
        document.getElementById('guide-card')
    );
    const message = /** @type {HTMLElement} */ (
        document.getElementById('guide-message')
    );
    const feedback = /** @type {HTMLElement} */ (
        document.getElementById('flight-feedback')
    );
    document.getElementById('pause-button')?.remove();
    document.getElementById('pause-overlay')?.remove();
    const menu = document.createElement('button');
    menu.id = 'settings-button';
    menu.textContent = '⚙';
    menu.setAttribute('aria-label', 'Settings (P)');
    menu.setAttribute('aria-haspopup', 'dialog');
    const dialog = document.createElement('dialog');
    dialog.id = 'settings-dialog';
    dialog.setAttribute('aria-labelledby', 'settings-title');
    dialog.innerHTML = `<header class="deck-stamp"><span class="game-wordmark"><img src="${import.meta.env.BASE_URL}icons/icon-192.png" alt="">Open Skies</span><span>Ⅱ Flight paused</span></header>
        <h2 id="settings-title">Flight deck</h2>
        <div class="deck-tabs" role="group" aria-label="Settings categories"><button type="button" aria-controls="deck-flight" aria-pressed="true">Flight</button><button type="button" aria-controls="deck-systems" aria-pressed="false">Systems</button></div>
        <div id="deck-flight"></div><div id="deck-systems" hidden></div>
        <button id="close-settings" type="button" autofocus>Resume flight</button><div class="settings-actions"></div>`;
    const caption = document.createElement('div');
    caption.className = 'deck-airfield';
    caption.textContent = airfield;
    const field = document.createElement('span');
    field.className = 'deck-field-name';
    field.textContent = airfield;
    dialog.querySelector('.deck-stamp .game-wordmark')?.after(field);
    const tabs = dialog.querySelectorAll('.deck-tabs button');
    /** @param {string | null} id */
    function showPanel(id) {
        for (const tab of tabs) {
            const panel = tab.getAttribute('aria-controls');
            const selected = panel === id;
            tab.setAttribute('aria-pressed', String(selected));
            dialog
                .querySelector('#' + panel)
                ?.toggleAttribute('hidden', !selected);
        }
    }
    for (const tab of tabs)
        tab.addEventListener('click', () =>
            showPanel(tab.getAttribute('aria-controls'))
        );
    bindMenuSounds(menu);
    bindMenuSounds(dialog);
    const camera = document.createElement('select');
    camera.id = 'camera-select';
    camera.innerHTML =
        '<option value="chase">Chase</option><option value="cockpit">Cockpit</option><option value="orbit">Orbit</option>';
    document.getElementById('camera-button')?.remove();
    for (const [title, element, detail] of [
        ['Camera', camera],
        ['Guide', document.getElementById('guide-mode')],
        [
            'Graphics',
            document.getElementById('graphics-quality'),
            document.getElementById('graphics-backend')
        ],
        [
            'Resolution',
            document.getElementById('render-resolution'),
            document.getElementById('render-size')
        ],
        ['Time of day', document.getElementById('time-of-day')],
        [
            'Weather',
            document.getElementById('weather'),
            document.getElementById('weather-name')
        ],
        ['Day cycle', document.getElementById('time-cycle')]
    ]) {
        if (!(element instanceof HTMLSelectElement)) continue;
        const field = document.createElement('div');
        field.className = 'settings-field';
        const label = document.createElement('label');
        label.htmlFor = element.id;
        label.textContent = String(title);
        if (detail instanceof HTMLElement) label.append(detail);
        const steps = document.createElement('div');
        steps.className = 'deck-stepper';
        steps.append(element);
        for (const direction of [-1, 1]) {
            const step = document.createElement('button');
            step.textContent = direction < 0 ? '‹' : '›';
            step.setAttribute(
                'aria-label',
                (direction < 0 ? 'Previous ' : 'Next ') + title
            );
            step.onclick = () => {
                const count = element.options.length;
                element.selectedIndex =
                    (element.selectedIndex + direction + count) % count;
                element.dispatchEvent(new Event('change', { bubbles: true }));
            };
            if (direction < 0) steps.prepend(step);
            else steps.append(step);
        }
        field.append(label, steps);
        dialog
            .querySelector(
                title === 'Graphics' || title === 'Resolution'
                    ? '#deck-systems'
                    : '#deck-flight'
            )
            ?.append(field);
    }
    if (interception) {
        const brief = document.createElement('p');
        brief.className = 'sortie-brief';
        brief.textContent =
            'P6, follow P5 at 13 km/h. Turn left onto 31L. Four drones every two minutes. Hold M or tap the minimap for L16. Q or tap radar to zoom. Within 16 km, use Lock then Launch or press Space twice. Team includes your kills. The eleventh impact ends the mission.';
        dialog.querySelector('#deck-flight')?.append(brief);
    }
    for (const id of ['restart-button', 'missions-button']) {
        const button = document.getElementById(id);
        if (button) dialog.querySelector('.settings-actions')?.append(button);
    }
    for (const selector of [
        '.flight-toolbar',
        '.graphics-settings',
        '.time-settings'
    ])
        document.querySelector(selector)?.remove();
    document.body.append(menu, dialog, caption);
    const throttle = /** @type {HTMLInputElement} */ (
        document.getElementById('touch-throttle')
    );
    const touch = flightTouchLayout();
    const { jet, handling } = aircraftCapabilities(planeState.aircraft);
    const rafale = handling === 'rafale';
    const world = getGeography();
    const waypoints = jet && world ? jetWaypoints(world) : [];
    let waypoint = 0;
    let paused = false;
    let photoPaused = false;
    let maxAltitude = 0;
    let startYaw = planeState.yawAngle;
    let completed = false;
    let landingArmed = false;
    const resetProgress = () => {
        waypoint = 0;
        maxAltitude = 0;
        startYaw = planeState.yawAngle;
        completed = false;
        landingArmed = false;
        feedback.hidden = true;
    };
    guide.onchange = resetProgress;
    document.getElementById('dismiss-guide')?.addEventListener('click', () => {
        guide.value = 'free';
        card.hidden = true;
    });
    const setPaused = (/** @type {boolean} */ value) => {
        if (value) onTakeControl();
        window.dispatchEvent(new Event('flight-input-clear'));
        paused = value;
        document.body.classList.toggle('settings-open', value);
        menu.setAttribute('aria-expanded', String(value));
        if (value && !dialog.open) {
            showPanel('deck-flight');
            dialog.showModal();
        }
        if (!value && dialog.open) {
            // Chromium can leave focus on Resume until the next paint after Esc.
            // Release it immediately so the next flight shortcut reaches the game.
            const focused = document.activeElement;
            if (focused instanceof HTMLElement && dialog.contains(focused))
                focused.blur();
            dialog.close();
            menu.blur();
        }
    };
    menu.onclick = () => setPaused(!paused);
    dialog
        .querySelector('#close-settings')
        ?.addEventListener('click', () => setPaused(false));
    dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        setPaused(false);
    });
    window.addEventListener('keydown', (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        if (
            e.key.toLowerCase() === 'p' &&
            (paused || !isEditableTarget(e.target))
        ) {
            e.preventDefault();
            setPaused(!paused);
        }
    });
    const restart = () => {
        onTakeControl();
        onRestart();
        setPaused(false);
        feedback.hidden = true;
        resetProgress();
    };
    document
        .getElementById('restart-button')
        ?.addEventListener('click', restart);
    document.getElementById('crash-retry')?.addEventListener('click', restart);
    camera.onchange = () => cameraMode.setMode(camera.value);
    throttle.min = jet ? '-15' : '0';
    throttle.max = jet ? '115' : '100';
    let throttleHeld = false;
    /** @param {boolean} boost @param {boolean} brake */
    const momentary = (boost, brake) => {
        window.dispatchEvent(new CustomEvent('jet-boost', { detail: boost }));
        window.dispatchEvent(new CustomEvent('jet-brake', { detail: brake }));
    };
    const releaseThrottle = () => {
        throttleHeld = false;
        if (jet) {
            momentary(false, false);
            planeState.afterburner = false;
            planeState.airbrake = false;
            planeState.thrust = Math.max(0, Math.min(1, planeState.thrust));
        }
        throttle.value = String(Math.round(planeState.thrust * 100));
    };
    throttle.onpointerdown = (e) => {
        throttleHeld = true;
        throttle.setPointerCapture(e.pointerId);
    };
    throttle.onpointerup = releaseThrottle;
    throttle.onpointercancel = releaseThrottle;
    throttle.onlostpointercapture = releaseThrottle;
    window.addEventListener('blur', releaseThrottle);
    window.addEventListener('flight-input-clear', releaseThrottle);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) releaseThrottle();
    });
    throttle.oninput = () => {
        onTakeControl();
        const value = Number(throttle.value);
        planeState.thrust = Math.max(0, Math.min(100, value)) / 100;
        if (jet)
            momentary(throttleHeld && value > 100, throttleHeld && value < 0);
    };
    return {
        get paused() {
            return paused || photoPaused;
        },
        setPhotoPaused(/** @type {boolean} */ value) {
            if (value) onTakeControl();
            photoPaused = value;
        },
        reset: resetProgress,
        /** @param {import('../flight/physics.js').PlaneState} before */
        afterStep(before) {
            if (
                jet &&
                guide.value === 'circuit' &&
                waypoint < waypoints.length &&
                getAltitude(planeState) > 150 &&
                Math.hypot(
                    planeState.position.x - waypoints[waypoint].x,
                    planeState.position.z - waypoints[waypoint].z
                ) < 650
            )
                waypoint++;
            maxAltitude = Math.max(maxAltitude, getAltitude(planeState));
            if (getAltitude(planeState) >= 2) landingArmed = true;
            if (
                before.isAirborne &&
                !planeState.isAirborne &&
                (landingArmed || planeState.isCrashed)
            ) {
                landingArmed = false;
                const result = describeTouchdown(before, planeState);
                if (planeState.isCrashed) {
                    const reason = document.getElementById('crash-reason');
                    if (reason) reason.textContent = result;
                } else {
                    const turn = Math.abs(planeState.yawAngle - startYaw);
                    const headingError = Math.abs(
                        Math.atan2(Math.sin(turn), Math.cos(turn))
                    );
                    completed =
                        guide.value === 'circuit' &&
                        maxAltitude >= (jet ? 150 : 50) &&
                        (jet
                            ? waypoint === waypoints.length
                            : turn >= Math.PI * 1.9) &&
                        headingError < 0.2 &&
                        isOnRunway(planeState);
                    showLandingFeedback(
                        feedback,
                        (completed ? 'Circuit complete! ' : '') + result
                    );
                }
            }
        },
        update(controlled = planeState) {
            camera.value = cameraMode.getSelection?.() ?? cameraMode.getMode();
            // The camera follows every pilot. A companion owns its own
            // throttle readout and must not inherit the departure guide.
            if (controlled !== planeState) return;
            if (!throttleHeld)
                throttle.value = String(
                    Math.round(Math.min(1, planeState.thrust) * 100)
                );
            const output = document.getElementById('touch-thrust-value');
            if (output)
                output.textContent = `${Math.round(planeState.thrust * 100)}%`;
            card.hidden =
                guide.value === 'free' ||
                planeState.isCrashed ||
                !feedback.hidden;
            const distance = Math.round(
                Math.hypot(
                    planeState.position.x - (getGeography()?.spawn.x || 0),
                    planeState.position.z - (getGeography()?.spawn.z || 0)
                )
            );
            let hint;
            if (
                interception &&
                !planeState.isAirborne &&
                planeState.speed < 0.32
            ) {
                hint =
                    'Provence Six, follow P5 at 13 km/h. Turn left onto 31L and take off toward the Gulf when clear.';
            } else if (guide.value === 'landing') {
                hint = `Airfield ${distance} m away. ${rafale ? `Approach at ${RAFALE.approach} with gear down.` : 'Return whenever you like.'} Align with the runway, ease thrust, and keep wings level during a gentle descent.`;
            } else if (!planeState.isAirborne) {
                hint = completed
                    ? 'Circuit complete. Keep exploring or select another guide.'
                    : touch.matches
                      ? jet
                          ? `Full thrust. At ${rafale ? 230 : 260} km/h, pull back gently. Tap Gear after liftoff.`
                          : 'Full thrust. At 100 km/h, gently pull back on the stick.'
                      : rafale
                        ? 'Use full thrust. At 230 km/h gently pitch up, then retract the gear (G). The canards trim automatically.'
                        : jet
                          ? 'Set full thrust; hold W for afterburner. At 260 km/h gently pitch up, then retract gear (G). Mobile: full slider + hold boost.'
                          : 'Set full thrust, build speed to 100 km/h, then gently pitch up (↓ or pull the stick).';
            } else if (guide.value === 'takeoff') {
                hint =
                    'You’re flying! Ease pitch as you climb. Bank to turn; release to level your wings. Explore as long as you like.';
            } else {
                hint =
                    maxAltitude < 50
                        ? 'Optional circuit: climb to at least 50 m before turning.'
                        : '50 m reached. When ready, bank through a full circuit and return to the runway in your takeoff direction. No time limit.';
            }
            if (jet && planeState.isAirborne && guide.value === 'circuit') {
                const target = waypoints[waypoint];
                const heading = target
                    ? (((90 -
                          (Math.atan2(
                              -(target.z - planeState.position.z),
                              target.x - planeState.position.x
                          ) *
                              180) /
                              Math.PI) %
                          360) +
                          360) %
                      360
                    : 0;
                hint = target
                    ? `Optional circuit: climb above 150 m AGL; slow to about 400 km/h for turns. ${waypoint + 1}/4 ${target.name} · heading ${Math.round(heading)}° · ${(Math.hypot(target.x - planeState.position.x, target.z - planeState.position.z) / 1000).toFixed(1)} km. Waypoints shown on map; explore freely.`
                    : `Waypoints complete. Return in your takeoff direction. Gear down, airbrake as needed, approach at ${rafale ? RAFALE.approach : '260–340 km/h'} and descend gently. No time limit.`;
            }
            if (message.textContent !== hint) message.textContent = hint;
        }
    };
}
