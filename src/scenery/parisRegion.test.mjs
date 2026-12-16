import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { createGeography } from './geography.js';
import { missionFor } from '../ui/missions.js';

/** @param {string} name */
function read(name) {
    return JSON.parse(
        readFileSync(
            new URL('../../data/paris/' + name, import.meta.url),
            'utf8'
        )
    );
}

describe('Paris regional scenery', () => {
    let world;
    beforeAll(() => {
        /** @type {import('./geography.js').GeoData} */
        const data = read('map.json');
        data.airfield = missionFor('paris').airfield;
        data.centralSeine = read('seine.json');
        world = createGeography(data, read('elevation.json'), {
            icao: 'LFPB',
            runwayRef: '03/21',
            reverse: true
        });
    });
    it('keeps exposed tracks but excludes tunnels from the ground map', () => {
        const rails = new Set(
            world.data.features
                .filter((f) => f.kind === 'rail')
                .map((f) => f.id)
        );
        // RER A and EOLE under the avenue at Porte Maillot.
        for (const id of [
            'w618573672',
            'w680119419',
            'w639745509',
            'w639745510'
        ])
            expect(rails.has(id), id).toBe(false);
        // The Saint-Lazare line enters a tunnel and reappears in an open cutting.
        expect(rails.has('w989314097')).toBe(true);
        expect(rails.has('w122617774')).toBe(false);
        expect(rails.has('w332245459')).toBe(true); // layer=-1
    });
    it('keeps underground stations out of the skyline and streamed street fronts', () => {
        const buildings = new Set(
            world.data.features
                .filter((f) => f.kind === 'building')
                .map((f) => f.id)
        );
        for (const tile of ['12-10', '13-10', '14-11']) {
            const pack = readFileSync(
                new URL(
                    `../../public/paris-detail/b-${tile}.gz`,
                    import.meta.url
                )
            );
            for (const [id] of JSON.parse(gunzipSync(pack).toString()))
                buildings.add(id);
        }
        // The two Porte Maillot platforms used to come from different layers.
        for (const id of [
            'w680445938-0',
            'w680445937-0', // Porte Maillot
            'w680326898-0', // Argentine
            'w680443650-0', // Pont de Neuilly
            'w415077613-0' // Musée d’Orsay, tagged as a train station
        ])
            expect(buildings.has(id), id).toBe(false);
        // Keep the one-storey structure beside Pont de Neuilly.
        expect(buildings.has('w190436055-0')).toBe(true);
        // Hall Pasteur at Montparnasse has a negative layer but is above ground.
        expect(buildings.has('w29402542-0')).toBe(true);
    });
    it('preserves water clearance over a moored houseboat and between bridge piers', () => {
        const { quays } = world;
        const x = -7416.85,
            z = 3571.15;
        const surface = quays.level(x, z);
        expect(world.obstacle(x, z, surface + 2, 0)).toBe('building');
        expect(world.obstacle(x, z, surface + 6, 0)).toBe('');
        const river = quays.level(-7421, 3193);
        expect(world.obstacle(-7421, 3193, river + 1, 0)).toBe('building');
        expect(
            world.obstacle(-7440, 3191, quays.level(-7440, 3191) + 1, 0)
        ).toBe('');
    });
    it('contains the three airports, Versailles and an unobstructed southwest runway start', () => {
        const data = world.data;
        expect(world.width / 1000).toBeCloseTo(50.5, 1);
        expect(world.depth / 1000).toBeCloseTo(37.8, 1);
        expect(world.onRunway(world.spawn.x, world.spawn.z)).toBe(true);
        expect(Math.cos(world.spawn.yaw)).toBeLessThan(0);
        expect(Math.sin(world.spawn.yaw)).toBeLessThan(0);
        expect(
            world.obstacle(world.spawn.x, world.spawn.z, world.spawn.y + 2)
        ).toBeFalsy();
        for (const icao of ['LFPB', 'LFPG', 'LFPO'])
            expect(
                data.features.some(
                    (f) => f.kind === 'airfield' && f.icao === icao
                )
            ).toBe(true);
        expect(data.features.some((f) => f.palace)).toBe(true);
    });
});
