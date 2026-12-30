import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
    readRegions,
    readGeography,
    regionSources
} from '../../scripts/scenery/regions.mjs';
import { readCatalog } from '../../scripts/missions.mjs';
import { regions, packPath } from './regions.js';
import { loadRegion } from './loadRegion.js';
import { sceneryGrid, districtIndex } from './spatial.js';

const roots = [];
afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    for (const dir of roots.splice(0))
        rmSync(dir, { recursive: true, force: true });
});

function fixture() {
    const root = mkdtempSync(join(tmpdir(), 'open-skies-'));
    roots.push(root);
    const id = 'new-valley';
    const dir = join(root, id);
    mkdirSync(dir);
    const save = (name, data) =>
        writeFileSync(join(dir, name), JSON.stringify(data));
    const bounds = [47, 1, 47.02, 1.08],
        origin = [47.005, 1.04];
    const spec = {
        id,
        icao: 'ZZZZ',
        title: 'Valley',
        airport: 'Another field',
        import: { bounds, origin, zoom: 11, size: 129 },
        sources: {
            map: 'local.json',
            elevation: 'dem.json',
            credits: 'credits.md'
        }
    };
    const map = {
        origin,
        bounds,
        features: [
            {
                id: 'one',
                kind: 'runway',
                line: true,
                points: [
                    [-510, 0],
                    [510, 0]
                ],
                holes: []
            }
        ],
        places: []
    };
    const dem = { bounds, size: 129, values: Array(129 ** 2).fill(20) };
    save('region.json', spec);
    save('credits.md', 'Fixture only');
    save('local.json', map);
    save('dem.json', dem);
    return { root, spec, map, dem, save };
}
it('discovers a map with no supplements and supports two flights with one asset root', async () => {
    const { root, spec, save, map, dem } = fixture();
    const [base] = readRegions(root);
    expect(readCatalog(root, root).missions[0].id).toBe('new-valley');
    expect(regionSources(base)).toEqual([
        'local.json',
        'dem.json',
        'credits.md'
    ]);
    expect(readGeography(base, root).life.trees).toEqual({});
    spec.flights = [
        { id: 'training', name: 'Robin', aircraft: 'cessna' },
        { id: 'fast', name: 'Mirage', aircraft: 'mirage' }
    ];
    save('region.json', spec);
    const {
        regions: [region],
        missions
    } = readCatalog(root, root);
    expect(missions).toHaveLength(2);
    expect(packPath({ ...region, version: 'v1' })).toMatch(
        /cities\/v1\/new-valley\/$/
    );
    const fetcher = vi.fn(async (url) =>
        globalThis.Response.json(url.endsWith('dem.json') ? dem : map)
    );
    vi.stubGlobal('fetch', fetcher);
    for (const flight of missions) {
        const { life, world } = await loadRegion(
            { ...region, title: flight.name },
            false,
            false,
            true
        );
        expect(life.trees).toEqual({});
        expect(world.data.airfield).toBe('ZZZZ');
        expect(world.runway.id).toBe('one');
        expect(world.terrainSegments).toBe(256);
    }
    expect(fetcher.mock.calls.map(([url]) => url.split('/data/')[1])).toEqual([
        'new-valley/local.json',
        'new-valley/dem.json',
        'new-valley/local.json',
        'new-valley/dem.json'
    ]);
});
it('loads compressed production geography once with or without host gzip decoding', async () => {
    vi.stubEnv('PROD', true);
    const { root, map, dem } = fixture();
    const [region] = readRegions(root);
    const fetcher = vi.fn(async (url) =>
        url.endsWith('dem.json.gz')
            ? globalThis.Response.json(dem, {
                  headers: { 'Content-Encoding': 'gzip' }
              })
            : new globalThis.Response(gzipSync(JSON.stringify(map)))
    );
    vi.stubGlobal('fetch', fetcher);
    const { world } = await loadRegion(region, false, false, true);
    expect(world.runway.id).toBe('one');
    expect(fetcher.mock.calls.map(([url]) => url.split('/data/')[1])).toEqual([
        'new-valley/local.json.gz',
        'new-valley/dem.json.gz'
    ]);
});
it('rejects source escapes, unsupported layers, ambiguous departures and mismatched grids', () => {
    const { root, spec, map, dem, save } = fixture();
    const [base] = readRegions(root);
    for (const extra of [
        { credits: 'absent.md' },
        { map: '../other.json' },
        { unlisted: 'local.json' }
    ]) {
        save('region.json', {
            ...spec,
            sources: { ...spec.sources, ...extra }
        });
        expect(() => readRegions(root)).toThrow('new-valley');
    }
    save('local.json', {
        ...map,
        features: [...map.features, ...map.features]
    });
    expect(() => readGeography(base, root)).toThrow('ambiguous');
    save('dem.json', { ...dem, size: 257 });
    expect(() => readGeography(base, root)).toThrow('import grid');
});
it('maps negative metres and an asymmetric grid without aliasing opposite skyline edges', () => {
    const grid = sceneryGrid({ bounds: [-1, -1, 2, 3], origin: [0, 0] }, 513);
    expect(grid).toMatchObject({
        minX: -111320,
        maxZ: 111320,
        depth: 333960,
        width: 445280,
        terrainSegments: 512
    });
    expect(districtIndex(-64, -64)).toBe(0);
    expect(districtIndex(63, 63)).toBe(128 ** 2 - 1);
    expect(() => districtIndex(-65, 1)).toThrow();
    expect(() => districtIndex(0, 64)).toThrow();
});
it('preserves the nine progressive pairs and compact policy independent of provider labels', () => {
    const pairs = regions.flatMap((r) => Object.keys(r.landmarks));
    expect(new Set(pairs).size).toBe(9);
    expect(regions.filter((r) => r.compact).map((r) => r.icao)).toEqual([
        'OMAM',
        'LFPB',
        'OIII'
    ]);
});

it('rejects invalid aircraft assignments at build time with the flight ID', () => {
    const { root, spec, save } = fixture();
    for (const invalid of [
        { aircraft: 'typo' },
        { companions: ['typo'] },
        { range: 'southern' }
    ]) {
        save('region.json', {
            ...spec,
            flights: [
                {
                    id: 'training',
                    name: 'Flight',
                    aircraft: 'mirage',
                    ...invalid
                }
            ]
        });
        expect(() => readCatalog(root, root)).toThrow(/new-valley.*training/);
    }
});
