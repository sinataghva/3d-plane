import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { areas, lines } from './lines.js';
import { createRadio } from './radio.js';
const { Response } = globalThis;
vi.mock('../audio/menuAudio.js', () => ({
    audioSettings: () => ({ muted: false, volume: 1 })
}));
const clip = (name) =>
    readFileSync(
        new URL('../../public/audio/provence/' + name, import.meta.url)
    );
const durations = JSON.parse(clip('durations.json'));
it('matches every radio call to a local recording and a timed caption', () => {
    expect(Object.keys(lines).sort()).toEqual(Object.keys(durations).sort());
    const distinct = new Set();
    for (const [key, duration] of Object.entries(durations)) {
        const wav = clip(key + '.wav');
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect((wav.length - 44) / wav.readUInt32LE(28)).toBeCloseTo(
            duration,
            3
        );
        distinct.add(wav.toString('base64'));
    }
    expect(distinct.size).toBe(Object.keys(lines).length);
});
async function withRadio(check, fetch = async () => Response.json(durations)) {
    vi.stubGlobal(
        'Audio',
        class {
            paused = true;
            play() {
                this.paused = false;
                return Promise.resolve();
            }
            pause() {
                this.paused = true;
            }
            removeAttribute() {}
        }
    );
    vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
    });
    vi.stubGlobal('fetch', fetch);
    try {
        const radio = await createRadio('/');
        try {
            check(radio);
        } finally {
            radio.dispose();
        }
    } finally {
        vi.unstubAllGlobals();
    }
}

function expectFallback(radio) {
    radio.cue({ kind: 'start', time: 0 }, 0);
    radio.update(5.75, false);
    expect(radio.caption).toBe(lines.start);
    radio.cue({ kind: 'wave', time: 5.9 }, 0);
    radio.update(6, false);
    expect(radio.caption).toBe(lines.wave);
    radio.update(10.5, false);
    expect(radio.caption).toBe('');
}

it.each([
    ['offline', () => Promise.reject(new Error('offline'))],
    ['HTTP error', async () => Response.json(durations, { status: 404 })],
    ['invalid JSON', async () => new Response('<html>')],
    ['missing entries', async () => Response.json({})],
    ['invalid timings', async () => Response.json({ start: '1', wave: 900 })]
])(
    'keeps captions and the queue moving when timing data fails (%s)',
    (_, fetch) => withRadio(expectFallback, fetch)
);

it('aborts a stalled timing request and continues the mission', async () => {
    vi.useFakeTimers();
    try {
        const aborted = vi.fn();
        const launch = withRadio(
            expectFallback,
            (_, { signal }) =>
                new Promise((_, reject) => {
                    signal.addEventListener('abort', () => {
                        aborted();
                        reject(signal.reason);
                    });
                })
        );
        await vi.advanceTimersByTimeAsync(1500);
        expect(aborted).toHaveBeenCalledOnce();
        await launch;
    } finally {
        vi.useRealTimers();
    }
});

it('protects ground warnings from overlapping congratulations and allows fresh calls after restart', () =>
    withRadio((radio) => {
        radio.cue({ kind: 'impact', zone: areas[7], time: 1 }, 0);
        radio.cue({ kind: 'kill', time: 2 }, 1);
        expect(radio.caption).toContain('Sohar');
        radio.cue({ kind: 'warning', time: 3 }, 1);
        radio.cue({ kind: 'wave', time: 4 }, 1);
        expect(radio.caption).toBe(lines.warning);
        radio.reset();
        radio.cue({ kind: 'start', time: 0 }, 0);
        expect(radio.caption).toBe(lines.start);
        const patrol = (time, tracks = []) => {
            radio.update(time, false);
            radio.patrol({
                state: { time, status: 'running' },
                sensors: [{ zone: 'C' }],
                tracks
            });
        };
        patrol(6);
        expect(radio.caption).toBe(lines.taxi);
        patrol(10.5);
        expect(radio.caption).toBe(lines.assignC);
        patrol(57);
        expect(radio.caption).toBe(lines.clearance);
        patrol(66, [{ id: 7, owner: 'P6' }]);
        expect(radio.caption).toBe(lines.handoff);
        patrol(84, [{ id: 7, owner: 'P4' }]);
        expect(radio.caption).toBe(lines.out);
        radio.update(95, false);
        radio.cue({ kind: 'miss', shooter: 'P3', time: 95 }, 0);
        expect(radio.caption).toBe('');
        radio.cue({ kind: 'kill', shooter: 'P3', time: 96 }, 0);
        expect(radio.caption).toBe(lines.team);
        radio.reset();
        patrol(6);
        expect(radio.caption).toBe(lines.taxi);
    }));

it('lets the reload finish before announcing the next wave', () =>
    withRadio((radio) => {
        radio.update(1319.617, false);
        radio.cue({ kind: 'reload', time: 1319.617 }, 8);
        radio.update(1320, false);
        radio.cue({ kind: 'wave', time: 1320 }, 8);
        radio.update(1322.89, false);
        expect(radio.caption).toBe(lines.reload);
        radio.update(1322.9, false);
        expect(radio.caption).toBe(lines.wave);
        radio.update(1326.5, false);
        expect(radio.caption).toBe(lines.wave);
        radio.update(1326.6, false);
        expect(radio.caption).toBe('');
    }));

it('summarises close kills once, after the operational call finishes', () =>
    withRadio((radio) => {
        radio.cue({ kind: 'empty', time: 0 }, 7);
        radio.cue({ kind: 'kill', shooter: 'P6', time: 1 }, 7);
        radio.cue({ kind: 'kill', shooter: 'P6', time: 2 }, 8);
        expect(radio.caption).toBe(lines.empty);
        radio.update(4, false);
        expect(radio.caption).toBe(lines.pair);
        radio.update(7, false);
        expect(radio.caption).toBe('');
    }));

it('prioritises impact calls, drops stale praise and clears deferred speech on restart', () =>
    withRadio((radio) => {
        radio.cue({ kind: 'wave', time: 0 }, 1);
        radio.cue({ kind: 'kill', time: 1 }, 1);
        radio.cue({ kind: 'impact', time: 1.2 }, 1);
        expect(radio.caption).toBe(lines.impact);
        radio.cue({ kind: 'reload', time: 2 }, 1);
        radio.update(5.2, false);
        expect(radio.caption).toBe(lines.reload);
        radio.update(9, false);
        expect(radio.caption).toBe('');
        radio.cue({ kind: 'wave', time: 10 }, 1);
        radio.cue({ kind: 'reload', time: 11 }, 1);
        radio.update(24, false);
        expect(radio.caption).toBe('');
        radio.cue({ kind: 'wave', time: 25 }, 1);
        radio.cue({ kind: 'reload', time: 26 }, 1);
        radio.reset();
        radio.update(0, false);
        expect(radio.caption).toBe('');
    }));
