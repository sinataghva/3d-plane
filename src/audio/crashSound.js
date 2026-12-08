/** A short breaking impact over a falling bass note and a rough, fading rumble.
 * @param {number} sampleRate */
export function synthesizeCrash(sampleRate) {
    const samples = new Float32Array(Math.ceil(sampleRate * 1.4));
    let rumble = 0;
    let seed = 41;
    const smoothing = 1 - Math.exp((-2 * Math.PI * 230) / sampleRate);
    for (let i = 0; i < samples.length; i++) {
        const t = i / sampleRate;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        rumble += (noise - rumble) * smoothing;
        const phase = 2 * Math.PI * (47 * t + 5 * (1 - Math.exp(-14 * t)));
        const impact = noise * 0.48 * Math.exp(-32 * t);
        const body = Math.sin(phase) * 0.65 * Math.exp(-5.4 * t);
        const tail = rumble * 2.8 * Math.exp(-2.8 * t);
        const envelope = Math.min(
            1,
            t / 0.003,
            (samples.length - 1 - i) / (sampleRate * 0.12)
        );
        samples[i] = Math.tanh(impact + body + tail) * envelope;
    }
    return samples;
}
