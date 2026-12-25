// The importer uses a local equirectangular projection. Longitude metres vary
// with latitude. Cross charts through geographic coordinates, never by adding
// a pair of launch-site offsets. Keep doubles until the render transform.
const northScale = 111320;
export const FRAME_VERSION = 1;
/** @param {number[]} origin @param {number} [elevation] */
export function referenceFrame(origin, elevation = 0) {
    const [lat, lon] = origin;
    const eastScale = northScale * Math.cos((lat * Math.PI) / 180);
    if (
        ![lat, lon, elevation].every(Number.isFinite) ||
        Math.abs(lat) >= 90 ||
        Math.abs(lon) > 180
    )
        throw RangeError('Invalid scenery reference frame');
    return {
        version: FRAME_VERSION,
        /** @param {number} latitude @param {number} longitude @param {number} [altitude] */
        local(latitude, longitude, altitude = elevation) {
            return {
                x: (longitude - lon) * eastScale,
                z: (lat - latitude) * northScale,
                y: altitude - elevation
            };
        },
        /** @param {{x:number,z:number,y?:number}} point */
        geographic({ x, z, y = 0 }) {
            return {
                latitude: lat - z / northScale,
                longitude: lon + x / eastScale,
                altitude: y + elevation
            };
        }
    };
}

/** Choose one complete source for a nested journey. Both directions use
 * the containing area's slope, datum, water, structures and contact grid.
 * Independently flattened maps cannot be joined at a runtime threshold.
 * @param {import('../regions.js').Region} departure
 * @param {import('../regions.js').Region[]} regions */
export function sharedCoverage(departure, regions) {
    const [s, w, n, e] = departure.grid.bounds;
    const area = (/** @type {import('../regions.js').Region} */ spec) => {
        const [a, b, c, d] = spec.grid.bounds;
        return (c - a) * (d - b);
    };
    return (
        regions
            .filter((r) => {
                const [a, b, c, d] = r.grid.bounds;
                return (
                    a <= s &&
                    b <= w &&
                    c >= n &&
                    d >= e &&
                    area(r) > area(departure)
                );
            })
            .sort((a, b) => area(a) - area(b) || a.id.localeCompare(b.id))[0] ??
        departure
    );
}
