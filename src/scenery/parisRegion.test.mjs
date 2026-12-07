import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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
    it('contains the three airports, Versailles and an unobstructed southwest runway start', () => {
        /** @type {import('./geography.js').GeoData} */
        const data = read('map.json');
        data.airfield = missionFor('paris').airfield;
        const world = createGeography(data, read('elevation.json'), {
            icao: 'LFPB',
            runwayRef: '03/21',
            reverse: true
        });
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
