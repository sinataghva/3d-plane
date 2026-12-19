import { audioSettings, unlockAudio } from '../audio/menuAudio.js';

// Locally bundled OpenAI Cedar recordings. Text also works without audio.
export const calls = {
    briefing:
        "Phantom One, this is Range Control. You're cleared for the exercise. Six targets on the range. Over.",
    hit1: 'Good hit, Phantom One. Target down.',
    hit2: 'Roger, we saw that one. Target down.',
    hit3: 'That’s a hit. Scratch one.',
    handoff:
        'Phantom One, Range Control. That’s six for six. Practice complete. Pasteur is marked on your map.',
    direct: 'Direct hit, Phantom One. Still standing.',
    damage: 'Hit confirmed. We’re seeing some damage.',
    major: 'Phantom One, major damage. Part of the building is still standing.',
    success: 'Phantom One, mission successful. Southern Range is open again.'
};
/** @typedef {keyof typeof calls} Call */
export function createRadio() {
    const prefs = audioSettings();
    const player = new Audio();
    player.preload = 'auto';
    let paused = false,
        active = false;
    const audible = () => !prefs.muted && prefs.volume > 0 && !document.hidden;
    function chirp() {
        if (!audible() || paused || !window.AudioContext) return;
        const ctx = unlockAudio();
        if (ctx.state !== 'running') return;
        for (let i = 0; i < 2; i++) {
            const start = ctx.currentTime + i * 0.14;
            const source = ctx.createOscillator(),
                gain = ctx.createGain();
            source.frequency.value = 1070;
            gain.gain.setValueAtTime(0.052 * prefs.volume, start);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
            source.connect(gain).connect(ctx.destination);
            source.start(start);
            source.stop(start + 0.12);
        }
    }
    function stop() {
        active = false;
        player.pause();
    }
    function play() {
        player.volume = prefs.volume;
        void player.play().catch((error) => {
            if (error.name !== 'AbortError') active = false;
        });
    }
    player.onended = player.onerror = () => {
        active = false;
    };
    return {
        /** @param {Call} id */
        say(id) {
            if (!audible() || paused) return;
            // Group a salvo into one call. Milestones always take precedence.
            if (active && (id.startsWith('hit') || id === 'damage')) return;
            stop();
            player.src =
                import.meta.env.BASE_URL + 'audio/range/' + id + '.mp3';
            active = true;
            play();
        },
        get speaking() {
            return active && !player.paused && player.currentTime > 0;
        },
        chirp,
        stop,
        /** @param {boolean} value */
        update(value) {
            if (active && (prefs.muted || !prefs.volume)) stop();
            if (active && player.volume !== prefs.volume)
                player.volume = prefs.volume;
            if (paused === value) return;
            paused = value;
            if (!active) return;
            if (value) player.pause();
            else play();
        }
    };
}
