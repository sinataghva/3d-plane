import { audioSettings } from '../audio/menuAudio.js';
import { areas, lines } from './lines.js';
/** @typedef {keyof typeof lines | `zone${number}`} Message */
/** @param {string} base */
async function loadDurations(base) {
    // Optional audio metadata must not strand the mission on the loading screen.
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 1500);
    try {
        const response = await fetch(base + 'durations.json', {
            signal: request.signal
        });
        if (response.status >= 400) return null;
        return await response.json();
    } catch {
        return null;
    } finally {
        clearTimeout(timeout);
    }
}
/** @param {string} base */
export async function createRadio(base) {
    const durations = await loadDurations(base);
    const voice = new Audio();
    let alert = false,
        until = 0,
        caption = '',
        blocked = false,
        paused = false;
    let brief = 0,
        lastTeam = -Infinity,
        lastTransfer = -Infinity;
    /** @type {Map<number,string>} */
    const owners = new Map();
    // Bound the backlog to one fresh report per topic. Operational calls
    // take priority over acknowledgements when the controller finishes.
    /** @type {Map<string,{key:Message, expires:number}>} */
    const pending = new Map();
    let lastUpdate = 0;
    function play() {
        if (paused || !caption || !voice.paused || voice.ended) return;
        blocked = false;
        void voice.play().catch((e) => {
            if (e.name === 'NotAllowedError') blocked = true;
        });
    }
    function gesture() {
        if (blocked) play();
    }
    window.addEventListener('keydown', gesture, true);
    window.addEventListener('pointerdown', gesture, true);
    function reset() {
        brief = 0;
        lastTeam = lastTransfer = -Infinity;
        owners.clear();
        pending.clear();
        lastUpdate = until = 0;
        alert = false;
        caption = '';
        blocked = false;
        voice.pause();
    }
    /** @param {Message} key @param {number} time */
    function say(key, time) {
        caption = /** @type {Record<string,string>} */ (lines)[key];
        alert =
            key.startsWith('zone') ||
            ['impact', 'multi', 'warning', 'defeat'].includes(key);
        if (key === 'defeat') pending.clear();
        // Ground calls interrupt immediately. Discard delayed praise.
        if (alert) pending.delete('result');
        // A cue can arrive a few ticks after it was emitted.
        const duration = durations?.[key];
        // Only the opening call runs longer than 4.5 seconds.
        const fallback = key === 'start' ? 6 : 4.5;
        until =
            Math.max(time, lastUpdate) +
            (Number.isFinite(duration) && duration > 0 && duration <= 10
                ? duration
                : fallback);
        voice.src = base + key + '.wav';
        play();
    }
    /** @param {Message} key @param {number} time @param {string} topic */
    function routine(key, time, topic) {
        if (!caption) say(key, time);
        else
            pending.set(topic, {
                key,
                expires: time + (topic === 'result' ? 5 : 8)
            });
    }
    return {
        reset,
        get caption() {
            return caption;
        },
        /** @param {import('./types').Cue} cue @param {number} score */
        cue({ kind, time, zone, shooter }, score) {
            if (shooter && shooter !== 'P6') {
                if (kind === 'kill' && !caption && time - lastTeam >= 22) {
                    lastTeam = time;
                    say('team', time);
                }
                return;
            }
            switch (kind) {
                case 'lock':
                case 'lost':
                case 'launch':
                    break;
                case 'kill': {
                    if (alert) break;
                    const queued = pending.get('result');
                    const next =
                        queued && queued.expires > time ? queued.key : '';
                    const pair =
                        caption === lines.kill ||
                        caption === lines.second ||
                        next === 'kill' ||
                        next === 'second' ||
                        next === 'pair';
                    routine(
                        pair ? 'pair' : score % 2 ? 'kill' : 'second',
                        time,
                        'result'
                    );
                    break;
                }
                case 'impact': {
                    const index = areas.indexOf(zone);
                    say(
                        alert ? 'multi' : index < 0 ? 'impact' : `zone${index}`,
                        time
                    );
                    break;
                }
                case 'win':
                    if (!caption) say('win', time);
                    break;
                case 'clear':
                    if (
                        !caption ||
                        (caption === lines.team && !pending.has('result'))
                    )
                        routine('clear', time, 'result');
                    break;
                case 'empty':
                case 'reload':
                    routine(kind, time, 'stores');
                    break;
                case 'wave':
                    routine(kind, time, 'wave');
                    break;
                case 'miss':
                    if (!alert) routine(kind, time, 'result');
                    break;
                default:
                    say(kind, time);
            }
        },
        /** @param {number} now @param {boolean} hidden */
        update(now, hidden) {
            lastUpdate = now;
            const { muted, volume } = audioSettings();
            voice.muted = muted;
            voice.volume = volume;
            if (caption && now >= until) {
                voice.pause();
                caption = '';
                alert = blocked = false;
            }
            if (paused !== hidden) {
                paused = hidden;
                if (hidden) voice.pause();
                else play();
            }
            if (!caption && !paused && pending.size) {
                for (const topic of ['departure', 'stores', 'wave', 'result']) {
                    const next = pending.get(topic);
                    if (!next) continue;
                    pending.delete(topic);
                    if (next.expires > now) {
                        say(next.key, now);
                        break;
                    }
                }
            }
        },
        /** @param {import('./types').Tactical} picture */
        patrol(picture) {
            const { state, tracks, sensors } = picture;
            const now = state.time;
            if (state.status !== 'running') return;
            // Do not play expired instructions on a long step or late resume.
            if (brief === 0 && now >= 6) {
                brief++;
                if (now < 10) routine('taxi', now, 'departure');
            }
            if (brief === 1 && now >= 10.5) {
                brief++;
                const key = /** @type {Message} */ ('assign' + sensors[0].zone);
                if (now < 16 && key in lines) routine(key, now, 'departure');
            }
            if (brief === 2 && now >= 57) {
                brief++;
                if (now < 62) routine('clearance', now, 'departure');
            }
            let incoming = false,
                outgoing = false;
            for (const report of tracks) {
                if (report.age) continue;
                const prev = owners.get(report.id);
                if (prev !== report.owner && !report.engaged) {
                    if (report.owner === 'P6') incoming = true;
                    else if (prev === 'P6') outgoing = true;
                }
                owners.set(report.id, report.owner);
            }
            for (const id of owners.keys())
                if (!tracks.some((r) => r.id === id)) owners.delete(id);
            if (
                !caption &&
                now > 62 &&
                now - lastTransfer > 12 &&
                (incoming || outgoing)
            ) {
                say(incoming ? 'handoff' : 'out', now);
                lastTransfer = now;
            }
        },
        dispose() {
            reset();
            voice.removeAttribute('src');
            window.removeEventListener('keydown', gesture, true);
            window.removeEventListener('pointerdown', gesture, true);
        }
    };
}
