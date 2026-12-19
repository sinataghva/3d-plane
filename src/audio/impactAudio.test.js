import { expect, test } from 'vitest';
import { crashProfiles } from './impactAudio.js';
import { airframes } from '../effects/wreckageParts.js';
import { bombPerspective } from './bombImpact.js';
import {
    impactRate,
    maverickLaunch,
    explosion,
    fracture,
    debris,
    grinding,
    fireBed,
    pop
} from './crashSound.js';

test('every playable aircraft has its own pitch, breakup and combustion mix', () => {
    expect(Object.keys(crashProfiles).sort()).toEqual(
        Object.keys(airframes).sort()
    );
    const profiles = Object.values(crashProfiles);
    expect(
        new Set(profiles.map((profile) => JSON.stringify(profile))).size
    ).toBe(profiles.length);
    expect(crashProfiles.atlas.pitch).toBeLessThan(crashProfiles.cessna.pitch);
    expect(crashProfiles.cessna.blast).toBeLessThan(
        crashProfiles.phantom.blast
    );
});

test('surface, fracture and ambient buffers have bounded, distinct waveforms with silent edges', () => {
    const samples = [
        ...['ground', 'building', 'runway', 'water'].map(explosion),
        ...['wood', 'metal', 'propellers'].map(fracture),
        maverickLaunch(),
        grinding(),
        fireBed(true),
        fireBed(false),
        pop(),
        debris(true),
        debris(false)
    ];
    const signatures = new Set();
    for (const sound of samples) {
        expect(Math.abs(sound[0])).toBe(0);
        expect(Math.abs(sound[sound.length - 1])).toBe(0);
        expect(
            sound.every((x) => Number.isFinite(x) && Math.abs(x) < 0.95)
        ).toBe(true);
        const energy =
            sound.reduce((total, x) => total + x * x, 0) / sound.length;
        expect(energy).toBeGreaterThan(0.0001);
        signatures.add(energy);
    }
    expect(signatures.size).toBe(samples.length);
    expect(samples[3].slice(impactRate).some((x) => Math.abs(x) > 0.01)).toBe(
        true
    );
});

test('bomb arrival is directional and gets softer, darker and later with distance', () => {
    const near = bombPerspective(80, -1),
        far = bombPerspective(1900, 1);
    expect(near.pan).toBe(-far.pan);
    expect(far.pan).toBeGreaterThan(0);
    expect(near.delay).toBeLessThan(far.delay);
    expect(near.level).toBeGreaterThan(far.level);
    expect(near.cutoff).toBeGreaterThan(far.cutoff);
    expect(bombPerspective(5900, 0).delay).toBe(0.55);
    expect(bombPerspective(6000, 0).level).toBe(0);
});
