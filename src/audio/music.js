import { createMusicDirector } from './musicDirector.js';

const gulf = 'al-dhafra';
const gulfBars = 48;
const pickup = 0.16;
// Terrain setup and the first rendered frame can each stall the JS thread
// for several seconds. The audio thread can play already scheduled bars.
const launchLookahead = 10;
/** @param {string} aircraft @param {string} [mission] */
export function musicTheme(aircraft, mission) {
    return mission === gulf && aircraft === 'rafale' ? gulf : aircraft;
}
/** The two Rafales share handling cues. @param {string} theme */
const scoredAircraft = (theme) => (theme === gulf ? 'rafale' : theme);

// Bar numbers in the regional phrase banks. Keep anthem pickups and cadences
// outside the pool of ordinary phrases, even on a long, uneventful flight.
const solo = {
    menu: [4, 8, 12, 16, 20],
    taxi: [0, 44],
    runway: [4, 12],
    liftoff: [8],
    climb: [12, 8, 36],
    cruise: [16, 20, 28],
    turn: [24, 36],
    high: [20, 16, 12],
    sprint: [28, 32],
    pass: [32, 28],
    boost: [24, 28],
    descent: [20, 40],
    approach: [40, 44],
    touchdown: [46],
    smoke: [32]
};
const display = {
    formation: [4, 0, 8],
    cruise: [0, 4],
    turn: [8, 4],
    high: [4, 0],
    climb: [8, 4],
    descent: [0, 4],
    approach: [0, 4],
    sprint: [4, 8],
    pass: [8, 4],
    anthem: [11]
};
/** @type {Record<string,Record<string,number[]>>} */
const scores = {
    cessna: {
        ...solo,
        climb: [8, 12],
        turn: [24, 28, 12],
        sprint: [28, 24],
        pass: [24, 28]
    },
    mirage: {
        ...solo,
        climb: [16, 20],
        cruise: [12, 20, 16],
        turn: [32, 36, 28]
    },
    phantom: {
        ...solo,
        climb: [32, 12],
        high: [24, 28],
        turn: [16, 36, 12],
        cruise: [20, 24, 28],
        boost: [32, 36]
    },
    rafale: { ...solo, boost: [28, 32], pass: [28, 32], turn: [36, 24, 32] },
    atlas: {
        ...solo,
        climb: [4, 8],
        high: [12, 16],
        turn: [36, 40],
        cruise: [12, 16, 20],
        dropRun: [20, 16],
        drop: [24],
        sprint: [8, 36],
        pass: [36, 8]
    },
    'golden-crown': {
        ...display,
        solos: [36, 40, 44],
        rejoin: [48, 44],
        salute: [52]
    },
    'alpha-jet': {
        ...display,
        formation: [4, 41, 0, 45],
        fan: [49, 53],
        rejoin: [57, 53],
        salute: [61]
    }
};
// A short action can arrive between phrases. Take the next two-bar answer
// for these, and leave the full four bars intact for routine flight changes.
const actions = new Set([
    'runway',
    'smoke',
    'drop',
    'solos',
    'fan',
    'rejoin',
    'salute'
]);
const cadences = new Set(['touchdown', 'smoke', 'drop']);

/** @param {string} cue */
function isAnthem(cue) {
    return cue === 'anthem' || cue === 'salute';
}

/** Advance only on a musical downbeat. The request is sampled afresh on
 * each bar so a correction cannot leave a stale transition in a queue.
 * @param {string} aircraft */
