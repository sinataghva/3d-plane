import { createScore, musicTheme } from './music.js';

/** Flight and menu audio share the user's gesture, device volume and mute setting.
 * @type {{volume: number, muted: boolean, music:boolean, musicLevel:number, engineLevel:number} | undefined} */
let settings;
/** @type {AudioContext | undefined} */
let context;
export function audioSettings() {
    if (!settings) {
        settings = {
            volume: 0.55,
            muted: false,
            music: false,
            musicLevel: 0.8,
            engineLevel: 1
        };
        try {
            const saved = JSON.parse(
                localStorage.getItem('flight-audio') || '{}'
            );
            for (const key of /** @type {const} */ ([
                'volume',
                'musicLevel',
                'engineLevel'
            ])) {
                if (Number.isFinite(saved[key]))
                    settings[key] = Math.max(0, Math.min(1, saved[key]));
            }
            settings.music = saved.music === true;
            settings.muted = saved.muted === true;
        } catch {
            /* Optional storage. */
        }
    }
    return settings;
}
export function saveAudioSettings() {
    try {
        localStorage.setItem('flight-audio', JSON.stringify(audioSettings()));
    } catch {
        /* Optional storage. */
    }
}

/** Called inside a user gesture, or to reuse a context unlocked by Play. */
export function unlockAudio() {
    if (!context || context.state === 'closed') {
        context = new AudioContext();
        window.addEventListener('blur', finishLaunchSound);
        document.addEventListener('visibilitychange', silenceHiddenLaunch);
    }
    if (context.state === 'suspended') void context.resume().catch(() => {});
    return context;
}
export function hasUnlockedAudio() {
    return Boolean(context && context.state !== 'closed');
}

// The picker, loading screen and cockpit share a single clock and output.
// Flight attaches its engine filter to the same compressor on startup.
/** @param {AudioContext} audio */
function createMixer(audio) {
    const master = audio.createGain();
    master.gain.value = 0;
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 12;
    compressor.attack.value = 0.003;
    compressor.connect(master).connect(audio.destination);
    return { master, compressor, score: createScore(audio, compressor) };
}
/** @type {ReturnType<typeof createMixer> | undefined} */
let mixer;
/** @param {AudioContext} audio */
export function audioMixer(audio) {
    if (!mixer || mixer.master.context !== audio) mixer = createMixer(audio);
    return mixer;
}

let previewId = '';
let loading = false;
let timer = 0;
function tickPreview() {
    if (!context || !previewId) return;
    const { master, score } = audioMixer(context);
    const prefs = audioSettings();
    const audible = !document.hidden && document.hasFocus() && !prefs.muted;
    master.gain.setTargetAtTime(
        audible ? prefs.volume : 0,
        context.currentTime,
        0.025
    );
    if (audible) score.preview(previewId, prefs.musicLevel, loading);
}
/** @param {{aircraft:string,music?:string}} flight */
export function previewMusic(flight, launching = false) {
    const prefs = audioSettings();
    if (!context || !prefs.music || !prefs.musicLevel || !prefs.volume) {
        stopMenuMusic();
        return;
    }
    previewId = musicTheme(flight.aircraft, flight.music);
    loading = launching;
    if (!timer) {
        timer = window.setInterval(tickPreview, 100);
        window.addEventListener('blur', tickPreview);
        window.addEventListener('focus', tickPreview);
        document.addEventListener('visibilitychange', tickPreview);
    }
    tickPreview();
}
/** The first simulation update takes over the scheduled bars in place. */
export function takeOverMusic() {
    if (!timer) return;
    clearInterval(timer);
    timer = 0;
    previewId = '';
    window.removeEventListener('blur', tickPreview);
    window.removeEventListener('focus', tickPreview);
    document.removeEventListener('visibilitychange', tickPreview);
}
export function stopMenuMusic() {
    if (!timer) return;
    takeOverMusic();
    mixer?.score.reset();
}

