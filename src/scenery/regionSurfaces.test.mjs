import { Buffer } from 'node:buffer';
import { createCanvas } from '@napi-rs/canvas';
import { expect, test, vi, afterEach } from 'vitest';
import { createGeographicCanvas } from '../map/cartography.js';
import { detailRegion, paintFeature } from '../map/detailMap.js';
import { airfieldMaterial, surfaceTag } from './surfaceFeatures.js';
import { prepareRegion } from './regionalLife.js';
import { vegetationClearance } from './vegetationLayout.js';
import { roadKind } from './roadSurface.js';

afterEach(() => vi.unstubAllGlobals());

const area = (kind, x = 0, z = 0, w = 180) => ({
    id: 'w1-0',
    kind,
    holes: [],
    line: false,
    points: [
        [x, z],
        [x + w, z],
        [x + w, z + w],
        [x, z + w],
        [x, z]
    ]
});

test.each(['ZZZZ', 'QXQX'])(
    'terrain material survives every zoom on %s',
    (airfield) => {
        vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
        const dry = '#b6a482',
            paved = '#647078';
        const cases = [
            [undefined, dry],
            [area('airfield'), dry],
            [{ ...area('grass'), landUse: 'garden' }, '#808e58'],
            [{ ...area('urban'), landUse: 'industrial' }, '#ac9e8d'],
            [{ ...area('taxiway'), aeroway: 'apron' }, paved],
            [{ kind: 'taxiway', surface: 'asphalt' }, paved],
            [{ kind: 'taxiway', surface: 'turf' }, '#a2ac79'],
            [{ kind: 'taxiway', surface: 'unpaved' }, dry],
            [{ kind: 'runway', surface: 'concrete:plates' }, paved],
            [{ kind: 'runway', surface: 'gravel' }, dry],
            [{ kind: 'runway' }, dry],
            [{ kind: 'road', surface: 'asphalt' }, '#60676a'],
            [{ kind: 'road', surface: 'dirt' }, dry]
        ];
        for (const [attrs, expected] of cases) {
            const f = attrs && {
                id: 'w2-0',
                holes: [],
                points: [
                    [0, 90],
                    [180, 90]
                ],
                width: 50,
                line: true,
                ...attrs
            };
            const world = {
                minX: 0,
                dem: { size: 3, values: Array(9).fill(0) },
                minZ: 0,
                width: 180,
                depth: 180,
                data: { airfield, landscape: 'arid', features: f ? [f] : [] }
            };
            const palette = detailRegion(world);
            const sample = (ctx, x, z) =>
                '#' +
                Buffer.from(
                    ctx.getImageData(x, z, 1, 1).data.slice(0, 3)
                ).toString('hex');
            const base = createGeographicCanvas(world, 180);
            expect(sample(base.getContext('2d'), 90, 99)).toBe(expected);
            if (f?.kind !== 'road')
                expect(
                    sample(
                        createGeographicCanvas(world, 180, true).getContext(
                            '2d'
                        ),
                        90,
                        99
                    )
                ).toBe(expected);
            for (const meters of [9, 3, 1]) {
                const ctx = createCanvas(200, 200).getContext('2d');
                ctx.fillStyle = palette.soil;
                ctx.fillRect(0, 0, 200, 200);
                if (f) paintFeature(ctx, f, 1 / meters, 0, 0, palette);
                expect(sample(ctx, 2 + 90 / meters, 2 + 99 / meters)).toBe(
                    expected
                );
            }
        }
    }
);

test('airfield defaults yield to explicit evidence and roads keep soft surfaces', () => {
    expect(surfaceTag('UNPAVED')).toBe('soil');
    expect(surfaceTag('asfalt;beton')).toBe('asphalt');
    expect(
        airfieldMaterial({ kind: 'runway', surface: 'unpaved' }, true, false)
    ).toBe('soil');
    expect(
        airfieldMaterial({ kind: 'taxiway', landUse: 'meadow' }, false, true)
    ).toBe('grass');
    expect(airfieldMaterial({ kind: 'runway' }, false, false)).toBe('grass');
    expect(roadKind({ kind: 'road', surface: 'dirt' }, { data: {} })).toBe(
        'soil'
    );
    expect(vegetationClearance([area('road')], true)(45, 45)).toBe(false);
});

test('unfamiliar maps use stable local density and preserve surveyed heights', () => {
    const features = Array.from({ length: 25 }, (_, i) => ({
        ...area('building', (i % 5) * 25, Math.floor(i / 5) * 25, 20),
        id: 'building-' + i,
        height: 8
    }));
    features.push({
        ...area('building', 2800, 0, 20),
        id: 'isolated',
        height: 8
    });
    features[0].heightEstimated = false;
    const run = (features) => {
        const data = {
            landscape: 'arid',
            features: features.map((f) => ({ ...f }))
        };
        prepareRegion(data, { land: {}, uses: {}, fixed: [], buried: [] });
        return data.features.map((f) => f.height);
    };
    const heights = run(features);
    expect(heights).toEqual(run(features.reverse()).reverse());
    expect(heights[0]).toBe(8);
    expect(Math.min(...heights.slice(1, -1))).toBeGreaterThanOrEqual(10);
    expect(heights.at(-1)).toBeLessThanOrEqual(10);
});