export function createPhraseSelector(aircraft) {
    if (aircraft === gulf) {
        // A single through-composed arrangement. Keep the written transitions
        // and ease the level down on quieter legs instead of cutting phrases.
        let bar = 0;
        const quiet = new Set([
            'taxi',
            'high',
            'cruise',
            'descent',
            'approach'
        ]);
        return (/** @type {string} */ cue) => ({
            cue,
            offset: bar++ % gulfBars,
            level: quiet.has(cue) ? 0.82 : 1
        });
    }
    const score = scores[aircraft];
    let cue = '',
        first = -1,
        index = 0,
        length = 0,
        count = 0;
    /** @param {string} request */
    return function next(request) {
        const change = request !== cue;
        const contact = request === 'touchdown' || request === 'liftoff';
        const breakAway = request === 'solos' || request === 'fan';
        const answer =
            index % 2 === 0 &&
            (actions.has(request) || cue === 'liftoff' || cue === 'runway') &&
            (!cadences.has(cue) || breakAway);
        if (
            index === length ||
            (change && (contact || answer) && !isAnthem(cue))
        ) {
            const choices = score[request] ?? score.cruise;
            const adjacent = first + index;
            const alternatives = choices.filter((b) => b !== first);
            // Prefer a written continuation to a jump within the same theme.
            if (
                choices.includes(adjacent) &&
                first >= 0 &&
                (change || count < 3)
            )
                first = adjacent;
            else if (change && choices[0] !== first) first = choices[0];
            else
                first =
                    alternatives[
                        Math.floor(Math.random() * alternatives.length)
                    ] ?? choices[0];
            count = change ? 1 : count + 1;
            cue = request;
            index = 0;
            length = 4;
            // Include the pickup and closing bar around each performance.
            if (isAnthem(cue)) {
                // Sixteen 4/4 measures at 96 bpm span more than sixteen
                // 3/4 flight bars. Include the ritardando and the release.
                if (aircraft === 'golden-crown') length = 25;
                else length = cue === 'anthem' ? 30 : 12;
            } else if (cue === 'drop') length = 8;
            else if (!score.formation && first >= 44) length = 2;
            else if (first === 8 && score.formation) length = 3; // Stop before the anthem pickup.
        }
        const quiet =
            count % 5 === 0 &&
            ['cruise', 'high', 'taxi', 'formation'].includes(cue);
        return { cue, offset: first + index++, level: quiet ? 0.68 : 1 };
    };
}

/** @param {AudioContext} context @param {string} file @param {AbortSignal} signal */
async function decode(context, file, signal) {
    const response = await fetch(
        `${import.meta.env.BASE_URL}audio/music/${file}.mp3`,
        { signal }
    );
    if (!response.ok) throw new Error('Missing music');
    return context.decodeAudioData(await response.arrayBuffer());
}

