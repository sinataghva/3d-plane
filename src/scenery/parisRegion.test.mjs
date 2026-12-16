import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { indexScenerySurfaces } from './scenerySurfaces.js';
import { createGeography } from './geography.js';
import { parisLandmarks } from './parisLandmarks.js';
import { architecture, createArchitecture } from './parisArchitecture.js';
import { DoubleSide, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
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
    it('replaces pylons and station buildings in the regional and local layers', () => {
        for (const id of [
            'w230227013-0',
            'w230227014-0',
            'w230227015-0',
            'w64959941-0',
            'w54031755-0',
            'w78473260-0',
            'w249012590-0'
        ])
            expect(world.replacedLandmarks.has(id), id).toBe(true);
        expect(world.replacedLandmarks.has('w618758844-0')).toBe(false);
        const station =
            world.quays.bridges.mesh.getObjectByName('Pont de Bir-Hakeim');
        const hit = (x, y, z) => {
            const p = station.localToWorld(new Vector3(x, y, z));
            return world.obstacle(p.x, p.z, p.y, 0);
        };
        expect(hit(0, 19, 228)).toBe('building');
        expect(hit(0, 12, 228)).not.toBe('building');
        expect(hit(0, 12, 188)).toBe('building');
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

    it('checks the Louvre wings and distinguishes covered courts from open ones', () => {
        const l = parisLandmarks(world.data).find((l) => l.id === 'louvre');
        const hit = (x, z, y = 14) =>
            world.obstacle(
                l.x + x * Math.cos(l.yaw) + z * Math.sin(l.yaw),
                l.z - x * Math.sin(l.yaw) + z * Math.cos(l.yaw),
                world.height(l.x, l.z) + y,
                0
            );
        expect(hit(-305, 167)).toBe('building');
        expect(hit(337, 35)).toBe('building');
        for (const [x, z] of [
            [15, 138],
            [93, 138],
            [15, -70],
            [93, -66],
            [148, -64],
            [265, 33]
        ]) {
            expect(hit(x, z)).toBe('');
            expect(hit(x, z, 21)).toBe(z < 0 ? 'building' : '');
            expect(hit(x, z, 24)).toBe('');
        }
    });
    it('leaves dry ground around the July Column and water in the Arsenal basin', () => {
        expect(world.replacedLandmarks.has('w227757683-0')).toBe(true);
        expect(
            world.obstacle(3232, 1874, world.height(3232, 1874) + 36, 0)
        ).toBe('building');
        for (const [x, z] of [
            [3224, 1910],
            [3247, 1835]
        ])
            expect(world.obstacle(x, z, world.height(x, z) + 0.2, 0)).not.toBe(
                'water'
            );
        expect(
            world.obstacle(3177, 2060, world.height(3177, 2060) + 0.2, 0)
        ).toBe('water');
    });
    it('replaces mapped shells and fades details without dropping silhouettes', () => {
        const ids = new Set(
            world.data.features
                .filter((f) => f.kind === 'building')
                .map((f) => f.id)
        );
        const paint = new MeshLambertMaterial();
        for (const entry of architecture) {
            const l = parisLandmarks(world.data).find((l) => l.id === entry.id);
            if (!l.source) expect(entry.id).toBe('concorde');
            for (const source of [l.source, ...l.annexes].filter(Boolean))
                expect(ids.has(source), source).toBe(true);
            const { group, update } = createArchitecture(l, world, paint);
            const [shell, mid, near] = group.children;
            expect(group.children).toHaveLength(3);
            for (const mesh of group.children) {
                mesh.geometry.computeBoundingSphere();
                expect(
                    Number.isFinite(mesh.geometry.boundingSphere.radius)
                ).toBe(true);
                expect(mesh.geometry.attributes.position.count).toBeGreaterThan(
                    0
                );
            }
            const move = (d, q = 'high') =>
                update({ x: l.x + d, y: group.position.y, z: l.z }, q);
            move(0);
            expect(near.material.opacity).toBe(1);
            move(0.82 * (1050 + Math.max(l.width, l.depth) / 2));
            expect(near.material.opacity).toBeGreaterThan(0);
            expect(near.material.opacity).toBeLessThan(1);
            expect(mid.material.opacity).toBe(1);
            move(1700, 'low');
            expect(mid.visible).toBe(false);
            move(3500);
            expect(near.visible || mid.visible).toBe(false);
            expect(shell.visible).toBe(true);
        }
    });

    it('models both turns at Chaillot with individual treads and an open balcony underside', () => {
        const site = parisLandmarks(world.data).find(
            (l) => l.id === 'chaillot'
        );
        const { group } = createArchitecture(
            site,
            world,
            new MeshLambertMaterial({ side: DoubleSide })
        );
        // Raycast the solid mesh in palace coordinates without the detail layers.
        const shell = group.children[0];
        const down = new Vector3(0, -1, 0);
        const heightAt = (x, z) =>
            new Raycaster(new Vector3(x, 30, z), down).intersectObject(
                shell,
                false
            )[0].point.y;
        for (const s of [-1, 1]) {
            const first = Array.from({ length: 38 }, (_, i) =>
                heightAt(s * 49, 62 + (15 * (i + 0.5)) / 38)
            );
            const second = Array.from({ length: 53 }, (_, i) =>
                heightAt(s * (42.5 - (21 * (i + 0.5)) / 53), 83)
            );
            expect(
                new Set([...first, ...second].map((h) => h.toFixed(2))).size
            ).toBe(91);
            expect(first.at(-1)).toBeCloseTo(heightAt(s * 49, 83));
            expect(second.at(-1)).toBeCloseTo(heightAt(s * 18, 83));
        }
        const up = new Raycaster(new Vector3(4.6, 0, 76), new Vector3(0, 1, 0));
        expect(up.intersectObject(shell, false)[0].point.y).toBeCloseTo(4.6);
    });

    it('keeps the Warsaw Fountain level and replaces only its own water polygons', () => {
        const site = parisLandmarks(world.data).find(
            (l) => l.id === 'chaillot'
        );
        const { group } = createArchitecture(
            site,
            world,
            new MeshLambertMaterial({ side: DoubleSide })
        );
        const down = new Vector3(0, -1, 0);
        const c = Math.cos(site.yaw),
            s = Math.sin(site.yaw);
        const level = world.height(site.x + s * 200, site.z + c * 200);
        for (const [x, z] of [
            [-8, 161],
            [7, 184],
            [0, 212],
            [-9, 246],
            [1, 257]
        ]) {
            const wx = site.x + c * x + s * z,
                wz = site.z - s * x + c * z;
            const ray = new Raycaster(new Vector3(x, 30, z), down);
            const hit = ray.intersectObject(group.children[0], false)[0];
            expect(hit.point.y + group.position.y).toBeCloseTo(level, 4);
            expect(world.height(wx, wz)).toBeCloseTo(level, 4);
            expect(world.obstacle(wx, wz, level)).toBe('water');
        }
        const patches = (ids) => {
            const features = world.data.features.filter((f) => ids.has(f.id));
            expect(features).toHaveLength(ids.size);
            const water = [];
            indexScenerySurfaces(
                { ...world, data: { ...world.data, features } },
                500,
                (_x, _z, patch) => water.push(patch)
            );
            return water;
        };
        expect(patches(world.trocadero.pools)).toHaveLength(0);
        expect(patches(new Set(['w79742835-0']))).not.toHaveLength(0);
        expect(
            world.trocadero.height(site.x + s * 300, site.z + c * 300)
        ).toBeUndefined();
    });
});
