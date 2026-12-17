import { expect, test } from 'vitest';
import { createMusicDirector } from './musicDirector.js';

const level = {
    speed: 410,
    height: 280,
    vertical: 0,
    power: 0.65,
    airborne: true,
    gear: false,
    boost: false,
    bank: 0,
    heading: 0,
    smoke: false
};
const formation = {
    settled: 5,
    breakAge: Infinity,
    soloOut: false,
    rollElapsed: 0,
    completedRolls: 0
};

test('a repeated physics frame cannot cancel a turn, but bank alone is silent', () => {
    const read = createMusicDirector('mirage');
    const m = { ...level, bank: 0.55 };
    for (let i = 0; i < 360; i++) expect(read(m, i / 120).cue).toBe('cruise');
    for (let i = 360; i < 720; i++) {
        m.heading = (Math.floor(i / 2) * 0.02) % (2 * Math.PI);
        read(m, i / 120);
    }
    expect(read(m, 6).cue).toBe('turn');
    expect(read(level, 6.1).cue).toBe('turn');
    expect(read(level, 8).cue).toBe('turn');
    expect(read(level, 9.2).cue).toBe('cruise');
});

test('taxi, liftoff, aborted approach, touchdown and bounce', () => {
    const read = createMusicDirector('phantom');
    const ground = { ...level, airborne: false, height: 0, speed: 5 };
    const run = { ...ground, power: 1, speed: 100 };
    const final = {
        ...level,
        speed: 310,
        vertical: -4,
        height: 80,
        gear: true,
        power: 0.3
    };
    const climb = { ...level, vertical: 18, power: 1 };
    expect(read(ground, 0).cue).toBe('taxi');
    read(run, 1);
    expect(read(run, 2).cue).toBe('runway');
    expect(read(climb, 3).cue).toBe('liftoff');
    expect(read(climb, 8).cue).toBe('climb');
    read(final, 12);
    expect(read(final, 15).cue).toBe('approach');
    read(climb, 16);
    expect(read(climb, 18).cue).toBe('climb');
    read(ground, 20);
    expect(read(level, 20.2).cue).not.toBe('liftoff');
    read(ground, 21);
    expect(read(ground, 21.5).cue).toBe('touchdown');
    read(level, 22);
    read(ground, 22.2);
    expect(read(ground, 26).cue).toBe('taxi');
});

test('a ridge does not imply approach, and an airborne handoff skips liftoff', () => {
    const read = createMusicDirector('rafale');
    expect(read(level, 0).cue).toBe('cruise');
    const ridge = { ...level, height: 23, speed: 270 };
    read(ridge, 1);
    expect(read(ridge, 4).cue).toBe('cruise');
    const pass = { ...ridge, speed: 855 };
    read(pass, 6);
    expect(read(pass, 9).cue).toBe('pass');
});

test('only an actual roll start accents a Golden Crown break', () => {
    const read = createMusicDirector('golden-crown');
    const fly = (/** @type {number} */ t, patch = {}) =>
        read({ ...level, formation: { ...formation, ...patch } }, t);
    expect(fly(0).cue).toBe('anthem');
    expect(fly(20).cue).toBe('formation');
    expect(fly(21, { soloOut: true })).toEqual({ cue: 'solos', roll: false });
    expect(fly(23, { soloOut: true, rollElapsed: 0.1 }).roll).toBe(true);
    expect(fly(24, { soloOut: true, rollElapsed: 1 }).roll).toBe(false);
    expect(
        fly(25.5, { soloOut: true, rollElapsed: 0.1, completedRolls: 1 }).roll
    ).toBe(true);
    expect(fly(57, { settled: 0.2 }).cue).toBe('rejoin');
    expect(fly(60).cue).toBe('salute');
    expect(fly(71).cue).toBe('formation');
    expect(fly(73, { soloOut: true }).cue).toBe('solos');
    expect(fly(110).cue).toBe('formation');
});

test('an immediate Éclatement earns the full first verse on rejoin', () => {
    const read = createMusicDirector('alpha-jet');
    const fly = (/** @type {number} */ t, settled = 0) =>
        read({ ...level, formation: { ...formation, breakAge: t, settled } }, t)
            .cue;
    expect(fly(0)).toBe('fan');
    expect(fly(12)).toBe('rejoin');
    expect(fly(26)).toBe('rejoin');
    expect(fly(28, 1)).toBe('anthem');
    expect(fly(51, 15)).toBe('formation');
});

