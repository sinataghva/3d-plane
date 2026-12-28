import { expect, it, vi } from 'vitest';
import { seekerLoop, createSeekerAudio } from './tones.js';
const prefs = { muted: false, volume: 1 };
const sources = [];
vi.mock('../audio/menuAudio.js', () => ({
    audioSettings: () => prefs,
    hasUnlockedAudio: () => true,
    audioMixer: () => ({ compressor: {} }),
    unlockAudio: () => ({
        currentTime: 1,
        createBuffer: () => ({ copyToChannel: vi.fn() }),
        createBufferSource: () => {
            const s = {
                context: { currentTime: 1 },
                connect: (g) => g,
                disconnect: vi.fn(),
                stop: vi.fn(),
                start: vi.fn()
            };
            sources.push(s);
            return s;
        },
        createGain: () => ({
            connect: vi.fn(),
            disconnect: vi.fn(),
            gain: {
                setTargetAtTime: vi.fn(),
                cancelScheduledValues: vi.fn(),
                setValueAtTime: vi.fn(),
                linearRampToValueAtTime: vi.fn()
            }
        })
    })
}));
it('pulses in search, holds a steady tone while locked', () => {
    const scan = seekerLoop('seeking'),
        lock = seekerLoop('locked');
    expect(scan.length / 24000).toBe(0.22);
    expect(Math.max(...scan)).toBeGreaterThan(0.1);
    expect(scan.slice(2300).every((x) => x === 0)).toBe(true);
    for (let i = 0; i < lock.length; i += 240)
        expect(Math.max(...lock.slice(i, i + 240))).toBeGreaterThan(0.08);
});
it('keeps one loop active, stops on launch, pause, mute and reset', () => {
    const tones = createSeekerAudio();
    tones.update('seeking', false);
    tones.update('seeking', false);
    expect(sources).toHaveLength(1);
    tones.update('locked', false);
    expect(sources[0].stop).toHaveBeenCalledTimes(1);
    tones.update('idle', false);
    tones.update('idle', false);
    expect(sources[1].stop).toHaveBeenCalledTimes(1);
    tones.update('locked', false);
    tones.update('locked', true);
    expect(sources[2].stop).toHaveBeenCalledTimes(1);
    tones.update('seeking', false);
    prefs.muted = true;
    tones.update('seeking', false);
    expect(sources[3].stop).toHaveBeenCalledTimes(1);
    prefs.muted = false;
    tones.update('locked', false);
    tones.stop();
    expect(sources[4].stop).toHaveBeenCalledTimes(1);
});
