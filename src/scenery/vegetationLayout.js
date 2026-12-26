import { inFeature, segmentDistance } from './geography.js';
import { distanceToLine, isSurfaceFeature } from './surfaceFeatures.js';

/** Interleave bounded woodland sampling across spatial cells instead of letting
 * the first source polygons consume the complete tree budget.
 * @param {{minX:number,maxX:number,minZ:number,maxZ:number,data:{features:import('./geography.js').GeoFeature[]}}} world */
export function woodlandSchedule(world) {
    /** @type {Map<string, {f:import('./geography.js').GeoFeature,minX:number,maxX:number,minZ:number,maxZ:number,count:number,phase:number}[]>} */
    const cells = new Map();
    for (const f of world.data.features) {
        if (f.kind !== 'forest' || !f.points.length) continue;
        const xs = f.points.map((p) => p[0]),
            zs = f.points.map((p) => p[1]);
        const minX = Math.max(world.minX, Math.min(...xs)),
            maxX = Math.min(world.maxX, Math.max(...xs)),
            minZ = Math.max(world.minZ, Math.min(...zs)),
            maxZ = Math.min(world.maxZ, Math.max(...zs));
        if (maxX <= minX || maxZ <= minZ) continue;
        const count = Math.min(
            900,
            Math.floor(((maxX - minX) * (maxZ - minZ)) / 1400)
        );
        const key = `${Math.floor((minX + maxX) / 1500)},${Math.floor((minZ + maxZ) / 1500)}`;
        if (!cells.has(key)) cells.set(key, []);
        let phase = 0;
        for (const c of f.id) phase = (phase * 31 + c.charCodeAt(0)) % 900;
        cells.get(key)?.push({ f, minX, maxX, minZ, maxZ, count, phase });
    }
    const ordered = [...cells.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [, features] of ordered)
        features.sort((a, b) => a.f.id.localeCompare(b.f.id));
    return ordered.map(([, features]) => features);
}

/** Indexed clearance includes canopy radius. Luxeuil also protects shorelines,
 * building outlines and paved areas, including the edges of courtyard holes.
 * @param {import('./geography.js').GeoFeature[]} features
 * @param {boolean} [protectFootprints] */
export function vegetationClearance(features, protectFootprints = false) {
    /** @type {Map<string, {a:number[],b:number[],radius:number}[]>} */
    const cells = new Map();
    /** @type {Map<string, import('./geography.js').GeoFeature[]>} */
    const areas = new Map();
    const canopy = 9;
    for (const f of features) {
        const protect =
            protectFootprints &&
            [
                'building',
                'taxiway',
                'runway',
                'road',
                'airfield',
                'water',
                'waterway'
            ].includes(f.kind) &&
            isSurfaceFeature(f);
        if (protect && !f.line) {
            const xs = f.points.map((p) => p[0]),
                zs = f.points.map((p) => p[1]);
            const x0 = Math.floor((Math.min(...xs) - canopy) / 250),
                x1 = Math.floor((Math.max(...xs) + canopy) / 250),
                z0 = Math.floor((Math.min(...zs) - canopy) / 250),
                z1 = Math.floor((Math.max(...zs) + canopy) / 250);
            for (let x = x0; x <= x1; x++)
                for (let z = z0; z <= z1; z++) {
                    const key = `${x},${z}`;
                    if (!areas.has(key)) areas.set(key, []);
                    areas.get(key)?.push(f);
                }
        }
        if (
            !f.line ||
            (!protect &&
                !['road', 'rail', 'taxiway', 'runway'].includes(f.kind))
        )
            continue;
        if (!isSurfaceFeature(f)) continue;
        const radius = (f.width || 6) / 2 + canopy;
        for (let i = 1; i < f.points.length; i++) {
            const a = f.points[i - 1],
                b = f.points[i];
            for (
                let x = Math.floor((Math.min(a[0], b[0]) - radius) / 250);
                x <= Math.floor((Math.max(a[0], b[0]) + radius) / 250);
                x++
            )
                for (
                    let z = Math.floor((Math.min(a[1], b[1]) - radius) / 250);
                    z <= Math.floor((Math.max(a[1], b[1]) + radius) / 250);
                    z++
                ) {
                    const key = `${x},${z}`;
                    if (!cells.has(key)) cells.set(key, []);
                    cells.get(key)?.push({ a, b, radius });
                }
        }
    }
    return (/** @type {number} */ x, /** @type {number} */ z) => {
        const key = `${Math.floor(x / 250)},${Math.floor(z / 250)}`;
        return (
            !cells
                .get(key)
                ?.some((s) => segmentDistance(x, z, s.a, s.b) < s.radius) &&
            !areas
                .get(key)
                ?.some(
                    (f) =>
                        inFeature(x, z, f) ||
                        distanceToLine(x, z, f.points) < canopy ||
                        f.holes.some((h) => distanceToLine(x, z, h) < canopy)
                )
        );
    };
}
