import { flightTouchLayout } from '../ui/mobileViewport.js';
import * as T from 'three';
import {
    createMission,
    presets,
    TV_VIEW_RANGE,
    TV_LOCK_RANGE
} from './mission.js';
import { createMavericks, createTV } from './maverick.js';
import { createSceneryPicker } from './sceneryLock.js';
import { createBombFollow } from './weaponFollow.js';
import { createCockpitTV } from './cockpitTV.js';
import { createMouseLook } from './mouseLook.js';
import { rangeModels } from './models.js';
import { createRenderedHeight } from '../scenery/groundDetail.js';
import { calls, createRadio } from './radio.js';
import { setRangeMap } from './map.js';
import { formatBeaconDistance } from '../map/destination.js';
import { isEditableTarget } from '../flight/input.js';
import './range.css';

/** @param {{scene:T.Scene,airplane:T.Group,world:import('../scenery/geography.js').Geography,camera:T.PerspectiveCamera,canvas:HTMLCanvasElement,scenery:T.Object3D[],traffic:import('../scenery/roadTraffic.js').TrafficContact[],state:import('../flight/physics.js').PlaneState,cameraMode:import('../rendering/camera.js').CameraMode,keyboard:import('../flight/input.js').KeyboardState,bombing:ReturnType<typeof import('../effects/bombing.js').createBombing>,impacts:ReturnType<typeof import('../effects/impacts.js').createImpacts>,launchSound:(side:number)=>void,sound:(kind:string,offset:T.Vector3)=>void,paused:()=>boolean,automated:boolean}} options */
export function createPhantomMission({
    scene,
    airplane,
    world,
    camera,
    canvas,
    scenery,
    traffic,
    state,
    cameraMode,
    keyboard,
    bombing,
    impacts,
    sound,
    launchSound,
    paused,
    automated
}) {
    const height = createRenderedHeight(world),
        radio = createRadio();
    const mission = createMission(height, announce);
    const preview = createCockpitTV(height);
    const models = rangeModels(scene, mission, height, world),
        tv = createTV(height, createSceneryPicker(scenery, traffic, world));
    const missiles = createMavericks(
        scene,
        airplane,
        (t, p) => {
            if ('kind' in t) {
                if (t.kind === 'ground' && !t.car) mission.impact(p, 'agm65');
            } else if (!mission.hit(t, 'agm65')) return;
            const kind = 'kind' in t ? t.kind : 'building';
            if ('car' in t && t.car) t.car.removed = true;
            impacts.hit(
                p,
                kind,
                'agm65',
                'id' in t && t.sections === 1 ? t : undefined
            );
            sound(
                kind,
                p.clone().sub(following() ? camera.position : airplane.position)
            );
        },
        launchSound
    );
    const bombView = createBombFollow(height);
    /** @type {typeof missiles | typeof bombView} */
    let latestView = missiles;
    function resetFollow() {
        bombView.reset();
        latestView = missiles;
    }
    const abort = new AbortController(),
        events = { signal: abort.signal };
    const root = document.createElement('div');
    root.id = 'range-ui';
    root.innerHTML = `
        <section class="range-picker" aria-label="Choose your F-4E loadout">
        <header><span>MEHRABAD &nbsp; / &nbsp; F-4E</span><strong>Choose loadout</strong></header>
        <div>${presets.map((p, i) => `<button data-loadout="${p.id}"><b><small>${i + 1}</small>${p.name}</b><span>${[p.bombs && p.bombs + ' Mk-82', p.missiles && p.missiles + ' AGM-65'].filter(Boolean).join(' + ')}</span></button>`).join('')}</div>
        <button class="range-confirm">Ready to fly &nbsp; →</button>
        <div class="range-credit">AI radio voice · OpenAI Cedar</div></section>
        <div class="range-status"><span></span><button class="range-change">Loadout</button></div>
        <div class="tv-frame"><div class="tv-reticle"></div><div class="tv-legend"></div>
        <div class="tv-actions"><button class="tv-assist">Level</button><button class="tv-cancel">Cancel</button></div></div>
        <div class="range-messages">
            <output class="range-radio" aria-live="polite"></output>
            <button class="range-follow">Hold U · Follow</button>
        </div>
        <div class="range-pins"></div>`;
    document.body.append(root);
    /** @param {string} sel */
    const el = (sel) =>
        /** @type {HTMLButtonElement} */ (root.querySelector(sel));
    const picker = el('.range-picker'),
        statusBar = el('.range-status'),
        status = el('.range-status span'),
        message = el('output'),
        follow = el('.range-follow'),
        change = el('.range-change'),
        assist = el('.tv-assist'),
        legend = el('.tv-legend');
    const weapon = document.createElement('button');
    weapon.className = 'range-weapon';
    weapon.innerHTML = `<span class="stores-heading">Weapons <small>X · Switch</small></span>
        <span class="stores-row">Mk-82 <b></b></span>
        <span class="stores-row">AGM-65 <b></b></span>`;
    const [bombRow, missileRow] = weapon.querySelectorAll('.stores-row');
    const [bombCount, missileCount] = weapon.querySelectorAll('b');
    document.getElementById('bomb-readout')?.after(weapon);
    const touchLayout = flightTouchLayout();
    // Share the flight panel's existing header row on phones. Move the
    // original status and Loadout button together when the layout changes.
    const details = document.getElementById('mobile-data-toggle');
    const header = document.createElement('div');
    header.className = 'range-mobile-header';
    function restoreHeader() {
        if (details && header.isConnected) header.replaceWith(details);
    }
    function placeStatus() {
        if (touchLayout.matches && details) {
            details.before(header);
            header.append(details, statusBar);
        } else {
            restoreHeader();
            picker.after(statusBar);
        }
    }
    placeStatus();
    touchLayout.addEventListener('change', placeStatus, events);
    const pins = Array.from({ length: 7 }, () => {
        const n = document.createElement('span');
        el('.range-pins').append(n);
        return n;
    });
    const fire = document.querySelector('.touch-fire');
    const modeSelect = document.querySelector('#camera-select');
    const option = new Option('Maverick TV', 'maverick');
    let preset = presets[0],
        guided = false,
        followHeld = false,
        level = false,
        returnMode = 'chase',
        wasTV = false;
    let messageTime = 0,
        briefed = false,
        priorRound = mission.round,
        suspended = false,
        elapsed = 0,
        blocked = false;
    /** @type {Map<number, T.Vector2>} */
    const touches = new Map();
    let pinchSpan = 0;
    const vector = new T.Vector3();
    const edgePan = new T.Vector2();
    const mouseLook = createMouseLook(canvas, abort.signal, () =>
        edgePan.set(0, 0)
    );
    const followPosition = () =>
        followHeld && !root.hidden ? latestView.followPosition : null;
    const following = () => followPosition() !== null;
    /** @param {string} text @param {import('./radio.js').Call} [voice] */
    function announce(text, voice) {
        message.textContent = text;
        messageTime =
            voice === 'handoff'
                ? 8
                : voice === 'briefing' || voice === 'major'
                  ? 6.5
                  : voice
                    ? 4
                    : 2;
        if (voice) radio.say(voice);
    }
    let wheel = 0,
        lastWheel = 0;
    function releasePan() {
        wheel = 0;
        edgePan.set(0, 0);
        for (const id of touches.keys())
            if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
        touches.clear();
    }
    function clear() {
        mouseLook.update(false);
        followHeld = false;
        releasePan();
        keyboard.bombPresses = 0;
        blocked = keyboard.space;
    }
    function leaveTV() {
        releasePan();
        if (cameraMode.getMode() === 'maverick') cameraMode.setMode(returnMode);
        tv.reset();
        wasTV = level = false;
    }
    let tvEnabled = false,
        crashed = false;
    function available() {
        const enabled =
            guided && missiles.count > 0 && !suspended && !state.isCrashed;
        if (enabled === tvEnabled) return;
        tvEnabled = enabled;
        if (!enabled) leaveTV();
        cameraMode.enableTV?.(enabled);
        if (enabled && !option.isConnected) modeSelect?.append(option);
        if (!enabled) option.remove();
    }
    /** @param {typeof presets[number]} p */
    function select(p) {
        if (briefed) reset();
        preset = p;
        guided = !p.bombs;
        weapon.hidden = !p.missiles;
        weapon.disabled = p.id !== 'mixed';
        bombing.configure(p.bombs, state);
        missiles.reset(p.missiles);
        resetFollow();
        clear();
        available();
        for (const b of root.querySelectorAll('[data-loadout]'))
            b.setAttribute(
                'aria-pressed',
                String(b.getAttribute('data-loadout') === p.id)
            );
    }
    function ready() {
        clear();
        picker.hidden = true;
        if (!briefed) {
            announce(calls.briefing, 'briefing');
            briefed = true;
        }
    }
    function reset() {
        crashed = false;
        radio.stop();
        leaveTV();
        clear();
        mission.reset();
        priorRound = mission.round;
        missiles.reset();
        resetFollow();
        briefed = false;
        messageTime = 0;
        picker.hidden = automated;
        available();
    }
    function toggle() {
        if (preset.id !== 'mixed' || !picker.hidden || !canUse()) return;
        guided = !guided;
        leaveTV();
        clear();
        available();
        announce(
            guided
                ? touchLayout.matches
                    ? 'AGM-65 · Tap TV view'
                    : 'AGM-65 · V for Maverick TV'
                : 'Mk-82 · Drop bomb'
        );
    }
    function cancel() {
        if (tv.lock) {
            edgePan.set(0, 0);
            tv.cancel();
            announce('Lock canceled');
        }
    }
    function canUse() {
        return (
            !suspended &&
            !state.isCrashed &&
            !paused() &&
            !document.querySelector('dialog[open], #scenery-loading')
        );
    }
    for (const [i, b] of [...root.querySelectorAll('[data-loadout]')].entries())
        if (b instanceof HTMLButtonElement)
            b.onclick = () => select(presets[i]);
    el('.range-confirm').onclick = ready;
    change.onclick = () => {
        cameraMode.setMode('chase');
        picker.hidden = false;
    };
    weapon.onclick = () => {
        if (!picker.hidden && preset.id === 'mixed') {
            guided = !guided;
            clear();
            available();
        } else toggle();
    };
    assist.onclick = () => {
        level = !level;
    };
    el('.tv-cancel').onclick = cancel;
    follow.onpointerdown = (e) => {
        follow.setPointerCapture(e.pointerId);
        followHeld = true;
    };
    follow.onpointerup =
        follow.onpointercancel =
        follow.onlostpointercapture =
            () => (followHeld = false);
    // Request pointer lock in the initiating gesture. Waiting for the next
    // animation frame loses user activation in some browsers. Space is
    // consumed by the flight controller during the capture phase.
    window.addEventListener(
        'keydown',
        (e) => {
            if (
                e.code === 'Space' &&
                !e.repeat &&
                keyboard.bombPresses &&
                !blocked &&
                tvEnabled &&
                picker.hidden &&
                !wasTV &&
                !following() &&
                !root.hidden &&
                canUse()
            )
                mouseLook.update(true);
        },
        { ...events, capture: true }
    );
    window.addEventListener(
        'keydown',
        (e) => {
            if (
                e.repeat ||
                e.ctrlKey ||
                e.altKey ||
                e.metaKey ||
                !canUse() ||
                isEditableTarget(e.target)
            )
                return;
            if (!picker.hidden && ['1', '2', '3'].includes(e.key))
                select(presets[Number(e.key) - 1]);
            if (
                e.key === 'Enter' &&
                !picker.hidden &&
                !(e.target instanceof HTMLButtonElement)
            )
                ready();
            if (e.key.toLowerCase() === 'v' && !root.hidden && picker.hidden)
                mouseLook.update(
                    cameraMode.getMode() === 'maverick' || following()
                );
            if (e.code === 'KeyX') toggle();
            if (e.code === 'KeyU') {
                edgePan.set(0, 0);
                followHeld = true;
                if (following()) mouseLook.update(true);
            }
        },
        events
    );
    window.addEventListener(
        'keyup',
        (e) => {
            if (e.code === 'KeyU') {
                edgePan.set(0, 0);
                followHeld = false;
            }
        },
        events
    );
    window.addEventListener('flight-input-clear', clear, events);
    window.addEventListener('blur', clear, events);
    canvas.addEventListener(
        'wheel',
        (e) => {
            if (!wasTV || following() || !canUse() || e.ctrlKey || !e.deltaY)
                return;
            e.preventDefault();
            if (e.timeStamp - lastWheel > 180 || wheel * e.deltaY < 0)
                wheel = 0;
            lastWheel = e.timeStamp;
            wheel +=
                e.deltaY *
                (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
            if (Math.abs(wheel) >= 40) {
                tv.magnify(wheel);
                wheel = 0;
            }
        },
        { ...events, passive: false }
    );
    // Pointer lock can suppress contextmenu. Handle the actual button press
    // even when the hidden pointer is over a HUD control in fallback mode.
    /** @param {MouseEvent} e */
    function cancelWithMouse(e) {
        if (e.type === 'mousedown' && e.button !== 2) return;
        if (
            !root.classList.contains('tv-active') ||
            !canUse() ||
            (e.target !== canvas && !mouseLook.panning)
        )
            return;
        e.preventDefault();
        cancel();
    }
    window.addEventListener('mousedown', cancelWithMouse, {
        ...events,
        capture: true
    });
    window.addEventListener('contextmenu', cancelWithMouse, {
        ...events,
        capture: true
    });
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (
                e.pointerType !== 'touch' ||
                (!wasTV && !following()) ||
                !canUse() ||
                touches.size >= (following() ? 1 : 2)
            )
                return;
            touches.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
            canvas.setPointerCapture(e.pointerId);
            if (touches.size === 2) {
                const [a, b] = touches.values();
                pinchSpan = a.distanceTo(b);
            }
        },
        events
    );
    /** @param {PointerEvent} e */
    function endTouch(e) {
        touches.delete(e.pointerId);
    }
    canvas.addEventListener('pointerup', endTouch, events);
    canvas.addEventListener('pointercancel', endTouch, events);
    canvas.addEventListener('lostpointercapture', endTouch, events);
    // Without native pointer lock the pointer can cross HUD elements or
    // leave the viewport entirely. Keep the last outward pan until it moves
    // back, Esc releases it, or the window loses focus.
    /** @param {MouseEvent} e */
    function updateEdge(e) {
        if (mouseLook.locked()) return;
        edgePan.set(
            e.clientX < 24 && e.movementX <= 0
                ? -1
                : e.clientX > innerWidth - 24 && e.movementX >= 0
                  ? 1
                  : 0,
            e.clientY < 24 && e.movementY <= 0
                ? -1
                : e.clientY > innerHeight - 24 && e.movementY >= 0
                  ? 1
                  : 0
        );
    }
    window.addEventListener(
        'mouseout',
        (e) => {
            if (!e.relatedTarget && mouseLook.panning && canUse())
                updateEdge(e);
        },
        events
    );
    window.addEventListener(
        'mousemove',
        (e) => {
            if ((!wasTV && !following()) || !mouseLook.panning || !canUse())
                return;
            updateEdge(e);
            if (following())
                latestView.orbit(e.movementX * 0.006, e.movementY * 0.005);
            else {
                const scale = e.shiftKey ? 0.00035 : 0.00155;
                tv.pan(e.movementX * scale, e.movementY * scale);
            }
        },
        { ...events, capture: true }
    );
    canvas.addEventListener(
        'pointermove',
        (e) => {
            const drag = touches.get(e.pointerId);
            if (!drag || (!wasTV && !following()) || !canUse()) return;
            const x = e.clientX - drag.x,
                y = e.clientY - drag.y;
            drag.set(e.clientX, e.clientY);
            if (touches.size === 2) {
                if (following()) return;
                // Only change magnification. Keep both positions current so
                // either finger can resume panning without a jump.
                const [a, b] = touches.values();
                const span = a.distanceTo(b);
                const step = 40; // CSS pixels per zoom stop
                const stops = Math.trunc((span - pinchSpan) / step);
                for (let i = 0; i < Math.abs(stops); i++) tv.magnify(stops);
                pinchSpan += stops * step;
                if (
                    (tv.zoom === 8 && span > pinchSpan) ||
                    (tv.zoom === 1 && span < pinchSpan)
                )
                    pinchSpan = span;
                return;
            }
            if (following()) latestView.orbit(x * 0.006, y * 0.005);
            else tv.pan(x * 0.002, y * 0.002);
        },
        events
    );
    /** @param {import('../flight/input.js').KeyboardState} k */
    function flightInput(k) {
        if (!level || cameraMode.getMode() !== 'maverick' || !state.isAirborne)
            return k;
        if (
            k.arrowUp ||
            k.arrowDown ||
            k.arrowLeft ||
            k.arrowRight ||
            k.a ||
            k.d ||
            k.stickRoll ||
            k.stickPitch ||
            k.stickRudder
        ) {
            level = false;
            return k;
        }
        return {
            ...k,
            stickPitch: T.MathUtils.clamp(-state.pitchAngle * 3, -0.6, 0.6)
        };
    }
    function action() {
        if (following() || root.classList.contains('following')) return;
        if (!missiles.count) {
            announce('Mavericks reloading');
            return;
        }
        if (!wasTV || cameraMode.getMode() !== 'maverick') {
            cameraMode.setMode('maverick');
            return;
        }
        if (!tv.lock) {
            if (tv.select(camera, mission.current())) {
                edgePan.set(0, 0);
                radio.chirp();
                messageTime = 0;
            } else
                announce(
                    tv.status === 'OUT OF RANGE'
                        ? 'Lock below ' + TV_LOCK_RANGE / 1000 + ' km'
                        : 'No lock'
                );
        } else if (
            airplane.position.distanceTo(tv.lock.position) >= TV_LOCK_RANGE
        ) {
            tv.cancel();
            announce('Out of range');
        } else if (state.isAirborne && missiles.launch(tv.lock)) {
            latestView = missiles;
            tv.cancel();
            if (!missiles.count) leaveTV();
            announce(
                touchLayout.matches
                    ? 'Maverick away'
                    : 'Maverick away · Hold U to follow'
            );
        } else announce('Launch unavailable');
    }
    /** @param {number} dt @param {import('../flight/input.js').KeyboardState} k */
    function step(dt, k) {
        if (state.isCrashed) {
            if (!crashed) {
                crashed = true;
                leaveTV();
                clear();
                missiles.reset(preset.missiles);
                resetFollow();
                radio.stop();
            }
            bombing.step(state, false, dt);
            return;
        }
        if (!picker.hidden && (state.isAirborne || state.thrust > 0 || k.w))
            ready();
        elapsed += dt;
        messageTime -= dt;
        mission.step(dt);
        if (priorRound !== mission.round) {
            priorRound = mission.round;
            bombing.sim.clearActive();
            tv.reset();
        }
        const pulse = !!k.bombPresses;
        if (!k.space) blocked = false;
        const wasFollowing = following();
        missiles.step(dt);
        if (guided && pulse && !blocked && canUse()) action();
        bombing.step(
            state,
            !guided && !blocked && k.space,
            dt,
            !guided && pulse && !blocked && canUse(),
            following() ? camera.position : undefined
        );
        if (bombView.step(bombing.sim.latest, dt)) latestView = bombView;
        if (wasFollowing && !latestView.canFollow) {
            followHeld = false;
            edgePan.set(0, 0);
        }
        if (k.bombPresses) k.bombPresses--;
    }
    /** @param {boolean} active */
    function suspend(active) {
        if (active === suspended) return;
        suspended = active;
        if (active) {
            leaveTV();
            clear();
            radio.stop();
            picker.hidden = true;
        }
        setRangeMap(world, active ? null : mission);
        available();
    }
    /** @param {HTMLElement} pin @param {T.Vector3} p @param {string} text */
    function marker(pin, p, text, edge = false) {
        vector.copy(p);
        vector.y += 6;
        vector.project(camera);
        const behind = vector.z > 1;
        // The Phantom coaming starts just below mid-screen. If every
        // individual pin is behind it, show one direction at the glass edge.
        const cockpit = cameraMode.getMode() === 'cockpit';
        if (
            !edge &&
            (behind ||
                Math.abs(vector.x) > 0.96 ||
                Math.abs(vector.y) > 0.9 ||
                (cockpit && vector.y < -0.1))
        ) {
            pin.hidden = true;
            return;
        }
        let x = vector.x,
            y = vector.y;
        if (behind) {
            x = -x;
            y = -y;
            if (Math.abs(x) < 0.01) y = -1;
        }
        // Leave the full objective label clear of the touch controls.
        const inset = touchLayout.matches ? (x > 0 ? 205 : 245) : 88;
        const limitX = edge
            ? T.MathUtils.clamp(1 - (2 * inset) / window.innerWidth, 0.1, 0.87)
            : 0.87;
        const limitY = cockpit && y < 0 ? 0.1 : 0.7;
        const factor = Math.max(1, Math.abs(x) / limitX, Math.abs(y) / limitY);
        const outside = edge && (factor > 1 || behind);
        pin.hidden = false;
        pin.style.left = 50 + (50 * x) / factor + '%';
        const top = 50 - (50 * y) / factor + '%';
        // Only the directional beacon can move. Keep target pins on the scene.
        pin.style.top =
            edge && touchLayout.matches
                ? `max(${top}, var(--beacon-top))`
                : top;
        pin.classList.toggle('distant-target', !text);
        pin.textContent = text ? (outside ? '➤ ' : '◇ ') + text : '◇';
        if (outside) {
            const angle = Math.atan2(-y, x);
            pin.textContent =
                ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][
                    (Math.round((angle * 4) / Math.PI) + 8) % 8
                ] +
                ' ' +
                text;
        }
    }
    /** @param {number} dt @param {boolean} photo */
    function render(dt, photo) {
        radio.update(paused() || document.hidden || !document.hasFocus());
        missiles.render(
            state.isCrashed ||
                (!photo && !suspended && cameraMode.getMode() === 'cockpit')
        );
        root.hidden = state.isCrashed || suspended || photo;
        statusBar.hidden = root.hidden || !picker.hidden;
        weapon.hidden = root.hidden || !preset.missiles;
        const live = !root.hidden;
        const mode = cameraMode.getMode();
        const viewing = live && mode === 'maverick';
        if (live && following() && edgePan.lengthSq() && canUse())
            latestView.orbit(edgePan.x * dt * 1.8, edgePan.y * dt * 1.2);
        const center = followPosition();
        const tracking = center !== null && latestView.follow(camera);
        models(center ?? airplane.position, elapsed, viewing && !tracking);
        elapsed = 0;
        mouseLook.update(
            (viewing || tracking) && document.hasFocus() && canUse()
        );
        root.classList.toggle('following', tracking);
        canvas.classList.toggle('tv-picture', viewing && !tracking);
        root.classList.toggle('tv-active', viewing && !tracking);
        if (!live) return false;
        if (!viewing && wasTV) leaveTV();
        if (!viewing) returnMode = mode;
        else if (!wasTV) messageTime = 0;
        if (viewing && !tracking) {
            if (!tv.lock && edgePan.lengthSq() && canUse())
                tv.pan(edgePan.x * dt * 0.57, edgePan.y * dt * 0.57);
            if (tv.update(camera, airplane, dt)) announce('Lock lost');
            wasTV = true;
            root.classList.toggle('tv-locked', !!tv.lock);
            legend.textContent = tv.lock
                ? 'LOCKED · ' +
                  tv.lock.name +
                  ' · ' +
                  formatBeaconDistance(
                      airplane.position.distanceTo(tv.lock.position)
                  ) +
                  '  /  Launch'
                : tv.status === 'OUT OF RANGE' && tv.focus
                  ? 'OUT OF RANGE · ' +
                    formatBeaconDistance(airplane.position.distanceTo(tv.focus))
                  : tv.status + '  /  Lock';
            legend.textContent = tv.zoom + '× · ' + legend.textContent;
            if (mouseLook.free) legend.textContent += ' · Click to pan';
            assist.setAttribute('aria-pressed', String(level));
            assist.textContent = level ? 'Level on' : 'Level';
            el('.tv-cancel').hidden = !tv.lock;
        }
        if (!picker.hidden && mode !== 'chase') ready();
        if (!picker.hidden && mode === 'chase' && !tracking) {
            camera.position
                .set(17, 2.1, 13)
                .applyQuaternion(airplane.quaternion)
                .add(airplane.position);
            camera.lookAt(
                vector.copy(airplane.position).add(new T.Vector3(0, -1.7, 0))
            );
            camera.fov = 43;
            camera.updateProjectionMatrix();
            camera.userData.flightMode = 'preview';
        }
        camera.updateMatrixWorld();
        const d = mission.objective.distanceTo(airplane.position);
        root.classList.toggle('tight-targets', viewing && d / tv.zoom > 3500);
        const distance = formatBeaconDistance(d);
        const objectiveLabel =
            (mission.cleared === 6 ? 'Pasteur' : 'Range') + ' · ' + distance;
        const mobile = touchLayout.matches;
        const name = mission.complete
            ? 'Mission successful'
            : mission.cleared === 6
              ? 'Pasteur'
              : (mobile ? 'Range ' : 'Southern Range · ') +
                mission.cleared +
                '/6';
        change.hidden =
            !picker.hidden ||
            state.isAirborne ||
            state.speed > 0.01 ||
            !world.onRunway(state.position.x, state.position.z);
        const separator = !mobile ? '  /  ' : change.hidden ? ' · ' : '\n';
        const caption = name + separator + distance;
        if (status.textContent !== caption) status.textContent = caption;
        if (!picker.hidden && state.speed > 0.01) ready();
        message.hidden = messageTime <= 0 || !picker.hidden;
        follow.hidden = !latestView.canFollow;
        follow.textContent = tracking
            ? latestView.flying
                ? 'Follow · Look around'
                : 'Impact'
            : mobile
              ? 'Hold to follow'
              : 'Hold U · Follow';
        const b = bombing.sim;
        if (preset.missiles) {
            weapon.disabled = preset.id !== 'mixed';
            bombRow.toggleAttribute('hidden', !preset.bombs);
            bombRow.classList.toggle('selected', !guided);
            missileRow.classList.toggle('selected', guided);
            const bombs = b.reload
                ? Math.ceil(b.reload) + ' s'
                : String(b.remaining);
            const stores = missiles.reload
                ? Math.ceil(missiles.reload) + ' s'
                : String(missiles.count);
            if (bombCount.textContent !== bombs) bombCount.textContent = bombs;
            if (missileCount.textContent !== stores)
                missileCount.textContent = stores;
        }
        const actionName = guided
            ? tv.lock
                ? 'Launch'
                : viewing
                  ? 'Lock'
                  : 'TV view'
            : 'Drop bomb';
        if (fire && fire.textContent !== actionName) {
            fire.textContent = actionName;
            fire.setAttribute('aria-label', actionName);
        }
        for (const pin of pins) {
            pin.hidden = true;
            pin.classList.remove('locked-target');
        }
        if (picker.hidden && !tracking && !mission.complete) {
            if (!viewing && (mission.cleared === 6 || d > 3700))
                marker(pins[6], mission.objective, objectiveLabel, true);
            else {
                let visible = false;
                for (const [i, t] of mission.current().entries()) {
                    if (t.damage === t.max) continue;
                    if (
                        viewing &&
                        airplane.position.distanceTo(t.position) > TV_VIEW_RANGE
                    )
                        continue;
                    const label = t.id === 7 ? objectiveLabel : String(t.id);
                    const pin = pins[i];
                    if (tv.lock === t) {
                        // The tracked object stays at the reticle center. Keep
                        // its ID on the frame, clear of the actual object.
                        pin.hidden = false;
                        pin.classList.remove('distant-target');
                        pin.classList.add('locked-target');
                        pin.style.left = pin.style.top = '50%';
                        pin.textContent = '◆ ' + label;
                    } else {
                        const compact =
                            viewing && t.id !== 7 && d / tv.zoom > 6000;
                        marker(pin, t.position, compact ? '' : label);
                    }
                    if (!pin.hidden) visible = true;
                }
                if (!visible && !viewing)
                    marker(pins[6], mission.objective, objectiveLabel, true);
            }
        }
        return viewing || tracking || !picker.hidden;
    }
    select(preset);
    picker.hidden = automated || state.isAirborne;
    scene.userData.rangeCheckpoint = () => ({
        progress: mission.checkpoint(),
        preset: preset.id,
        guided,
        bombs: bombing.sim.remaining,
        bombReload: bombing.sim.reload,
        missiles: missiles.count,
        missileReload: missiles.reload
    });
    const saved = scene.userData.savedRange;
    delete scene.userData.savedRange;
    const loadout = presets.find((p) => p.id === saved?.preset);
    if (loadout && mission.restore(saved.progress)) {
        select(loadout);
        bombing.sim.restoreStores(saved.bombs, saved.bombReload);
        missiles.restoreStores(saved.missiles, saved.missileReload);
        if (loadout.id === 'mixed') guided = !!saved.guided;
        picker.hidden = briefed = true;
        available();
    }
    setRangeMap(world, mission);
    return {
        reset,
        step,
        render,
        suspend,
        available,
        flightInput,
        mission,
        tv,
        missiles,
        select,
        ready,
        /** @param {T.WebGLRenderer} renderer */
        cockpitPicture(renderer) {
            return preview(
                renderer,
                scene,
                airplane,
                guided &&
                    missiles.count > 0 &&
                    state.isAirborne &&
                    !suspended &&
                    !following()
            );
        },
        get followPosition() {
            return followPosition();
        },
        get followPreview() {
            return latestView === missiles && !root.hidden && !following()
                ? missiles.followPreview
                : null;
        },
        get followVelocity() {
            return latestView === missiles && following()
                ? missiles.followVelocity
                : null;
        },
        get following() {
            return following();
        },
        get speaking() {
            return radio.speaking;
        },
        get guided() {
            return guided;
        },
        dispose() {
            abort.abort();
            canvas.classList.remove('tv-picture');
            radio.stop();
            restoreHeader();
            statusBar.remove();
            weapon.remove();
            root.remove();
            option.remove();
            setRangeMap(world, null);
        }
    };
}
