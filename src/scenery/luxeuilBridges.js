import { offsetLine } from './scenerySurfaces.js';

// OSM ways in source order, with a junction-free approach on each bank.
// The heights are visual estimates. These short spans need no river piers.
const crossings = [
    [524216533, 224445052, 224445053], // Lanterne
    [191907700, 860060043, 860060042], // Durgeon
    [560564045, 224990868, 224990867], // Lanterne, primary road
    [309264049, 323801489, 323801490], // Durgeon
    [335200411, 113117397, 113117400], // River north of the airfield
    [250927494, 251124285, 251124286], // Planey
    [126788517, 309534293, 309534296], // Combeauté, tertiary road
    [161973168, 309522970, 309522969] // Combeauté, primary road
];
const approach = 65;

/** @param {import('./geography.js').GeoFeature} feature
 * @param {number} section
 * @param {number} rise
 * @param {(x:number,z:number)=>number} height */
function profile(feature, section, rise, height) {
    const { points } = feature;
    const distances = [0];
    for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1];
        distances.push(
            distances[i - 1] + Math.hypot(points[i][0] - x, points[i][1] - z)
        );
    }
    const length = distances[distances.length - 1];
    const samples = [];
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
            b = points[i];
        const segment = distances[i] - distances[i - 1];
        const steps = Math.ceil(segment / 5);
        for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
            const t = j / steps;
            const x = a[0] + (b[0] - a[0]) * t,
                z = a[1] + (b[1] - a[1]) * t;
            const along = distances[i - 1] + t * segment;
            const fromDeck =
                section === 0 ? length - along : section === 2 ? along : 0;
            const u = Math.max(0, 1 - fromDeck / approach);
            samples.push([x, height(x, z) + rise * u * u * (3 - 2 * u), z]);
        }
    }
    return {
        feature,
        distances,
        length,
        samples,
        lift: rise,
        start: section === 0 ? 0 : rise,
        end: section === 2 ? 0 : rise,
        joins: /** @type {number[][]} */ ([])
    };
}

/** @param {import('./geography.js').GeoFeature[]} roads
 * @param {(x:number,z:number)=>number} height */
export function luxeuilBridgeProfiles(roads, height) {
    const byId = new Map(roads.map((f) => [f.id, f]));
    return crossings.flatMap((ids) => {
        const [west, deck, east] = ids.map((id) => byId.get('w' + id + '-0'));
        if (
            !west ||
            !deck ||
            !east ||
            deck.bridge !== 'yes' ||
            west.bridge ||
            east.bridge
        )
            return [];
        const roads = [west, deck, east];
        if (
            roads.some(
                (road, i) =>
                    road.width !== deck.width ||
                    road.tunnel ||
                    road.covered ||
                    (i > 0 &&
                        String(road.points[0]) !==
                            String(roads[i - 1].points.at(-1)))
            )
        )
            return [];
        // The sloping bank north of the airfield needs another 20 cm to
        // keep the underside clear across both lanes.
        const rise = deck.id === 'w113117397-0' ? 2.4 : 2.2;
        const parts = roads.map((road, i) => profile(road, i, rise, height));
        if (parts[0].length < approach || parts[2].length < approach) return [];
        // Mitre the whole road once, so the deck and both banks share corners.
        const points = parts.flatMap((p, i) =>
            p.samples.slice(i ? 1 : 0).map(([x, , z]) => [x, z])
        );
        const normals = offsetLine(points, 1).map(([x, z], i) => [
            x - points[i][0],
            z - points[i][1]
        ]);
        let first = 0;
        for (const part of parts) {
            part.joins = normals.slice(first, first + part.samples.length);
            first += part.samples.length - 1;
        }
        return parts;
    });
}
