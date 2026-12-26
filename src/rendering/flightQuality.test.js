import { expect, it, vi, afterEach } from 'vitest';
import {
    flightQuality,
    qualityChoice,
    frameBudget,
    TIERS
} from './flightQuality.js';

it('keeps auto distinct from manual settings and migrates legacy preferences', () => {
    expect(TIERS).toEqual(['standard', 'high', 'ultra']);
    expect(qualityChoice(null, null)).toBe('auto');
    expect(qualityChoice(null, 'low')).toBe('standard');
    expect(qualityChoice(null, 'balanced')).toBe('high');
    expect(qualityChoice(null, 'high')).toBe('high');
    expect(qualityChoice('ultra', 'balanced')).toBe('ultra');
    expect(qualityChoice('auto', 'low')).toBe('auto');
    expect(qualityChoice('invalid', 'invalid')).toBe('auto');
});
it('distinguishes sustained slow frames from a single hitch', () => {
    const frames = [...Array(147).fill(13), 60, 63, 70];
    expect(frameBudget(frames)).toEqual({ median: 13, p95: 13 });
    expect(frameBudget([...frames, ...Array(15).fill(40)]).p95).toBe(40);
});

function device({ coarse = false, query = '' } = {}) {
    const saved = new Map();
    for (const [key, value] of Object.entries({
        location: { search: query },
        document: { hidden: false },
        navigator: { hardwareConcurrency: 8 },
        localStorage: {
            getItem: (/** @type {string} */ k) => saved.get(k) ?? null,
            setItem: (/** @type {string} */ k, /** @type {string} */ v) =>
                saved.set(k, v)
        },
        matchMedia: () => ({ matches: coarse }),
        innerWidth: 1280,
        innerHeight: 720,
        devicePixelRatio: 1
    }))
        vi.stubGlobal(key, value);
}
afterEach(() => vi.unstubAllGlobals());

it('calibrates at rest, remembers the result and keeps a manual override', () => {
    device();
    const settings = flightQuality(true);
    expect(settings.choice()).toBe('auto');
    expect(settings.current()).toBe('high');
    for (let i = 0; i < 240; i++) settings.sample(9, false);
    expect(settings.current()).toBe('ultra');
    expect(flightQuality(true).current()).toBe('ultra');
    for (let i = 0; i < 230; i++) settings.sample(40, true);
    expect(settings.current()).toBe('ultra');
    for (let i = 0; i < 150; i++) settings.sample(40, true);
    expect(settings.current()).toBe('high');
    settings.change('ultra');
    for (let i = 0; i < 600; i++) settings.sample(52, true);
    expect(settings.current()).toBe('ultra');
    expect(flightQuality(true).choice()).toBe('ultra');
});
it('avoids mid-flight promotion and uses a conservative fallback on touch and WebGL', () => {
    device();
    const settings = flightQuality(true);
    for (let i = 0; i < 500; i++) settings.sample(8, true);
    expect(settings.current()).toBe('high');
    expect(flightQuality(false).current()).toBe('standard');
    device({ coarse: true });
    const mobile = flightQuality(true);
    for (let i = 0; i < 300; i++) mobile.sample(8);
    expect(mobile.current()).toBe('standard');
});

it('starts a new Auto measurement after a large resize', () => {
    device();
    const settings = flightQuality(true);
    for (let i = 0; i < 230; i++) settings.sample(9);
    vi.stubGlobal('innerWidth', 2300);
    for (let i = 0; i < 100; i++) settings.sample(9);
    expect(settings.current()).toBe('high');
    for (let i = 0; i < 140; i++) settings.sample(9);
    expect(settings.current()).toBe('ultra');
});

it('backs off Auto after repeated missed refreshes with a healthy median', () => {
    device();
    const settings = flightQuality(true);
    for (let i = 0; i < 90; i++) settings.sample(16, true);
    for (const [i, expected] of [
        'high',
        'high',
        'high',
        'standard'
    ].entries()) {
        const stable = i === 1;
        for (let j = 0; j < 150; j++)
            settings.sample(!stable && j % 10 === 0 ? 33 : 16, true);
        expect(settings.current()).toBe(expected);
    }
});

it('keeps touch resolution independent of backend, Auto and recovery', () => {
    device({ coarse: true });
    const settings = flightQuality(true);
    expect(settings.resolution()).toBe(2);
    settings.changeResolution(1.5);
    settings.change('ultra');
    expect(settings.resolution()).toBe(1.5);
    expect(flightQuality(false).resolution()).toBe(1.5);
    for (const recovery of ['device', 'city']) {
        vi.stubGlobal('location', {
            search: '?quality=standard&recovery=' + recovery
        });
        expect(flightQuality(false).resolution()).toBe(1);
    }
    vi.stubGlobal('location', { search: '' });
    expect(flightQuality(true).resolution()).toBe(1.5);
    expect(flightQuality(true, false).resolution()).toBeUndefined();
});
