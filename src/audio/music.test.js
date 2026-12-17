import { expect, test } from 'vitest';
import { createPhraseSelector } from './music.js';

test('ordinary flight requests cannot truncate or queue up behind a four-bar phrase', () => {
    const next = createPhraseSelector('mirage');
    const bars = ['cruise', 'turn', 'climb', 'approach', 'cruise'].map(next);
    expect(bars.map((b) => b.offset)).toEqual([12, 13, 14, 15, 16]);
    expect(bars.every((b) => b.cue === 'cruise')).toBe(true);
    for (let i = 0; i < 3; i++) expect(next('turn').cue).toBe('cruise');
    expect(next('turn').cue).toBe('turn');
});

test('a short smoke request gets a complete musical answer even when its timer expires', () => {
    const next = createPhraseSelector('cessna');
    const bars = [
        'cruise',
        'smoke',
        'smoke',
        'smoke',
        'turn',
        'turn',
        'turn'
    ].map(next);
    expect(bars.map((b) => b.offset)).toEqual([16, 17, 32, 33, 34, 35, 24]);
});

test('formation actions outside La Marseillaise use two-bar boundaries', () => {
    const next = createPhraseSelector('alpha-jet');
    expect(next('formation').offset).toBe(4);
    expect(next('fan').offset).toBe(5);
    expect(next('fan').offset).toBe(49);
    expect(next('rejoin').offset).toBe(50);
    expect(next('rejoin').offset).toBe(57);
    expect(next('salute').offset).toBe(58);
    expect(next('salute').offset).toBe(61);
    for (let i = 62; i < 73; i++) expect(next('turn').offset).toBe(i);
    expect(next('turn').cue).toBe('turn');
});

test.each([
    ['anthem', 11],
    ['salute', 52]
])(
    'Golden Crown finishes the %s before answering a solo break',
    (cue, start) => {
        const team = createPhraseSelector('golden-crown');
        for (let i = 0; i < 25; i++) {
            expect(team(i ? 'solos' : cue)).toEqual({
                cue,
                offset: start + i,
                level: 1
            });
        }
        expect(team('solos').offset).toBe(36);
    }
);

test('a finished Imperial anthem follows the current flight, dropping stale action requests', () => {
    const team = createPhraseSelector('golden-crown');
    team('anthem');
    for (const request of ['turn', 'solos', 'rejoin', 'touchdown', 'liftoff'])
        expect(team(request).cue).toBe('anthem');
    for (let i = 6; i < 25; i++) expect(team('climb').offset).toBe(11 + i);
    expect(team('climb').cue).toBe('climb');
});

test.each([
    ['anthem', 11, 30],
    ['salute', 61, 12]
])(
    'Éclatement waits for the full French %s including its final chord',
    (cue, start, length) => {
        const team = createPhraseSelector('alpha-jet');
        for (let i = 0; i < length; i++) {
            const bar = team(i ? 'fan' : cue);
            expect(bar.cue).toBe(cue);
            expect(bar.offset).toBe(start + i);
        }
        expect(team('fan').offset).toBe(49);
    }
);

test('a fan that has finished during the verse cannot replay after the refrain', () => {
    const team = createPhraseSelector('alpha-jet');
    for (let i = 0; i < 30; i++) {
        const cue =
            i === 0
                ? 'anthem'
                : i < 7
                  ? 'fan'
                  : i < 15
                    ? 'rejoin'
                    : 'formation';
        expect(team(cue).offset).toBe(11 + i);
    }
    expect(team('turn').cue).toBe('turn');
});

test('touchdown resolves on the next bar', () => {
    const solo = createPhraseSelector('phantom');
    solo('approach');
    expect(solo('touchdown').offset).toBe(46);
    expect(solo('taxi').offset).toBe(47);
    expect(solo('taxi').cue).toBe('taxi');
});

test('a brief boost after liftoff never restarts the liftoff motif', () => {
    const next = createPhraseSelector('rafale');
    expect(
        ['liftoff', 'liftoff', 'liftoff', 'boost']
            .map(next)
            .map((b) => b.offset)
    ).toEqual([8, 9, 10, 11]);
    expect(next('boost').cue).toBe('boost');
});
