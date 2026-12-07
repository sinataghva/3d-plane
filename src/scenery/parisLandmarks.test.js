import { expect, it } from 'vitest';
import { parisContains, PARIS_LANDMARKS } from './parisLandmarks.js';
import { pavedAirfieldSurface } from './surfaceFeatures.js';

it('keeps the Arc passage open and catches the masonry on its flanks', () => {
    const arc = PARIS_LANDMARKS.find((l) => l.id === 'triomphe');
    if (!arc) throw Error('Missing Arc');
    expect(parisContains(arc.id, 0, 10, 0)).toBe(false);
    expect(parisContains(arc.id, 0, 42, 0)).toBe(true);
    expect(
        parisContains(
            arc.id,
            15 * Math.cos(arc.yaw) + 8 * Math.sin(arc.yaw),
            10,
            -15 * Math.sin(arc.yaw) + 8 * Math.cos(arc.yaw)
        )
    ).toBe(true);
    expect(parisContains('eiffel', 0, 8, 0)).toBe(false);
    expect(parisContains('eiffel', 0, 311, 0)).toBe(true);
});

it('recognizes the regional runway surface spelling', () => {
    const feature = {
        id: 'runway',
        kind: 'runway',
        line: true,
        name: '',
        points: [],
        holes: [],
        surface: 'asfalt;beton'
    };
    expect(pavedAirfieldSurface(feature, true)).toBe(true);
    expect(pavedAirfieldSurface({ ...feature, surface: 'grass' }, true)).toBe(
        false
    );
});

it('keeps the Invalides courtyard open beneath the dome skyline', () => {
    expect(parisContains('invalides', 0, 7, -25)).toBe(false);
    // North façade, open Cour d’Honneur, and the rear kitchen courtyard.
    expect(parisContains('invalides', 8, 15, -108)).toBe(true);
    expect(parisContains('invalides', 4, 8, -49)).toBe(false);
    expect(parisContains('invalides', -114, 8, 90)).toBe(false);
    expect(parisContains('invalides', -120, 8, 68)).toBe(true);
    expect(parisContains('invalides', -8, 75, 112)).toBe(true);
    expect(parisContains('invalides', 45, 70, 112)).toBe(false);
});

it('places the Louvre pyramid on the mapped glass roof between the basins', () => {
    const pyramid = PARIS_LANDMARKS.find((l) => l.id === 'pyramid');
    if (!pyramid) throw Error('Missing Louvre pyramid');
    expect(pyramid.source).toBe('w375076234-0');
    const x =
        (pyramid.lon - 2.325) * 111320 * Math.cos((48.87 * Math.PI) / 180);
    const z = (48.87 - pyramid.lat) * 111320;
    // Centre, one pyramidion, the old misplaced apex, and open paving to the west.
    for (const [px, pz, y, solid] of /** @type {const} */ ([
        [794.66, 1000.48, 21, true],
        [837.85, 1016.85, 4, true],
        [794.47, 1048.63, 8, false],
        [751.47, 984.11, 3, false]
    ])) {
        expect(parisContains('pyramid', px - x, y, pz - z)).toBe(solid);
    }
});

it('keeps both French arch passages clear along their flight axes', () => {
    for (const [id, length, altitude, pier, roof] of /** @type {const} */ ([
        ['defense', 55, 38, 42, 99],
        ['carrousel', 5, 4, 6.2, 11]
    ])) {
        const arch = PARIS_LANDMARKS.find((l) => l.id === id);
        if (!arch) throw Error('Missing arch');
        const hit = (
            /** @type {number} */ x,
            /** @type {number} */ y,
            /** @type {number} */ z
        ) =>
            parisContains(
                id,
                x * Math.cos(arch.yaw) + z * Math.sin(arch.yaw),
                y,
                z * Math.cos(arch.yaw) - x * Math.sin(arch.yaw)
            );
        for (let z = -length; z <= length; z++)
            for (const x of [-5.45, 0, 5.45])
                expect(hit(x, altitude, z)).toBe(false);
        expect(hit(pier, altitude, 0)).toBe(true);
        expect(hit(0, roof, 0)).toBe(true);
    }
});

it('places both terminal wings and the glass hall along Rue de Rome and clears the forecourt', () => {
    const hall = PARIS_LANDMARKS.find((l) => l.id === 'showground');
    if (!hall) throw Error('Missing museum entrance');
    const x = (hall.lon - 2.325) * 111320 * Math.cos((48.87 * Math.PI) / 180);
    const z = (48.87 - hall.lat) * 111320;
    // Ground coordinates sampled on the IGN ortho. The lantern is well
    // northeast of the mapped visitor entrance beside the adjoining hangar.
    for (const [px, pz, y, solid] of /** @type {const} */ ([
        [8122.5, -8717.2, 20, true],
        [8122.5, -8717.2, 22, false],
        [8083, -8650, 12, true],
        [8169, -8799, 12, true],
        [8169, -8799, 16, false],
        [8083, -8605, 17, false],
        [8156, -8698, 3, false]
    ])) {
        expect(parisContains(hall.id, px - x, y, pz - z)).toBe(solid);
    }
});
