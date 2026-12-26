/** @param {{airfield?:string}} data */
export function pavedAirfieldDefault(data) {
    return /\b(LFSX|OIII|LFPB)\b/.test(data.airfield || '');
}

// Never let an overview's minimum pixel width turn into a broad band on
// distant ground. At subpixel width the 3D paint takes over on approach.
/** @param {import('./geography.js').GeoFeature} f
 * @param {number} scale @param {boolean} map @param {boolean} defaultPaved */
export const runwayStripe = (f, scale, map, defaultPaved) =>
    f.kind === 'runway' &&
    f.aeroway !== 'helipad' &&
    (map || (scale * 1.5 >= 0.5 && pavedAirfieldSurface(f, defaultPaved)));

/** Match whole OSM values, including composite and qualified surfaces such as
 * asfalt;beton and concrete:plates. "unpaved" must never match "paved".
 * @param {string|undefined} surface */
export function surfaceTag(surface) {
    if (!surface) return;
    for (const value of surface.toLowerCase().split(';')) {
        const tag = value.trim().split(':')[0];
        if (
            /^(asphalt|asfalt|beton|concrete|paved|paving_stones|sett|cobblestone)$/.test(
                tag
            )
        )
            return 'asphalt';
        if (/^(grass|turf|grass_paver|artificial_turf)$/.test(tag))
            return 'grass';
        if (
            /^(unpaved|compacted|fine_gravel|gravel|sand|dirt|earth|ground|mud|rock|clay)$/.test(
                tag
            )
        )
            return 'soil';
    }
}

/** A mapped apron defaults to pavement. An unknown strip inherits local
 * cover, then the landscape. The airfield boundary alone implies no paving.
 * @param {import('./geography.js').GeoFeature} f
 * @param {boolean} defaultPaved @param {boolean} dry */
export function airfieldMaterial(f, defaultPaved, dry) {
    const tag = surfaceTag(f.surface);
    if (tag) return tag;
    if (f.landUse === 'grass' || f.landUse === 'meadow') return 'grass';
    if (f.landUse === 'bare_rock' || f.landUse === 'sand') return 'soil';
    if (f.aeroway === 'apron' || (f.kind !== 'airfield' && defaultPaved))
        return 'asphalt';
    return dry ? 'soil' : 'grass';
}

/** @param {import('./geography.js').GeoFeature} f @param {boolean} defaultPaved */
export function pavedAirfieldSurface(f, defaultPaved) {
    return airfieldMaterial(f, defaultPaved, false) === 'asphalt';
}

/** @param {import('./geography.js').GeoFeature} feature */
export function isSurfaceFeature(feature) {
    return !(
        (feature.tunnel && feature.tunnel !== 'no') ||
        (feature.covered && feature.covered !== 'no') ||
        (feature.kind === 'rail' &&
            feature.railwayType &&
            feature.railwayType !== 'rail') ||
        (feature.kind === 'waterway' && feature.waterwayType === 'weir')
    );
}
/** @param {import('./geography.js').GeoFeature} f */
export function isFlowingWater(f) {
    return (
        f.kind === 'waterway' ||
        f.waterType === 'river' ||
        f.waterType === 'stream'
    );
}
/** @param {number} x @param {number} z @param {number[][]} points */
export function distanceToLine(x, z, points) {
    let distance = Infinity;
    for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1],
            [bx, bz] = points[i];
        const dx = bx - ax,
            dz = bz - az;
        const t = Math.max(
            0,
            Math.min(
                1,
                ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)
            )
        );
        distance = Math.min(
            distance,
            Math.hypot(x - ax - t * dx, z - az - t * dz)
        );
    }
    return distance;
}

/** Approximate a mapped bridge deck from its terrain endpoints, not OSM layer numbers.
 * @param {import('./geography.js').GeoFeature} f @param {(x:number,z:number)=>number} height
 * @returns {number[] | undefined} */
export function bridgeProfile(f, height) {
    if (!f.bridge || f.bridge === 'no' || f.points.length < 2) return undefined;
    const a = f.points[0],
        b = f.points[f.points.length - 1];
    const profile = [
        a[0],
        a[1],
        b[0],
        b[1],
        height(a[0], a[1]),
        height(b[0], b[1])
    ];
    if (f.deckRise) profile.push(f.deckRise);
    return profile;
}
/** @param {number[] | undefined} profile @param {number} x @param {number} z @param {number} terrain */
export function surfaceElevation(profile, x, z, terrain) {
    if (!profile) return terrain;
    const [ax, az, bx, bz, ay, by] = profile;
    const t = Math.max(
        0,
        Math.min(
            1,
            ((x - ax) * (bx - ax) + (z - az) * (bz - az)) /
                ((bx - ax) ** 2 + (bz - az) ** 2 || 1)
        )
    );
    return (
        Math.max(terrain, ay + (by - ay) * t) +
        (profile[6] || 0) * Math.sin(Math.PI * t)
    );
}
