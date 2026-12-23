import { offsetLine } from './scenerySurfaces.js';

/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {[string,string,string,number]} Crossing */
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
            const x = t === 1 ? b[0] : a[0] + (b[0] - a[0]) * t,
                z = t === 1 ? b[1] : a[1] + (b[1] - a[1]) * t;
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

/** Orient approach samples along the deck without changing traffic direction
 * or losing the original feature object used for ownership.
 * @param {Map<string,Feature>} byId @param {Crossing} crossing
 * @param {(x:number,z:number)=>number} height */
export function crossingProfiles(byId, crossing, height) {
    const [west, deck, east] = crossing
        .slice(0, 3)
        .map((id) => byId.get(String(id)));
    const rise = crossing[3];
    if (
        !west ||
        !deck ||
        !east ||
        new Set([west, deck, east]).size !== 3 ||
        !Number.isFinite(rise) ||
        rise <= 0 ||
        rise > 3.4 ||
        deck.bridge !== 'yes' ||
        [west, east].some((f) => f.bridge && f.bridge !== 'no') ||
        [west, deck, east].some(
            (f) =>
                f.width !== deck.width ||
                f.points.length < 2 ||
                (f.tunnel && f.tunnel !== 'no') ||
                (f.covered && f.covered !== 'no')
        )
    )
        return [];
    const parts = [west, deck, east].map((f, i) => {
        const reverse =
            i === 0
                ? String(f.points.at(-1)) !== String(deck.points[0])
                : i === 2 && String(f.points[0]) !== String(deck.points.at(-1));
        const p = profile(
            reverse ? { ...f, points: [...f.points].reverse() } : f,
            i,
            rise,
            height
        );
        p.feature = f;
        return p;
    });
    if (
        parts[0].length < approach ||
        parts[2].length < approach ||
        parts[1].length < 3 ||
        parts.some(
            (p, i) =>
                i &&
                String(p.samples[0]) !== String(parts[i - 1].samples.at(-1))
        )
    )
        return [];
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
}
