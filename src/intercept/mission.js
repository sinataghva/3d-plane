import { createDeparture } from './departure.js';
import { createTactical } from './tactical.js';
import { createLinkMap } from './linkMap.js';
import { createLinkCockpit } from './linkCockpit.js';
import { createGame } from './game.js';
import { createActors } from './actors.js';
import { bindMicaFollow } from './micaFollow.js';
import { createHud } from './hud.js';
import { createContacts } from './contacts.js';
import { markers } from './markers.js';
import { flightMarkers } from '../map/geographicMap.js';
import { createSeekerAudio } from './tones.js';
import { createRadio } from './radio.js';

/** @param {import('../scenery/geography.js').Geography} world
 * @param {import('three').Scene} scene @param {import('three').PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas @param {import('three').Object3D} airplane
 * @param {import('../flight/physics.js').PlaneState} plane
 * @param {import('./types').Mode} mode @param {URLSearchParams} options
 * @param {import('./types').Point[]} [stations] */
export async function createMission(
    world,
    scene,
    camera,
    canvas,
    airplane,
    plane,
    mode,
    options,
    stations
) {
    const base = import.meta.env.BASE_URL;
    const [radio, actors] = await Promise.all([
        createRadio(base + 'audio/provence/'),
        createActors(scene, camera, canvas, airplane)
    ]);
    const tones = createSeekerAudio();
    const seed = options.has('seed')
        ? Number(options.get('seed'))
        : Math.floor(Math.random() * 4294967296);
    const game = createGame({
            mode,
            seed,
            plane,
            world,
            stations,
            missDemo: options.get('miss') === '1'
        }),
        state = game.state;
    const contacts = createContacts(world, camera, canvas, plane),
        aims = contacts.sample(state);
    const rehearsal =
        import.meta.env.DEV &&
        ['radar', 'visual', 'homing', 'rack'].includes(mode);
    const squad =
        mode === 'endless'
            ? { departure: createDeparture(world), fire: game.fireFriendly }
            : undefined;
    const link = createTactical(
        world,
        plane,
        state,
        aims,
        seed,
        rehearsal,
        squad
    );
    const { picture } = link;
    const tacticalMap = createLinkMap(plane, picture);
    flightMarkers.set(plane, markers(state, aims, picture));
    let cold = true,
        blocked = false,
        held = false,
        pending = false,
        mustRelease = false,
        last = 0,
        elapsed = 0;
    function action() {
        if (
            !blocked &&
            !follow.active() &&
            !plane.isCrashed &&
            !held &&
            !mustRelease &&
            state.status === 'running' &&
            !document.querySelector('dialog[open]')
        )
            pending = true;
    }
    function cancel() {
        mustRelease ||= held;
        pending = held = false;
        game.cancel();
        tones.stop();
    }
    /** @param {KeyboardEvent} event */
    function key(event) {
        if (
            event.repeat ||
            event.isComposing ||
            (event.target instanceof HTMLElement &&
                (event.target.isContentEditable ||
                    event.target.matches('input, textarea, select'))) ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            blocked
        )
            return;
        if (
            event.code === 'KeyU' &&
            !document.querySelector('dialog[open], #scenery-loading')
        ) {
            event.preventDefault();
            follow.hold();
        }
        if (event.code === 'Space' && !held) action();
        if (event.key === 'Escape') cancel();
    }
    window.addEventListener('keydown', key, true);
    function clear() {
        follow.release();
        cancel();
    }
    window.addEventListener('blur', clear);
    window.addEventListener('flight-input-clear', clear);
    const hud = createHud(
        canvas,
        mode,
        action,
        () => document.getElementById('restart-button')?.click(),
        cancel,
        contacts.friendlyAims,
        picture,
        plane
    );
    const follow = bindMicaFollow(canvas, hud.follow);
    const releaseCockpit = createLinkCockpit(plane, picture, camera, hud.cycle);
    /** @param {number} dt @param {boolean} trigger */
    function advance(dt, trigger) {
        game.step(
            dt,
            aims,
            trigger,
            follow.active() ? follow.track.position : null
        );
        follow.step(state.shots, dt, state.wrecks);
        link.move();
    }
    const map = document.getElementById('world-map');
    const api = {
        stats: () => ({
            seed,
            mode,
            state,
            aims,
            friendlyAims: contacts.friendlyAims,
            picture,
            support: link.status(),
            actors: actors.stats(),
            following: follow.active(),
            caption: radio.caption,
            elapsed
        }),
        action,
        cancel
    };
    if (options.get('automation') === '1')
        Object.assign(window, { gulfGame: api });
    return {
        friends: link.friends,
        /** @param {boolean} hidden */
        prepareView(hidden) {
            follow.restore(camera);
            if (hidden || plane.isCrashed || map?.hasAttribute('open'))
                follow.release();
            return follow.active();
        },
        get followPosition() {
            return follow.active() ? follow.track.position : null;
        },
        get followVelocity() {
            return follow.active() ? follow.track.velocity : null;
        },
        get followPreview() {
            return follow.active() ? null : follow.track.preview;
        },
        get finished() {
            return state.status !== 'running';
        },
        get speaking() {
            return !!radio.caption;
        },
        get seeker() {
            return state.lock !== 'idle';
        },
        reset() {
            clear();
            follow.track.reset();
            game.reset();
            actors.reset();
            contacts.reset();
            link.reset();
            tacticalMap.reset();
            radio.reset();
            last = elapsed = 0;
            blocked = false;
        },
        /** @param {number} dt @param {boolean} pressed */
        step(dt, pressed) {
            if (state.status !== 'running') {
                elapsed = Math.min(18, elapsed + dt);
                game.step(
                    dt,
                    aims,
                    false,
                    follow.active() ? follow.track.position : null
                );
                follow.step(state.shots, dt, state.wrecks);
                return;
            }
            if (!pressed) mustRelease = false;
            if (plane.isCrashed) {
                cancel();
                advance(dt, false);
                return;
            }
            if (blocked) {
                mustRelease = pressed;
                return;
            }
            // Opening the live map hides the seeker. Keep the clock and
            // in-flight shots advancing without allowing a hidden launch.
            if (map?.hasAttribute('open') || follow.active()) {
                cancel();
                mustRelease = pressed;
                advance(dt, false);
                return;
            }
            advance(dt, pending || (pressed && !held && !mustRelease));
            pending = false;
            held = pressed;
        },
        /** @param {boolean} cockpit @param {boolean} hidden
         * @param {{maverickLaunch:(side:number)=>void,bombImpact:(kind:'ground',distance:number)=>void}} audio */
        render(cockpit, hidden, audio) {
            blocked = hidden || plane.isCrashed;
            if (blocked) cancel();
            const time = state.time + elapsed;
            const silent = blocked || !document.hasFocus();
            radio.update(time, silent);
            tones.update(state.lock, silent);
            contacts.sample(state, picture.sensors);
            link.sample();
            // Radar, visual spotting and acquisition belong to the pilot.
            // Cull and draw missiles and burst effects from the actual eye.
            follow.render(camera);
            actors.update(elapsed ? { ...state, time } : state);
            if (cold) {
                cold = false;
                actors.warm();
            }
            for (const cue of state.events) {
                if (cue.id <= last) continue;
                last = cue.id;
                if (time - cue.time > 5) continue;
                if (
                    cue.kind === 'launch' &&
                    (!cue.shooter || cue.shooter === 'P6')
                )
                    audio.maverickLaunch(state.ammo % 2 ? -1 : 1);
                if (cue.kind === 'kill' || cue.kind === 'impact') {
                    const p = follow.active()
                        ? camera.position
                        : plane.position;
                    audio.bombImpact(
                        'ground',
                        Math.hypot(p.x - cue.x, p.y - cue.y, p.z - cue.z)
                    );
                }
                radio.cue(cue, state.score);
            }
            if (squad && !blocked) radio.patrol(picture);
            hud.update(
                state,
                aims,
                cockpit,
                radio.caption,
                blocked,
                elapsed,
                follow.active()
            );
            picture.range = hud.range;
        },
        dispose() {
            window.removeEventListener('keydown', key, true);
            window.removeEventListener('blur', clear);
            window.removeEventListener('flight-input-clear', clear);
            follow.dispose();
            tacticalMap.dispose();
            releaseCockpit();
            flightMarkers.delete(plane);
            actors.dispose();
            hud.dispose();
            tones.stop();
            radio.dispose();
            Reflect.deleteProperty(window, 'gulfGame');
        }
    };
}
