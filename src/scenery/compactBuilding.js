/** Compact only ordinary, closed decimetre rings. Keep the complete source
 * key (including provider and part suffix) and all uncommon metadata.
 * @param {import('./geography.js').GeoFeature} f */
export function packBuilding(f) {
    if (
        f.holes.length ||
        f.points.length < 4 ||
        f.line ||
        f.name ||
        f.palace ||
        f.points.at(-1)?.[0] !== f.points[0][0] ||
        f.points.at(-1)?.[1] !== f.points[0][1] ||
        Object.keys(f).some((k) => !fields.has(k))
    )
        return f;
    const ring = [];
    for (let i = 0; i < f.points.length - 1; i++) {
        for (const v of f.points[i]) {
            const n = Math.round(v * 10);
            if (n / 10 !== v) return f;
            ring.push(n);
        }
    }
    return [
        f.id,
        f.height ?? null,
        f.roofTint ?? null,
        f.buildingType ?? null,
        f.roof ?? null,
        f.palace ?? null,
        ...ring
    ];
}
const fields = new Set([
    'id',
    'kind',
    'name',
    'line',
    'points',
    'holes',
    'height',
    'roofTint',
    'buildingType',
    'roof',
    'palace'
]);
/** @param {ReturnType<typeof packBuilding>} row
 * @returns {import('./geography.js').GeoFeature} */
export function unpackBuilding(row) {
    if (!Array.isArray(row)) return row;
    const points = [];
    for (let i = 6; i < row.length; i += 2)
        points.push([Number(row[i]) / 10, Number(row[i + 1]) / 10]);
    points.push(points[0]);
    return {
        id: String(row[0]),
        kind: 'building',
        name: '',
        line: false,
        points,
        holes: [],
        ...(row[1] != null && { height: Number(row[1]) }),
        ...(row[2] != null && { roofTint: Number(row[2]) }),
        ...(row[3] != null && { buildingType: String(row[3]) }),
        ...(row[4] != null && { roof: String(row[4]) }),
        ...(row[5] != null && { palace: Boolean(row[5]) })
    };
}
