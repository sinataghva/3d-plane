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

it('keeps new landmark volumes aligned with their rotated sites', () => {
    // Local east, height above centre, local south. Each site has both
    // a solid probe and a clearance probe within the original bounding box.
    for (const [id, solid, open] of /** @type {const} */ ([
        ['radio', [-19, 62, -17], [-36, 10, 7]],
        ['tokyo', [41, 12, 14], [0, 4, 15]],
        ['chappe', [0, 31, 20], [0, 8, 0]],
        ['accor', [0, 31, 0], [83, 24, 0]],
        ['bourbon', [0, 23, -11], [14, 8, 63]],
        ['quai-orsay', [6, 18, -75], [12, 8, 10]],
        ['luxembourg', [14, 31, 59], [14, 8, -31]],
        ['elysee', [-3, 17, 19], [0, 9, -15]],
        ['matignon', [4, 15, 29], [10, 8, -3]],
        ['ville', [-35, 44, 0], [-8, 8, 32]],
        ['palais-royal', [63, 14, -170], [11, 6, -10]],
        // Leave the chapel to its existing collision model.
        ['justice', [39, 31, -104], [60, 12, 13]],
        ['finance', [5, 23, 133], [5, 12, 133]],
        ['finance', [5, -12, 170], [5, 12, -151]],
        ['tribunal', [3, 147, -93], [3, 90, -23]],
        ['gare-nord', [0, 26, 0], [61, 25, 0]],
        ['gare-est', [61, 26, 29], [0, 26, 29]],
        ['saint-lazare', [-6, 24, 88], [48, 24, 88]],
        ['gare-montparnasse', [0, 10, 0], [0, 14, 30]],
        ['gare-lyon', [85, 59, 108], [51, 59, 108]],
        ['austerlitz', [11, 29, 30], [-26, 9, 82]],
        ['gare-bercy', [31, 7, 0], [-13, 7, 0]],
        ['chaillot', [48, 20, 8], [0, 10, 8]],
        ['grand-palais', [38, 38, 0], [75, 35, 75]],
        ['petit-palais', [-31, 31, 2], [0, 6, 2]],
        ['louvre', [-302, 22, 167], [267, 10, 29]],
        ['montparnasse', [0, 205, 0], [30, 110, 0]],
        ['pantheon', [1, 68, 0], [30, 45, 0]],
        ['stade-france', [100, 46, 0], [0, 46, 0]],
        ['garnier', [0, 58, -26], [18, 55, 60]],
        ['orsay', [0, 31, 0], [0, 31, 17]],
        ['orsay', [-47, 28, -39], [-95, 10, -33]],
        ['pompidou', [-31, 4, 76], [-31, 30, 76]],
        ['pompidou', [-31, 39, -74], [-31, 8, -74]],
        ['sainte-chapelle', [0, 65, 1], [9, 43, 1]],
        ['sainte-chapelle', [20, 20, 1], [20, 20, 8]],
        ['bastille', [1, 49, 0], [6, 22, 0]],
        ['concorde', [0, 27, 0], [3, 15, 0]],
        ['concorde', [0, 6, -63.7], [0, 6, -40]],
        ['concorde', [0, 4, 63.7], [0, 4, 40]],
        ['concorde', [-68, 12, -121], [-50, 12, -121]],
        ['tour-first', [24, 213, -28], [-29, 185, -20]],
        ['hekla', [-12, 195, -28], [0, 208, 20]],
        ['majunga', [0, 180, 0], [24, 190, 0]],
        ['tour-d2', [0, 173, 0], [20, 173, 0]],
        ['saint-gobain', [-15, 164, -12], [18, 172, 10]],
        ['areva', [0, 178, 0], [21.5, 50, 0]],
        ['coupole', [0, 182, 0], [-29, 180, 44]],
        ['the-link', [-20, 215, -12], [31, 204, -12]],
        ['arena', [0, 40, 0], [81, 26, 95]],
        ['parc', [72, 22, 0], [0, 12, 0]],
        ['bnf', [64, 70, -107], [0, 40, 0]],
        ['bnf', [-40, 65, 129], [-40, 65, 110]],
        ['fondation', [0, 31, 0], [52, 37, 18]],
        ['geode', [0, 34, 0], [14, 34, 0]],
        ['philharmonie', [-11, 46, 10], [34, 42, -20]],
        ['vincennes', [-94, 48, 8], [0, 5, -179]],
        ['vincennes', [0, 15, -179], [0, 12, 100]],
        ['versailles', [-60, 18, 0], [-25, 12, 0]],
        ['versailles', [51, 33, -86], [40, 14, 174]]
    ])) {
        const site = PARIS_LANDMARKS.find((l) => l.id === id);
        if (!site) throw Error(id);
        const c = Math.cos(site.yaw),
            s = Math.sin(site.yaw);
        for (const probe of [solid, open]) {
            const [x, y, z] = probe;
            expect(parisContains(id, x * c + z * s, y, z * c - x * s), id).toBe(
                probe === solid
            );
        }
        expect(parisContains(id, 0, site.height + 1, 0)).toBe(false);
    }
});

it('follows both curved galleries at Chaillot and clears the gardens and terrace', () => {
    const site = PARIS_LANDMARKS.find((l) => l.id === 'chaillot');
    if (!site) throw Error('Missing Chaillot');
    const c = Math.cos(site.yaw),
        s = Math.sin(site.yaw);
    for (const sign of [-1, 1]) {
        for (const [x, y, z, solid] of /** @type {const} */ ([
            [110, 13, 19, true],
            [168, 12, 43, true],
            [195, 20, 103, true],
            [168, 12, 77, false],
            [195, 22, 103, false],
            [110, 12, 54, false],
            [12, 1, 25, true],
            [12, 4, 25, false],
            [29, -1, 60, true],
            [29, 5, 60, true],
            [29, 6, 60, false],
            [49, 3.6, 69.2, true],
            [49, 4, 69.2, false],
            [49, 1.7, 83, true],
            [49, 2, 83, false],
            [32, -1, 83, true],
            [32, 0, 83, false],
            [10, 6.4, 76.8, true],
            [10, 6.8, 76.8, false],
            [4.6, 1, 76, false],
            [2.3, 1, 76, true],
            [4.6, 4.8, 76, true],
            [4.6, -3.6, 76, true]
        ])) {
            expect(
                parisContains(
                    site.id,
                    x * sign * c + z * s,
                    y,
                    z * c - x * sign * s
                ),
                String([sign * x, y, z])
            ).toBe(solid);
        }
    }
});
