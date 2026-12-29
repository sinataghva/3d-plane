import { sightTarget } from './glass.js';
import { trackName } from './linkChart.js';
import { APERTURE } from './contacts.js';
import { createScope, distanceLabel, nextRange } from './scope.js';
import { WAVE_INTERVAL } from './waves.js';
import './hud.css';

/** @typedef {import('./types').Aim} Aim */
/** @typedef {import('./types').Game} Game */
/** @typedef {{x:number,y:number,id:string}} Friend */

/** @param {HTMLElement} el @param {string} text */
function write(el, text) {
    if (el.textContent !== text) el.textContent = text;
}
/** @param {HTMLElement} el @param {number} x @param {number} y */
function project(el, x, y) {
    el.style.left = (100 * x).toFixed(3) + '%';
    el.style.top = (100 * y).toFixed(3) + '%';
}
/** @param {number} seconds */
export function missionClock(seconds) {
    return (
        Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    );
}
/** Match the fixed tick at the boundary, including accumulated rounding error.
 * @param {Pick<Game,'time'|'wave'>} game */
export function nextWave(game) {
    const remaining = Math.max(1, game.wave) * WAVE_INTERVAL - game.time;
    return Math.max(0, Math.ceil(remaining - 1e-7));
}

/** A manual selection displays the track's own course and speed.
 * @param {import('./types').Report|undefined} report */
export function trackCue(report) {
    if (!report) return '';
    const track = 'L16  ' + trackName(report.id) + '  ·  ';
    if (report.age) return track + 'LOST';
    const heading = String(Math.round(report.heading) % 360).padStart(3, '0');
    return (
        track + heading + '°  ·  ' + Math.round(report.speed * 3.6) + ' km/h'
    );
}

/** A heading-relative arrow and a north-referenced bearing to the nearest
 * live assignment. Read reports only. Never select a track or steer the seeker.
 * @param {Pick<import('./types').Tactical,'tracks'|'sensors'>} picture */
export function assignmentCue(picture) {
    const own = picture.sensors.find((s) => s.id === 'P6');
    if (!own) return '';
    let nearest,
        range = Infinity;
    for (const track of picture.tracks) {
        if (track.owner !== 'P6' || track.age || track.engaged) continue;
        const distance =
            (track.x - own.x) ** 2 +
            (track.z - own.z) ** 2 +
            (track.y - own.y) ** 2;
        if (distance < range) {
            nearest = track;
            range = distance;
        }
    }
    if (!nearest) return '';
    const bearing = Math.atan2(nearest.x - own.x, own.z - nearest.z);
    const degrees = (Math.round((bearing * 180) / Math.PI) + 360) % 360;
    const relative = bearing + own.yaw - Math.PI / 2;
    const arrow = '↑↗→↘↓↙←↖'[Math.round((relative * 4) / Math.PI) & 7];
    return `${arrow}  ${trackName(nearest.id)}  ·  BRG ${String(degrees).padStart(3, '0')}°  ·  ${distanceLabel(Math.sqrt(range))}`;
}

/** @param {import('./types').Friendly[]} sensors */
export function taxiCue(sensors) {
    const pilot = sensors.find((s) => s.id === 'P6');
    const phase = sensors.find((s) => s.id === 'P5')?.phase;
    const waiting = phase === 'taxi' || phase === 'roll';
    // The connector approaches the runway at right angles. Once aligned,
    // remove the turn instruction even if the player is still rolling slowly.
    if (pilot && Math.cos(pilot.yaw - (143 * Math.PI) / 180) > 0.98)
        return waiting ? '31L · Wait for P5' : '31L · Rotate at 230 km/h';
    return waiting
        ? 'P6 · Follow P5 · Left onto 31L'
        : '31L · Turn left to 307°';
}

/** Keep all visible callsigns legible when the queue is viewed end-on.
 * The marker is 30 CSS px wide plus about 22 px per additional callsign.
 * @param {Friend[]} friends @param {number} width @param {number} height */
export function friendlyLabels(friends, width, height) {
    if (friends.length < 2) return friends;
    const groups = friends.map((f) => ({ ...f, count: 1 }));
    for (let i = 0; i < groups.length; i++) {
        const a = groups[i];
        for (let j = i + 1; j < groups.length; j++) {
            const b = groups[j];
            const count = a.count + b.count;
            if (
                Math.abs(a.x - b.x) * width >= 32 + 11 * (count - 2) ||
                Math.abs(a.y - b.y) * height >= 34
            )
                continue;
            a.x = (a.x * a.count + b.x * b.count) / count;
            a.y = (a.y * a.count + b.y * b.count) / count;
            a.id += ' ' + b.id;
            a.count = count;
            groups.splice(j, 1);
            // A wider label can now reach a previously separate neighbour.
            i = -1;
            break;
        }
    }
    return groups;
}

