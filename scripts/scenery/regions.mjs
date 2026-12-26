import { globSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { flightRoster } from '../../src/aircraft/roster.js';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const same = (a, b) =>
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((v, i) => Number.isFinite(v) && Math.abs(v - b[i]) < 1e-8);

// Only public inputs are eligible for the download directory. Import caches
// and auxiliary files never become public just because a region is discovered.
export function regionSources(region) {
    return [
        ...new Set([
            ...Object.values(region.sources),
            ...(region.provider === 'seine'
                ? ['seine.json', 'fabric.png']
                : region.provider === 'overture'
                  ? ['map-pois.json']
                  : [])
        ])
    ];
}

export function readRegions(root = 'data') {
    const flights = new Set();
    return globSync('*/region.json', { cwd: root })
        .sort()
        .map((file) => {
            const spec = read(join(root, file));
            const { id, icao, provider = 'local', sources, departure } = spec;
            const check = (ok, field) => {
                if (!ok) throw Error(`Invalid ${field} in ${file}`);
            };
            check(
                typeof id === 'string' &&
                    slug.test(id) &&
                    file === id + '/region.json',
                'region id'
            );
            check(
                typeof spec.title === 'string' &&
                    spec.title &&
                    typeof spec.airport === 'string' &&
                    spec.airport &&
                    /^[A-Z0-9]{4}$/.test(icao),
                'title or airport'
            );
            check(
                ['local', 'seine', 'overture'].includes(provider),
                'source provider'
            );
            check(
                sources?.map && sources.elevation && sources.credits,
                'required sources'
            );
            for (const [role, name] of Object.entries(sources)) {
                check(
                    ['map', 'elevation', 'life', 'credits'].includes(role) &&
                        typeof name === 'string' &&
                        /^[a-zA-Z0-9_-]+\.(?:json|md)$/.test(name) &&
                        name.endsWith(role === 'credits' ? '.md' : '.json'),
                    role
                );
                check(
                    statSync(join(root, id, name), { throwIfNoEntry: false })
                        ?.size,
                    role
                );
            }
            check(
                !departure ||
                    departure === 'longest' ||
                    (typeof departure.runwayRef === 'string' &&
                        departure.runwayRef &&
                        (departure.reverse === undefined ||
                            typeof departure.reverse === 'boolean')),
                'departure'
            );
            const grid = spec.import;
            check(
                grid?.bounds?.length === 4 &&
                    grid.origin?.length === 2 &&
                    [...grid.bounds, ...grid.origin].every(Number.isFinite) &&
                    grid.bounds[0] < grid.bounds[2] &&
                    grid.bounds[1] < grid.bounds[3] &&
                    Number.isInteger(grid.zoom) &&
                    [129, 257, 513].includes(grid.size),
                'import grid'
            );
            const delivery = spec.delivery;
            if (delivery !== undefined) {
                check(
                    delivery &&
                        typeof delivery.root === 'string' &&
                        /^(?:https:\/\/[a-zA-Z0-9.-]+\/|\/?)[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(
                            delivery.root
                        ) &&
                        /^[a-f0-9]{64}$/.test(delivery.version) &&
                        (delivery.terrain === undefined ||
                            typeof delivery.terrain === 'boolean'),
                    'scenery delivery'
                );
            }
            const streamed = provider !== 'local';
            check(!streamed || sources.life, 'life for streamed provider');
            for (const plane of ['near', 'far'])
                check(
                    spec[plane] === undefined ||
                        (Number.isFinite(spec[plane]) && spec[plane] > 0),
                    plane
                );
            const missions = spec.flights ?? [
                { id, aircraft: 'cessna', name: 'Robin DR400' }
            ];
            check(Array.isArray(missions) && missions.length, 'flights');
            for (const flight of missions) {
                check(
                    typeof flight.id === 'string' &&
                        slug.test(flight.id) &&
                        !flights.has(flight.id),
                    'duplicate or invalid flight id'
                );
                flights.add(flight.id);
                check(typeof flight.name === 'string', 'flight name');
                try {
                    flightRoster(flight);
                } catch (error) {
                    throw Error(
                        `${file} flight ${flight.id}: ${error.message}`,
                        { cause: error }
                    );
                }
                for (const image of [
                    flight.image,
                    flight.preview,
                    flight.portraitPreview
                ]) {
                    check(
                        !image || /^[\w-]+(?:\.(?:png|webp))?$/.test(image),
                        'image'
                    );
                }
            }
            // Existing authored sites have their own placement functions.
            // A plain footprint needs only its source ID and optional span.
            const landmarks = Object.create(null),
                mapped = Object.create(null);
            for (const [key, entry] of Object.entries(spec.landmarks ?? {})) {
                const custom = typeof entry === 'number';
                const size = custom ? entry : entry?.size;
                check(
                    slug.test(key) &&
                        (size === undefined ||
                            (Number.isFinite(size) && size > 0)),
                    'landmark ' + key
                );
                if (!custom) {
                    check(
                        typeof entry?.feature === 'string' &&
                            entry.feature &&
                            !Object.hasOwn(mapped, entry.feature),
                        'landmark feature ' + key
                    );
                    mapped[entry.feature] = key;
                }
                landmarks[key] = size ?? 0;
            }
            check(
                !('crossings' in spec) || Array.isArray(spec.crossings),
                'crossings'
            );
            check(
                !('supplementalStreets' in spec) ||
                    (typeof spec.supplementalStreets === 'string' &&
                        /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(
                            spec.supplementalStreets
                        )),
                'supplementalStreets'
            );
            const compact = spec.compact ?? streamed;
            check(typeof compact === 'boolean', 'compact');
            return {
                id,
                title: spec.title,
                icao,
                airfield: spec.airport + ' · ' + icao,
                provider,
                crossings: spec.crossings,
                ...(delivery ? { delivery } : {}),
                supplementalStreets: spec.supplementalStreets,
                streamed,
                compact,
                sources,
                grid,
                flights: missions,
                landmarks,
                mapped: Object.keys(mapped).length ? mapped : undefined,
                landmarkBytes: Object.fromEntries(
                    Object.keys(landmarks).map((key) => [
                        key,
                        statSync(join('public/scenery', key + '.glb'), {
                            throwIfNoEntry: false
                        })?.size ?? 0
                    ])
                ),
                longest: departure === 'longest',
                departure: departure?.runwayRef
                    ? { ...departure, icao }
                    : undefined,
                near: spec.near,
                far: spec.far
            };
        });
}

export function readGeography(region, root = 'data') {
    const { id, sources, grid } = region;
    const load = (name) => read(join(root, id, name));
    const data = load(sources.map),
        elevation = load(sources.elevation);
    if (
        !same(grid.bounds, data.bounds) ||
        !same(grid.origin, data.origin) ||
        !same(grid.bounds, elevation.bounds) ||
        grid.size !== elevation.size ||
        elevation.values.length !== grid.size ** 2 ||
        !elevation.values.every(Number.isFinite)
    )
        throw Error(id + ': map and elevation must match the import grid');
    const runways = data.features.filter((f) => f.line && f.kind === 'runway');
    if (!runways.length) throw Error(id + ': missing runway');
    if (runways.length > 1 && !region.longest && !region.departure)
        throw Error(id + ': ambiguous departure, specify a runway or longest');
    const life = sources.life ? load(sources.life) : {};
    data.airfield = region.icao;
    data.regionalSites = true;
    return {
        data,
        elevation,
        life: { trees: {}, land: {}, uses: {}, ...life }
    };
}

// Run after provider normalization so Overture IDs can also be selected.
export function validateLandmarks(region, world) {
    for (const id of Object.keys(region.mapped ?? {})) {
        const matches = world.data.features.filter(
            (f) => f.id === id && f.kind === 'building' && f.points.length >= 4
        );
        if (matches.length !== 1 || world.replacedLandmarks.has(id))
            throw Error(
                region.id +
                    ': missing or already replaced landmark footprint ' +
                    id
            );
    }
}