/** @param {AudioContext} context @param {AudioNode} output */
export function createScore(context, output) {
    const bus = context.createGain();
    bus.gain.value = 0;
    bus.connect(output);
    let layer = context.createGain();
    layer.connect(bus);
    const voices = new Set();
    let requested = '',
        fadeEnd = 0;
    /** @type {AudioBuffer[] | undefined} */
    let ready;
    let aircraft = '',
        scheduledCue = '',
        lastRequest = '',
        bar = 0,
        nextBar = 0;
    /** @type {ReturnType<typeof createPhraseSelector>} */
    let select;
    /** @type {number[]} */
    const levels = [];
    /** @type {AbortController | undefined} */
    let request;
    /** @type {AudioBuffer[] | undefined} */
    let tracks;
    /** @type {ReturnType<typeof createMusicDirector>} */
    let director;
    let paused = false;
    let launching = false;
    let continuousEnd = 0,
        resumeDuration = 0;
    function reset() {
        request?.abort();
        requested = '';
        ready = undefined;
        fadeEnd = 0;
        layer.gain.cancelScheduledValues(context.currentTime);
        layer.gain.setValueAtTime(1, context.currentTime);
        paused = launching = false;
        continuousEnd = resumeDuration = 0;
        for (const voice of voices) voice.stop();
        voices.clear();
        aircraft = '';
        scheduledCue = '';
        lastRequest = '';
        levels.length = 0;
        tracks = undefined;
        nextBar = 0;
    }
    /** @param {string} id */
    async function load(id) {
        request?.abort();
        requested = id;
        ready = undefined;
        if (aircraft === id) return;
        request = new AbortController();
        const { signal } = request;
        const asset = (/** @type {string} */ file) =>
            decode(context, file, signal);
        try {
            const files = [asset(id)];
            if (id === 'mirage')
                files.push(asset('mirage-lead'), asset('mirage-beat'));
            if (id === 'golden-crown') files.push(asset('opposed-roll'));
            const buffers = await Promise.all(files);
            if (!signal.aborted) ready = buffers;
        } catch {
            // A missing theme must not leave the previous region playing.
            if (!signal.aborted) ready = [];
        }
    }
    // Let the outgoing pilot's phrase continue without starting another
    // anthem or replaying a one-shot event while the next aircraft decodes.
    function continueScore() {
        if (scheduledCue === 'menu') schedule('menu');
        else
            schedule(
                scores[scoredAircraft(aircraft)].formation
                    ? 'formation'
                    : 'cruise'
            );
    }
    // Keep the old arrangement running while a selection decodes. Only the
    // latest selection may start, and at most two arrangements overlap.
    /** @param {string} id @param {boolean} menu */
    function prepare(id, menu) {
        const now = context.currentTime;
        if (requested !== id) void load(id);
        if (!ready || now < fadeEnd) return;
        let start = now + 0.1;
        if (tracks && nextBar > now && !paused) {
            // In-flight handoffs share a regional bar length. Align their
            // downbeats and overlap a full bar, including on the way back.
            start = nextBeat(now, menu ? (aircraft === 'phantom' ? 3 : 4) : 1);
            fadeEnd = start + (menu ? 1.6 : bar);
            while (nextBar < fadeEnd) continueScore();
            const mid = (start + fadeEnd) / 2;
            layer.gain.setValueAtTime(1, start);
            layer.gain.linearRampToValueAtTime(0.707, mid);
            layer.gain.linearRampToValueAtTime(0, fadeEnd);
            for (const voice of voices) voice.stop(fadeEnd);
            layer = context.createGain();
            layer.connect(bus);
            layer.gain.setValueAtTime(0, now);
            layer.gain.setValueAtTime(0, start);
            layer.gain.linearRampToValueAtTime(0.707, mid);
            layer.gain.linearRampToValueAtTime(1, fadeEnd);
        }
        tracks = ready.length ? ready : undefined;
        ready = undefined;
        aircraft = id;
        bar =
            id === 'cessna'
                ? 240 / 108
                : ['mirage', 'phantom', 'golden-crown'].includes(id)
                  ? 1.875
                  : 2;
        director = createMusicDirector(scoredAircraft(id));
        select = createPhraseSelector(id);
        levels.length = 0;
        scheduledCue = lastRequest = '';
        continuousEnd = resumeDuration = 0;
        nextBar = start;
    }
    /** @param {AudioBuffer} buffer @param {number} start @param {number} from @param {number} duration @param {number} level */
    function play(buffer, start, from, duration, level, initial = level) {
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        source.connect(gain).connect(layer);
        // Adjacent slices overlap the same samples. Keep the attack on the
        // downbeat and ease changes of layer level over the following bar.
        const fade = Math.max(
            0,
            Math.min(0.12, start - context.currentTime, duration / 2)
        );
        gain.gain.setValueAtTime(0, start - fade);
        gain.gain.linearRampToValueAtTime(initial, start);
        gain.gain.linearRampToValueAtTime(level, start + duration - fade);
        gain.gain.linearRampToValueAtTime(0, start + duration);
        voices.add(source);
        source.onended = () => voices.delete(source);
        source.start(start - fade, from - fade, duration + fade);
    }
    /** @param {number} now @param {number} beatsPerBar */
    function nextBeat(now, beatsPerBar) {
        const beat = bar / beatsPerBar;
        return nextBar - Math.floor((nextBar - now - 0.07) / beat) * beat;
    }
    /** @param {string} request */
    function schedule(request) {
        if (!tracks) return;
        const { cue, offset, level } = select(request);
        scheduledCue = cue;
        const from = pickup + bar * offset;
        // Resume contiguous passages at the beat where they were paused,
        // including bars scheduled ahead while the scenery was loading.
        continuousEnd = isAnthem(cue) || aircraft === gulf ? from + bar : 0;
        const mix = [level];
        if (aircraft === 'mirage') {
            // The fast passages already have louder drums and bass. Balance
            // them here so a change of rhythm does not double the volume.
            const fullBeat =
                (offset >= 8 && offset < 16) || (offset >= 24 && offset < 36);
            mix.push(
                level * (cue === 'turn' || cue === 'boost' ? 1 : 0.9),
                level * (fullBeat ? 0.81 : 1)
            );
        }
        for (const [i, target] of mix.entries()) {
            play(tracks[i], nextBar, from, bar, target, levels[i]);
            levels[i] = target;
        }
        nextBar += bar;
    }
    return {
        reset,
        /** @param {string} id @param {number} volume @param {boolean} loading */
        preview(id, volume, loading) {
            const now = context.currentTime;
            launching = loading;
            prepare(id, true);
            if (!tracks) return;
            bus.gain.setTargetAtTime(volume, now, 0.15);
            // Web Audio keeps running while terrain and shaders block JS.
            // Queue extra bars for launch only, then let flight drive the clock.
            if (nextBar < now + 0.04) nextBar = now + 0.1;
            const horizon = now + (loading ? launchLookahead : 0.65);
            while (nextBar <= horizon) schedule('menu');
        },
        /** @param {string | undefined} id @param {number} volume
         * @param {boolean} active @param {number} duck
         * @param {import('./musicDirector.js').Measurements | undefined} flight */
        update(id, volume, active, duck, flight) {
            const now = context.currentTime;
            if (!volume || !flight || !id || !scores[scoredAircraft(id)]) {
                if (requested) reset();
                return 0;
            }
            if (!active && !requested) return 0;
            prepare(id, false);
            if (!tracks) return 0;
            bus.gain.setTargetAtTime(
                active ? volume * duck : 0,
                now,
                duck < 1 || !active ? 0.025 : 0.13
            );
            if (!active) {
                if (!paused) {
                    if (continuousEnd)
                        resumeDuration = Math.max(0, nextBar - now);
                    for (const voice of voices) voice.stop(now + 0.15);
                    paused = true;
                }
                return volume;
            }
            if (paused || nextBar < now + 0.07) {
                nextBar = now + 0.1;
                if (resumeDuration > 0.02) {
                    // A queued Gulf bar can already be in the next cycle.
                    const from = continuousEnd - resumeDuration;
                    if (aircraft === gulf && from < pickup) {
                        const tail = pickup - from;
                        play(
                            tracks[0],
                            nextBar,
                            from + gulfBars * bar,
                            tail,
                            levels[0]
                        );
                        nextBar += tail;
                        resumeDuration -= tail;
                    }
                    play(
                        tracks[0],
                        nextBar,
                        continuousEnd - resumeDuration,
                        resumeDuration,
                        levels[0]
                    );
                    nextBar += resumeDuration;
                }
                resumeDuration = 0;
                paused = false;
            }
            if (aircraft !== id) {
                if (nextBar <= now + 0.5) continueScore();
                return volume;
            }
            const marching = isAnthem(scheduledCue);
            const { cue, roll } = director(flight, now, marching);
            if (marching && cue === 'fan' && lastRequest !== 'fan') {
                // Éclatement adds percussion on the next beat without
                // displacing the melody. The last two bars hold the accent.
                play(
                    tracks[0],
                    nextBeat(now, 4),
                    pickup + 73 * bar,
                    2 * bar,
                    0.8
                );
            }
            lastRequest = cue;
            if (roll && aircraft === 'golden-crown') {
                // The march and the flight theme share the 96 bpm pulse.
                play(
                    tracks[1],
                    nextBeat(now, 3),
                    pickup,
                    2.4,
                    marching ? 0.35 : 1
                );
            }
            // Flight takes ownership before the initial render. Top up once
            // with flight cues, then return to the responsive half-second lead.
            const horizon = now + (launching ? launchLookahead : 0.5);
            while (nextBar <= horizon) schedule(cue);
            launching = false;
            return volume;
        }
    };
}
