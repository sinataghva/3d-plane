import {
    audioMixer,
    audioSettings,
    hasUnlockedAudio,
    unlockAudio
} from '../audio/menuAudio.js';

/** @typedef {import('./types').Game['lock']} Lock */
// At 24 kHz, each loop contains an integral number of cycles. Drive the
// pulses on the audio clock so an uneven render frame never stretches a beep.
/** @param {'seeking'|'locked'} mode */
export function seekerLoop(mode) {
    const search = mode === 'seeking';
    const samples = new Float32Array(search ? 5280 : 2400);
    for (let i = 0; i < samples.length; i++) {
        const t = i / 24000;
        const envelope = search
            ? Math.max(0, Math.min(1, t / 0.006, (0.092 - t) / 0.012))
            : 1;
        const phase = 2 * Math.PI * t * (search ? 900 : 1250);
        samples[i] =
            envelope *
            (search ? 0.123 : 0.086) *
            (Math.sin(phase) + 0.12 * Math.sin(2 * phase));
    }
    return samples;
}
export function createSeekerAudio() {
    /** @type {Map<string,AudioBuffer>} */
    const loops = new Map();
    /** @type {{mode:Lock,source:AudioBufferSourceNode,gain:GainNode}|undefined} */
    let active;
    function stop() {
        if (!active) return;
        const { source, gain } = active;
        const now = source.context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.003);
        source.stop(now + 0.018);
        active = undefined;
    }
    return {
        stop,
        /** @param {Lock} lock @param {boolean} silent */
        update(lock, silent) {
            const { muted, volume } = audioSettings();
            if (
                silent ||
                muted ||
                !volume ||
                lock === 'idle' ||
                !hasUnlockedAudio()
            )
                return stop();
            if (active?.mode === lock) return;
            stop();
            const ctx = unlockAudio();
            let buffer = loops.get(lock);
            if (!buffer) {
                const samples = seekerLoop(lock);
                buffer = ctx.createBuffer(1, samples.length, 24000);
                buffer.copyToChannel(samples, 0);
                loops.set(lock, buffer);
            }
            const source = ctx.createBufferSource(),
                gain = ctx.createGain();
            source.buffer = buffer;
            source.loop = true;
            source.connect(gain).connect(audioMixer(ctx).compressor);
            source.onended = () => {
                source.disconnect();
                gain.disconnect();
            };
            gain.gain.setValueAtTime(0, ctx.currentTime);
            gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.006);
            source.start();
            active = { mode: lock, source, gain };
        }
    };
}
