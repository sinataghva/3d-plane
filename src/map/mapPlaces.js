import { regionalLandmarks } from '../scenery/regionalLandmarks.js';
import { gulfPorts, overviewNames, coastal } from './gulfPlaces.js';
const principal = new Set([
    'Paris',
    'Saint-Denis',
    'Versailles',
    'Créteil',
    'Montreuil',
    'Saint-Germain-en-Laye',
    "Saint-Cyr-l'École",
    'Saint-Cyr-l’École',
    'Luxeuil-les-Bains',
    'Tehran',
    'تهران',
    'Rey',
    'ری'
]);
const rankByKind = new Map([
    ['city', 3],
    ['town', 4],
    ['village', 5],
    ['suburb', 6],
    ['hamlet', 7]
]);
/** @typedef {{name:string,kind:string,point:number[],rank:number}} MapPlace */
/** @typedef {import('../scenery/geography.js').Geography} Geography */
/** @type {WeakMap<Geography,MapPlace[]>} */
const cache = new WeakMap();

/** Both map scales use the same local names, geometry and display priorities.
 * @param {Geography} world */
export function mapPlaces(world) {
    const cached = cache.get(world);
    if (cached) return cached;
    const { data, spawn } = world;
    const gulf = data.airfield?.includes('OMAM');
    /** @type {MapPlace[]} */
    const places = [];
    const airport = data.airfieldLabel || data.airfield;
    if (spawn && airport)
        places.push({
            name: airport,
            kind: 'airport',
            point: [spawn.x, spawn.z],
            rank: 0
        });
    if (world.frame && data.airfield?.includes('LFPB')) {
        for (const [
            name,
            lat,
            lon
        ] of /** @type {[string,number,number][]} */ ([
            ['Charles de Gaulle · LFPG', 49.0097, 2.5479],
            ['Orly · LFPO', 48.7262, 2.3652]
        ])) {
            const { x, z } = world.frame.local(lat, lon);
            places.push({ name, kind: 'airport', point: [x, z], rank: 0 });
        }
    }
    if (world.frame && gulf) {
        for (const [index, [name, lat, lon]] of gulfPorts.entries()) {
            const { x, z } = world.frame.local(lat, lon);
            places.push({
                name,
                kind: 'port',
                point: [x, z],
                rank: index === 0 ? 0.9 : 2 + index * 0.35
            });
        }
    }
    const landmarks =
        data.origin && data.features ? regionalLandmarks(data) : [];
    for (const [i, landmark] of landmarks.entries()) {
        places.push({
            name: landmark.name,
            kind: 'landmark',
            point: [landmark.x, landmark.z],
            rank: i === 0 ? 0.95 : 1.5 + Math.min(3, i / 4)
        });
    }
    const palace = data.features?.find((f) => f.palace);
    if (palace && !landmarks.some((l) => l.id === 'versailles'))
        places.push({
            name: 'Château de Versailles',
            kind: 'landmark',
            point: palace.points[0],
            rank: 0.95
        });
    for (const place of data.places ?? []) {
        const { id, point, kind } = place;
        const name = gulf && place.name === 'Seerik' ? 'Sirik' : place.name;
        if (
            id === 5904296730 &&
            data.airfield?.includes('OIII') &&
            !landmarks.some((l) => l.id === 'sarband')
        ) {
            places.push({
                name: 'Darband · ' + name,
                kind: 'landmark',
                point,
                rank: 2
            });
            continue;
        }
        const rank = rankByKind.get(kind);
        if (rank === undefined || (gulf && name === 'Saham' && kind !== 'city'))
            continue;
        const index = gulf ? coastal.indexOf(name) : -1;
        places.push({
            name,
            kind,
            point,
            rank: (gulf ? overviewNames : principal).has(name)
                ? 1
                : index >= 0
                  ? 2 + index * 0.19
                  : rank
        });
    }
    places.sort((a, b) => a.rank - b.rank);
    cache.set(world, places);
    return places;
}