/** @typedef {{ sample: Promise<ArrayBuffer | null>, decoded?: Promise<AudioBuffer | null> }} MenuSample */
/** @type {Map<string, MenuSample>} */
const samples = new Map();
/** @param {string} cue @returns {MenuSample} */
function loadSample(cue) {
    const existing = samples.get(cue);
    if (existing) return existing;

    const sample = fetch(`${import.meta.env.BASE_URL}audio/${cue}.wav`)
        .then((response) => {
            if (!response.ok) throw new Error('Missing menu cue');
            return response.arrayBuffer();
        })
        .catch(() => null);
    const entry = { sample };
    samples.set(cue, entry);
    return entry;
}
/** @param {string} aircraft */
export const launchCue = (aircraft) =>
    aircraft === 'cessna' ? 'propeller-rev' : 'jet-roar';
/** @param {string} aircraft */
export function prepareLaunchSound(aircraft) {
    loadSample(launchCue(aircraft));
}

function silenceHiddenLaunch() {
    if (document.hidden) finishLaunchSound();
}
let launchGeneration = 0;
/** @type {{gain: GainNode, source: AudioBufferSourceNode} | undefined} */
let launchVoice;
export function finishLaunchSound() {
    launchGeneration++;
    if (!launchVoice || !context) return;
    const { gain, source } = launchVoice;
    launchVoice = undefined;
    gain.gain.setTargetAtTime(0, context.currentTime, 0.035);
    source.stop(context.currentTime + 0.15);
}
/** @param {string} name */
export async function playMenuSound(name, launching = false) {
    const audio = context;
    const generation = launchGeneration;
    const started = performance.now();
    const preferences = audioSettings();
    if (!audio || document.hidden || preferences.muted || !preferences.volume)
        return;
    try {
        const entry = loadSample(name);
        entry.decoded ??= entry.sample.then(
            (bytes) => bytes && audio.decodeAudioData(bytes)
        );
        const [buffer] = await Promise.all([
            entry.decoded,
            audio.state === 'suspended' ? audio.resume() : undefined
        ]);
        if (
            !buffer ||
            document.hidden ||
            audio.state !== 'running' ||
            preferences.muted ||
            !preferences.volume ||
            generation !== launchGeneration ||
            performance.now() - started > (launching ? 600 : 160)
        )
            return;
        const source = audio.createBufferSource();
        const gain = audio.createGain();
        gain.gain.value =
            preferences.volume *
            (launching && preferences.music
                ? 0.32 * preferences.engineLevel
                : 1);
        source.buffer = buffer;
        source.connect(gain).connect(audio.destination);
        if (launching) launchVoice = { source, gain };
        source.onended = () => {
            if (launchVoice?.source === source) launchVoice = undefined;
            source.disconnect();
            gain.disconnect();
        };
        source.start();
    } catch {
        /* A missing sound or unavailable audio device never blocks navigation. */
    }
}
/** @param {HTMLElement} root */
export function bindMenuSounds(root) {
    loadSample('hover-tick');
    loadSample('switch-click');
    let lastTick = -Infinity;
    function unlock() {
        try {
            unlockAudio();
        } catch {
            /* Silent navigation is available. */
        }
    }
    root.addEventListener('pointerdown', unlock);
    root.addEventListener('keydown', unlock);
    /** @param {EventTarget | null} target */
    const control = (target) =>
        target instanceof Element
            ? target.closest('button, select, input')
            : null;
    const tick = () => {
        if (context?.state !== 'running' || performance.now() - lastTick < 85)
            return;
        lastTick = performance.now();
        void playMenuSound('hover-tick');
    };
    root.addEventListener('pointerover', (e) => {
        const hit = control(e.target);
        if (
            e.pointerType !== 'touch' &&
            hit &&
            control(e.relatedTarget) !== hit
        )
            tick();
    });
    root.addEventListener('focusin', (e) => {
        if (control(e.target)?.matches(':focus-visible')) tick();
    });
    root.addEventListener(
        'click',
        (e) => {
            unlock();
            const hit = control(e.target);
            if (
                hit &&
                !hit.matches(
                    '#fly-button, input[type=range], input[type=checkbox], #menu-mute'
                )
            )
                void playMenuSound('switch-click');
        },
        true
    );
}
