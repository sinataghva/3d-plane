import { execFileSync } from 'node:child_process';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';
import { openCollisionPages } from './collisionPages.js';
import { cityCollision } from './cityStream.js';

// Entirely synthetic. No known airport, landmark catalog, life file or override.
function mixedValley(dir) {
    const bounds = [46.97, 0.94, 47.03, 1.06],
        origin = [47, 1],
        size = 129;
    const save = (file, data) =>
        writeFileSync(join(dir, file), JSON.stringify(data));
    save('region.json', {
        id: 'mixed-valley',
        airport: 'Test field',
        icao: 'ZZZZ',
        title: 'Mixed valley',
        import: { bounds, origin, size, zoom: 11 },
        sources: {
            map: 'map.json',
            elevation: 'dem.json',
            credits: 'credits.md'
        }
    });
    writeFileSync(join(dir, 'credits.md'), 'Synthetic test geometry');
    save('dem.json', { size, bounds, values: Array(size ** 2).fill(20) });
    const line = (id, kind, points, width, tags = {}) => ({
        id,
        kind,
        points,
        width,
        holes: [],
        line: true,
        ...tags
    });
    const area = (id, kind, x, z, w, d) => ({
        id,
        kind,
        line: false,
        holes: [],
        height: 10,
        points: [
            [x, z],
            [x + w, z],
            [x + w, z + d],
            [x, z + d],
            [x, z]
        ]
    });
    const road = (id, x, end, tags = {}) =>
        line(
            id,
            'road',
            [
                [x, 400],
                [end, 400]
            ],
            8,
            { class: 'secondary', ...tags }
        );
    save('map.json', {
        bounds,
        origin,
        places: [],
        features: [
            line(
                'strip',
                'runway',
                [
                    [-800, 0],
                    [600, 0]
                ],
                28,
                { ref: '09/27' }
            ),
            area('woods', 'forest', -2200, 800, 550, 750),
            area('farm', 'field', -1100, 900, 450, 400),
            line(
                'river',
                'waterway',
                [
                    [1000, 100],
                    [1000, 800]
                ],
                5,
                { waterwayType: 'river' }
            ),
            road('west', -200, 990),
            road('deck', 990, 1010, { bridge: 'yes' }),
            road('east', 1010, 1900),
            road('street', 2000, 3100),
            area('anchor', 'building', 2220, 470, 25, 20),
            area('house', 'building', 2270, 470, 25, 20)
        ]
    });
}

it('compiles a new mixed region with roads, trees and collision independent of detail pages', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'open-skies-pack-'));
    try {
        const input = join(cwd, 'data/mixed-valley');
        mkdirSync(input, { recursive: true });
        mixedValley(input);
        // Keep generated assets outside the application cache.
        for (const name of ['scripts', 'src'])
            symlinkSync(resolve(name), join(cwd, name), 'junction');
        const version = '0123456789abcdef';
        execFileSync(
            process.execPath,
            [
                resolve('scripts/scenery/prepare-cities.mjs'),
                version,
                'mixed-valley'
            ],
            { cwd }
        );
        const root = join(
            cwd,
            'node_modules/.cache/open-skies',
            version,
            'mixed-valley'
        );
        const bytes = (name) =>
            gunzipSync(readFileSync(join(root, name + '.gz')));
        const json = (name) => JSON.parse(bytes(name).toString());
        const { region, manifest, counts, collisionIndex } = json('region');
        expect(region.crossings.map((row) => row.slice(0, 3))).toEqual([
            ['west', 'deck', 'east']
        ]);
        expect(counts.trees).toBeGreaterThan(0);
        expect(json('landscape')).toMatchObject({ wood: true, cover: true });
        for (const prefix of ['s', 't', 'b', 'h'])
            expect(manifest.some((key) => key.startsWith(prefix))).toBe(true);
        expect(region.features.some((f) => f.id === 'house')).toBe(false);
        const collision = cityCollision(
            Uint8Array.from(bytes('collision')).buffer
        );
        expect(collision(2280, 480, 3)).toBe(true);
        expect(collision(2280, 480, 100)).toBe(false);
        const requests = [];
        vi.stubGlobal('fetch', async (name) => {
            requests.push(name);
            return new globalThis.Response(readFileSync(join(root, name)));
        });
        const paged = await openCollisionPages(
            '',
            collisionIndex,
            cityCollision
        );
        expect(paged.update([collisionIndex.spawn])).toBe(true);
        const target = { x: 2280, z: 480 };
        await paged.prepare([target]);
        expect(paged.update([target])).toBe(true);
        expect(requests).toEqual(['contact-1,0.gz']);
        for (const x of [2269.99, 2270, 2280, 2294.99, 2295]) {
            for (const altitude of [3, 9.999, 10, 100])
                expect(paged.collision(x, 480, altitude)).toBe(
                    collision(x, 480, altitude)
                );
        }
        paged.dispose();
    } finally {
        vi.unstubAllGlobals();
        rmSync(cwd, { recursive: true, force: true });
    }
}, 20000);