/** @param {HTMLCanvasElement} canvas @param {import('./types').Mode} mode
 * @param {()=>void} action @param {()=>void} retry @param {()=>void} [cancel]
 * @param {Friend[]} [friendlyAims]
 * @param {import('./types').Tactical} [picture]
 * @param {Pick<import('../flight/physics.js').PlaneState,'isAirborne'|'speed'>} [plane] */
export function createHud(
    canvas,
    mode,
    action,
    retry,
    cancel,
    friendlyAims = [],
    picture,
    plane
) {
    const weapons = !['visual', 'radar', 'impact'].includes(mode);
    const hud = document.createElement('section');
    hud.id = 'gulf-hud';
    hud.setAttribute('aria-label', 'Provence flight instruments');
    hud.hidden = true;
    hud.innerHTML = `
    <div id="gulf-strip">
        <div id="gulf-wave">Wave <b></b></div>
        <div id="gulf-next" title="Time until the next wave">Next <b></b></div>
        <div id="gulf-sector" aria-label="Your assigned sector">Sector <b></b></div>
        <div id="gulf-down" aria-label="Drones you shot down">You <b></b></div>
        <div id="gulf-team" aria-label="Squadron total including your kills">Team <b></b></div>
        <div id="gulf-hits" aria-label="Ground impacts">Hits <b></b></div>
        <div id="gulf-rack">MICA <b></b></div>
        <div id="gulf-study"></div>
        <button id="gulf-action" type="button" aria-keyshortcuts="Space"><kbd>Space</kbd><b></b></button>
        <button id="gulf-cancel" type="button" aria-label="Cancel search" aria-keyshortcuts="Escape" hidden><kbd>Esc</kbd>Cancel</button>
    </div>
    <button id="gulf-follow" type="button" aria-keyshortcuts="U" aria-label="Hold to follow MICA" hidden>Hold <kbd>U</kbd> to follow</button>
    <div id="gulf-cue" hidden></div>
    <div id="gulf-caption" role="status" lang="fr" hidden></div>
    <div id="gulf-markers" aria-hidden="true"></div>
    <div id="gulf-search" aria-hidden="true"></div>
    <div id="gulf-track" aria-hidden="true"><span></span></div>
    <div id="gulf-result" hidden>
      <small></small>
      <strong role="status"></strong>
      <div></div>
      <button id="gulf-retry" type="button">Retry</button>
    </div>`;
    /** @param {string} selector */
    const el = (selector) =>
        /** @type {HTMLElement} */ (hud.querySelector('#gulf-' + selector));
    const wave = el('wave b'),
        next = el('next b'),
        sector = el('sector b'),
        down = el('down'),
        team = el('team'),
        total = el('team b'),
        hitCount = el('hits'),
        score = el('down b'),
        hits = el('hits b'),
        ammo = el('rack b'),
        command = el('action b'),
        fire = /** @type {HTMLButtonElement} */ (el('action')),
        stop = el('cancel'),
        captionBox = el('caption'),
        cue = el('cue'),
        markers = el('markers'),
        track = el('track'),
        info = el('track span'),
        result = el('result'),
        summary = el('result small'),
        title = el('result strong'),
        outcome = el('result div');
    el('wave').hidden = mode !== 'endless' && mode !== 'wave';
    const timer = el('next');
    timer.hidden = mode !== 'endless';
    const squadron = mode === 'endless' && !!picture;
    el('sector').hidden = team.hidden = !squadron;
    let countdown = -1;
    let lastScore = 0,
        lastTeam = 0,
        lastHits = 0;
    let scoreAt = -Infinity,
        teamAt = -Infinity,
        hitAt = -Infinity;
    el('study').hidden = weapons;
    el('study').textContent = mode === 'visual' ? 'Visual only' : 'Radar only';
    if (mode === 'impact') el('study').textContent = 'Impact';
    for (const id of ['rack', 'action']) el(id).hidden = !weapons;
    for (const id of ['hits', 'down'])
        el(id).hidden = !weapons && mode !== 'impact';
    fire.addEventListener('click', action);
    if (cancel) stop.addEventListener('click', cancel);
    el('retry').addEventListener('click', retry);
    const radar = document.createElement('canvas');
    radar.id = 'gulf-radar';
    radar.setAttribute('role', 'img');
    radar.title =
        'AESA · 160 km · ±70° azimuth and elevation · amber circle for nearest available, red for lock, hollow yellow for missile in flight';
    const scope = mode !== 'visual' ? createScope(radar) : null;
    const scale = document.createElement('button');
    scale.type = 'button';
    scale.id = 'gulf-range';
    scale.setAttribute('aria-keyshortcuts', 'Q');
    scale.innerHTML = '<kbd>Q</kbd><b></b><span aria-hidden="true">↻</span>';
    const label = /** @type {HTMLElement} */ (scale.querySelector('b'));
    function showRange() {
        if (!scope) return;
        const metres = scope.range;
        scale.dataset.km = String(metres / 1000);
        write(label, distanceLabel(metres));
        scale.title =
            'Radar scale ' +
            distanceLabel(metres) +
            '. Switch to ' +
            distanceLabel(nextRange(metres)) +
            ' (Q)';
        scale.setAttribute('aria-label', scale.title);
    }
    const interior = document.getElementById('cockpit-overlay');
    function cycle() {
        const control = hud.classList.contains('glass') ? hud : scale;
        if (
            hud.hidden ||
            document.hidden ||
            document.querySelector('dialog[open]') ||
            !control.getClientRects().length ||
            getComputedStyle(control).visibility !== 'visible'
        )
            return;
        scope?.cycle();
        showRange();
    }
    /** @param {KeyboardEvent} event */
    function shortcut(event) {
        if (
            event.key.toLowerCase() !== 'q' ||
            event.repeat ||
            event.defaultPrevented ||
            event.isComposing ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
        )
            return;
        const target = event.target;
        if (
            target instanceof HTMLElement &&
            (target.isContentEditable ||
                target.matches('input,textarea,select'))
        )
            return;
        cycle();
    }
    if (scope) {
        const panel = document.createElement('div');
        panel.id = 'gulf-scope';
        panel.append(radar, scale);
        hud.append(panel);
        showRange();
        scale.addEventListener('click', cycle);
        window.addEventListener('keydown', shortcut);
    }
    let width = canvas.clientWidth,
        height = canvas.clientHeight;
    const resize = () => {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        // Keep the seeker aperture in CSS pixels, independent of quality tier.
        hud.style.setProperty(
            '--diameter',
            2 * APERTURE * Math.min(width, height) + 'px'
        );
    };
    const strip = el('strip');
    const observer = new ResizeObserver((entries) => {
        resize();
        for (const { target, contentRect } of entries)
            if (target === strip && contentRect.width > 0) {
                hud.classList.toggle(
                    'compact',
                    contentRect.width < (squadron ? 264 : 184)
                );
                hud.classList.toggle(
                    'narrow',
                    squadron && contentRect.width < 140
                );
            }
    });
    observer.observe(canvas);
    observer.observe(strip);
    resize();
    document.body.append(hud);
    let lastTime = 0;
    /** @param {number} i @param {number} x @param {number} y @param {string} kind */
    function marker(i, x, y, kind, label = '') {
        let item = /** @type {HTMLElement|null} */ (markers.children[i]);
        if (!item) {
            item = document.createElement('i');
            markers.append(item);
        }
        if (item.className !== kind) item.className = kind;
        write(item, label);
        project(item, x, y);
    }
    return {
        cycle,
        follow: el('follow'),
        get range() {
            return scope?.range ?? 160000;
        },
        /** @param {Game} game @param {Aim[]} aims @param {boolean} cockpit
         * @param {string} caption @param {boolean} hidden */
        update(
            game,
            aims,
            cockpit,
            caption,
            hidden,
            elapsed = 2,
            following = false
        ) {
            if (game.time < lastTime) {
                lastScore = lastTeam = lastHits = 0;
                scoreAt = teamAt = hitAt = -Infinity;
                scope?.reset();
                showRange();
            }
            lastTime = game.time;
            if (hud.hidden !== hidden) hud.hidden = hidden;
            if (hidden) return;
            const ended = game.status !== 'running';
            const lock = ended || !weapons ? 'idle' : game.lock;
            const target =
                lock === 'locked'
                    ? aims.find((a) => a.id === game.targetId)
                    : null;
            if (hud.dataset.lock !== lock) hud.dataset.lock = lock;
            hud.classList.toggle('following', following);
            hud.classList.toggle('cockpit', cockpit);
            const glass = cockpit && interior?.dataset.interior === 'rafale';
            hud.classList.toggle('glass', glass);
            hud.classList.toggle('ended', ended);
            hud.classList.toggle('critical', game.impacts >= game.limit);
            const waiting = game.reload > 0;
            // Separate elements prevent a press on Cancel turning into a
            // Launch if the seeker locks before the finger lifts.
            const stopping = !!cancel && lock === 'seeking';
            if (stop.hidden === stopping) stop.hidden = !stopping;
            if (weapons && fire.hidden !== stopping) fire.hidden = stopping;
            write(wave, String(Math.max(1, game.wave)));
            if (mode === 'endless') {
                const seconds = nextWave(game);
                if (seconds !== countdown) {
                    countdown = seconds;
                    write(next, missionClock(seconds));
                    timer.classList.toggle('imminent', seconds <= 10);
                }
            }
            if (game.score > lastScore) scoreAt = game.time;
            if (squadron) {
                write(
                    sector,
                    picture.sectors.find((s) => s.pilot === 'P6')?.zone ?? '—'
                );
                if (game.teamScore > lastTeam) teamAt = game.time;
                lastTeam = game.teamScore;
                team.classList.toggle('confirmed', game.time - teamAt < 1.4);
                write(total, String(game.teamScore));
            }
            if (game.impacts > lastHits) hitAt = game.time;
            lastScore = game.score;
            lastHits = game.impacts;
            down.classList.toggle('confirmed', game.time - scoreAt < 1.4);
            hitCount.classList.toggle('confirmed', game.time - hitAt < 1.4);
            write(score, String(game.score));
            write(hits, game.impacts + '/' + game.limit);
            write(
                ammo,
                waiting ? Math.ceil(game.reload) + 's' : String(game.ammo)
            );
            write(
                command,
                waiting
                    ? 'Reload'
                    : target
                      ? mode === 'lock'
                          ? 'Locked'
                          : 'Launch'
                      : lock === 'seeking'
                        ? 'Seeking'
                        : 'Lock'
            );
            const unavailable =
                waiting ||
                ended ||
                lock === 'seeking' ||
                (lock === 'locked' && mode === 'lock');
            if (fire.disabled !== unavailable) fire.disabled = unavailable;
            if (captionBox.hidden !== !caption) captionBox.hidden = !caption;
            write(captionBox, caption);
            const showResult = ended && !following && elapsed >= 1.8;
            if (result.hidden === showResult) result.hidden = !showResult;
            if (ended) {
                write(
                    summary,
                    (mode === 'endless' ? 'Wave ' + game.wave : 'Provence') +
                        '  ·  ' +
                        missionClock(Math.floor(game.time + 1e-7))
                );
                write(
                    title,
                    game.status === 'won'
                        ? 'Mission complete'
                        : 'Mission failed'
                );
                write(
                    outcome,
                    (squadron
                        ? `You ${game.score} · Team ${game.teamScore} · `
                        : game.score + ' shot down · ') +
                        game.impacts +
                        (game.impacts === 1 ? ' impact' : ' impacts')
                );
            }
            // Move the entire reticle and label together. Repainting fractional
            // left/top positions can leave thin strips of the old label behind.
            if (target || lock === 'seeking') {
                const x = Math.round((target?.x ?? 0.5) * width);
                const y = Math.round((target?.y ?? 0.5) * height);
                track.style.transform = `translate3d(${x}px, ${y}px, 0)`;
            }
            if (target) {
                write(info, 'LOCK  ' + distanceLabel(target.distance));
            } else if (lock === 'seeking') {
                write(info, '16 km');
            }
            // Radar-only contacts never receive a projected visual cue.
            // The glass already marks the current lock or latest active shot.
            const marked = glass ? sightTarget(game) : target?.id;
            let i = 0;
            for (const a of aims) {
                if (
                    !a.visual ||
                    a.id === marked ||
                    a.x < 0 ||
                    a.x > 1 ||
                    a.y < 0 ||
                    a.y > 1
                )
                    continue;
                const pending = game.shots.some((s) => s.targetId === a.id);
                marker(i++, a.x, a.y, pending ? 'engaged' : 'enemy');
            }
            for (const f of friendlyLabels(friendlyAims, width, height))
                marker(i++, f.x, f.y, 'friendly', f.id);
            while (markers.children.length > i)
                markers.lastElementChild?.remove();
            let text = '';
            if (!cockpit && !ended && picture && lock === 'idle') {
                const selected = picture.tracks.find(
                    (track) => track.id === picture.selected
                );
                if (selected) text = trackCue(selected);
                else if (squadron && plane && !plane.isAirborne) {
                    if (plane.speed < 0.32) text = taxiCue(picture.sensors);
                } else if (squadron) text = assignmentCue(picture);
            }
            if (cue.hidden === !!text) cue.hidden = !text;
            write(cue, text);
            scope?.draw(aims, game);
        },
        dispose() {
            window.removeEventListener('keydown', shortcut);
            scale.removeEventListener('click', cycle);
            scope?.dispose();
            observer.disconnect();
            hud.remove();
        }
    };
}