test('a rejoin within La Marseillaise skips a duplicate refrain and a later rejoin earns one', () => {
    const read = createMusicDirector('alpha-jet');
    const fly = (
        /** @type {number} */ t,
        /** @type {number} */ breakAge,
        playing = false
    ) =>
        read({ ...level, formation: { ...formation, breakAge } }, t, playing)
            .cue;
    expect(fly(0, Infinity)).toBe('anthem');
    expect(fly(8, 0, true)).toBe('fan');
    expect(fly(23, 15, true)).toBe('rejoin');
    expect(fly(36, 28, true)).toBe('formation');
    expect(fly(61, 53)).toBe('formation');
    expect(fly(65, 0)).toBe('fan');
    expect(fly(93, 28)).toBe('salute');
});

test('the first confirmed Atlas release starts one shared passage', () => {
    const read = createMusicDirector('atlas');
    const fly = (/** @type {number} */ t, /** @type {number} */ remaining) =>
        read({ ...level, speed: 350, remaining }, t).cue;
    expect(fly(0, 30)).toBe('dropRun');
    expect(fly(2, 30)).toBe('dropRun');
    expect(fly(3, 29)).toBe('drop');
    expect(fly(14, 28)).toBe('drop');
    expect(fly(18, 28)).toBe('dropRun');
});

test('inheriting a scripted separation does not earn a player salute', () => {
    const read = createMusicDirector('golden-crown');
    const inProgress = {
        ...formation,
        inheritedSolos: true,
        soloOut: true,
        settled: 0
    };
    expect(read({ ...level, formation: inProgress }, 0).cue).toBe('formation');
    expect(
        read({ ...level, formation: { ...formation, settled: 1.5 } }, 12).cue
    ).toBe('formation');
});

test('high cruise, sustained boost and a smoke toggle each have their own cue', () => {
    const read = createMusicDirector('mirage');
    const high = { ...level, height: 800 };
    expect(read(high, 0).cue).toBe('high');
    read({ ...high, boost: true }, 1);
    expect(read({ ...high, boost: true }, 3).cue).toBe('boost');
    const robin = createMusicDirector('cessna');
    const smoke = { ...level, speed: 160, smoke: true };
    robin({ ...smoke, smoke: false }, 0);
    expect(robin(smoke, 2).cue).toBe('smoke');
    expect(robin(smoke, 12).cue).toBe('high');
});

test('a short correction or shallow sustained bank does not change the score', () => {
    const read = createMusicDirector('mirage');
    read(level, 0);
    for (let i = 1; i <= 360; i++) {
        const bank = i < 155 ? 0.52 : 0.32;
        expect(read({ ...level, bank, heading: i * 0.001 }, i / 60).cue).toBe(
            'cruise'
        );
    }
    const climb = { ...level, vertical: 10 };
    read(climb, 7);
    expect(read(climb, 9.9).cue).toBe('cruise');
    expect(read(climb, 10.1).cue).toBe('climb');
});

test('the Mirage stays in its turn through a low, slow descent until it rolls out on final', () => {
    const read = createMusicDirector('mirage');
    const low = {
        ...level,
        height: 70,
        gear: true,
        speed: 348,
        power: 0.35,
        vertical: -3
    };
    read(level, 0);
    for (let i = 1; i <= 480; i++) {
        const t = i / 60;
        const cue = read({ ...low, bank: -0.78, heading: -0.14 * t }, t).cue;
        expect(cue).toBe(t < 3.25 ? 'cruise' : 'turn');
    }
    read(low, 8.1);
    expect(read(low, 11.2).cue).toBe('approach');
    const correction = { ...low, vertical: 0.2, bank: 0.25 };
    read(correction, 12);
    expect(read(correction, 16).cue).toBe('approach');
});

test('small changes around the low pass thresholds keep the same groove', () => {
    const read = createMusicDirector('rafale');
    expect(read({ ...level, height: 170, speed: 770 }, 0).cue).toBe('pass');
    for (let t = 1; t <= 15; t++) {
        expect(read({ ...level, height: 190, speed: 710 }, t).cue).toBe('pass');
    }
});
