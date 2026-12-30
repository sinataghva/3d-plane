import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flightRoster } from '../src/aircraft/roster.js';
import { readRegions } from './scenery/regions.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const stem = (value) => text(value) && /^[\w-]+$/.test(value);

function validateMission(flight, file) {
    const { id, region, scenario, music, loadingSlides, guide } = flight;
    const check = (ok, field) => {
        if (!ok) throw Error(`${file} flight ${id}: invalid ${field}`);
    };
    check(text(id) && slug.test(id), 'flight id');
    check(text(flight.name), 'flight name');
    for (const key of ['title', 'description', 'playLabel'])
        if (flight[key] !== undefined) check(text(flight[key]), key);
    if (flight.order !== undefined)
        check(Number.isFinite(flight.order), 'order');
    if (flight.badge !== undefined)
        check(['iiaf', 'french'].includes(flight.badge), 'badge');
    if (flight.image !== undefined)
        check(
            text(flight.image) &&
                /^[\w-]+(?:\.(?:png|webp))?$/.test(flight.image),
            'image'
        );
    for (const key of ['preview', 'portraitPreview'])
        if (flight[key] !== undefined) check(stem(flight[key]), key);
    if (loadingSlides !== undefined)
        check(
            Array.isArray(loadingSlides) &&
                loadingSlides.every(
                    (slide) =>
                        stem(slide?.image) &&
                        text(slide.caption) &&
                        text(slide.detail) &&
                        (slide.centered === undefined ||
                            typeof slide.centered === 'boolean')
                ),
            'loadingSlides'
        );
    if (guide !== undefined)
        check(
            text(guide?.label) && text(guide.brief) && text(guide.taxi),
            'guide'
        );
    let roster;
    try {
        roster = flightRoster(flight);
    } catch (error) {
        throw Error(`${file} flight ${id}: ${error.message}`, { cause: error });
    }
    if (music !== undefined)
        check(music === 'al-dhafra' && roster.primary === 'rafale', 'music');
    // These routines have authored positions on a particular chart.
    if (scenario !== undefined)
        check(
            scenario === 'provence' &&
                region === 'gulf' &&
                roster.primary === 'rafale' &&
                !roster.companions.length,
            'scenario'
        );
    if (roster.range) check(region === 'tehran', 'range region');
}

// Keep mission edits out of scenery hashes and the offline geography compiler.
export function readCatalog(dataRoot = 'data', missionRoot = 'missions') {
    const regions = [];
    const missions = [];
    const ids = new Set();
    function add(flight, file) {
        validateMission(flight, file);
        if (ids.has(flight.id))
            throw Error(`${file}: duplicate flight id ${flight.id}`);
        ids.add(flight.id);
        missions.push(flight);
    }
    const descriptors = readRegions(dataRoot);
    for (const file of globSync('*/mission.json', {
        cwd: missionRoot
    }).sort()) {
        const flight = JSON.parse(
            readFileSync(join(missionRoot, file), 'utf8')
        );
        if (file !== flight?.id + '/mission.json')
            throw Error(`${file}: mismatched flight id`);
        if (!descriptors.some((r) => r.id === flight.region))
            throw Error(`${file}: unknown region ${flight.region}`);
        add(flight, file);
    }
    // Existing local packages can still supply inline flights or omit them
    // for a single Robin departure. An explicit mission replaces that default.
    for (const { flights, ...region } of descriptors) {
        regions.push(region);
        const file = region.id + '/region.json';
        if (flights !== undefined) {
            if (!Array.isArray(flights) || !flights.length)
                throw Error(`Invalid flights in ${file}`);
            for (const flight of flights)
                add({ ...flight, region: region.id }, file);
        } else if (!missions.some((m) => m.region === region.id)) {
            add(
                {
                    id: region.id,
                    region: region.id,
                    aircraft: 'cessna',
                    name: 'Robin DR400'
                },
                file
            );
        }
    }
    missions.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
    return { regions, missions };
}
