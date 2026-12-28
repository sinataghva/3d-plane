import { expect, test, vi } from 'vitest';
import { createPhraseSelector, createScore, musicTheme } from './music.js';

test('the Gulf Rafale plays complete 48-bar cycles under changing flight cues', () => {
    expect(musicTheme('rafale', 'paris')).toBe('rafale');
    expect(musicTheme('alpha-jet', 'paris')).toBe('alpha-jet');
    expect(musicTheme('rafale', 'al-dhafra')).toBe('al-dhafra');
    const next = createPhraseSelector('al-dhafra');
    const requests = [
        'menu',
        'taxi',
        'liftoff',
        'boost',
        'cruise',
        'touchdown'
    ];
    for (let i = 0; i < 100; i++) {
        const bar = next(requests[i % requests.length]);
        expect(bar.offset).toBe(i % 48);
        expect(bar.level).toBe(
            i % requests.length === 1 || i % requests.length === 4 ? 0.82 : 1
        );
    }
});

test('Al Dhafra holds its place across loading, mute at the loop seam and music off', async () => {
    const starts = [];
    const node = () => ({
        connect(target) {
            return target;
        },
        gain: {
            cancelScheduledValues() {},
            setValueAtTime() {},
            setTargetAtTime() {},
            linearRampToValueAtTime() {}
        },
        start(at, from, length) {
            starts.push({ end: at + length, offset: from + length });
        },
        stop() {}
    });
    const ctx = {
        currentTime: 0,
        createGain: node,
        createBufferSource: node,
        decodeAudioData: async () => ({ duration: 96.16 })
    };
    const fetch = vi.fn(async () => ({ ok: true, arrayBuffer() {} }));
    vi.stubGlobal('fetch', fetch);
    try {
        const score = createScore(ctx, node());
        const flight = {
            speed: 0,
            power: 0,
            vertical: 0,
            heading: 0,
            height: 0,
            bank: 0,
            airborne: false,
            boost: false,
            smoke: false,
            gear: true
        };
        function update(time, active, level = 0.8) {
            ctx.currentTime = time;
            return score.update('al-dhafra', level, active, 1, flight);
        }
        expect(update(0, false)).toBe(0);
        expect(update(0, true, 0)).toBe(0);
        expect(fetch).not.toHaveBeenCalled();
        score.preview('al-dhafra', 0.8, false);
        await vi.waitFor(() => {
            score.preview('al-dhafra', 0.8, false);
            expect(starts).toHaveLength(1);
        });
        expect(fetch.mock.calls[0][0]).toMatch(/audio\/music\/al-dhafra\.mp3$/);
        score.preview('al-dhafra', 0.8, true);
        expect(starts).toHaveLength(5);
        // Simulate long periods without JS during setup, then first render.
        // Neither stall may run past the last Web Audio downbeat.
        update(8.2, true);
        expect(starts.at(-1).end).toBeGreaterThan(20);
        update(20, true);
        expect(starts.at(-1).end).toBeLessThan(23);
        for (let i = 41; i <= 192; i++) update(i / 2, true);
        expect(starts).toHaveLength(49);
        for (const [i, start] of starts.entries()) {
            expect(start.end).toBeCloseTo(2.1 + 2 * i);
            expect(start.offset).toBeCloseTo(2.16 + 2 * (i % 48));
        }
        update(96, false);
        update(108, false);
        expect(starts).toHaveLength(49);
        update(109, true);
        expect(starts).toHaveLength(51);
        expect(starts[49].end).toBeCloseTo(109.2);
        expect(starts[49].offset).toBeCloseTo(96.16);
        expect(starts[50].end).toBeCloseTo(111.2);
        expect(starts[50].offset).toBeCloseTo(2.16);
        expect(update(110, true, 0)).toBe(0);
        expect(update(115, true, 0)).toBe(0);
        expect(starts).toHaveLength(51);
        expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
        vi.unstubAllGlobals();
    }
});
