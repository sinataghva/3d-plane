/** Numeric rows keep streamed geometry compact until a batch is built.
 * The first four fields are a stable numeric key, height, tint and use.
 * The rest is a single open ring of x,z decimeter pairs. Complex footprints
 * keep their full object representation.
 * @param {import('./geography.js').GeoFeature} f
 */
export function packBuilding(f) {
    if (!f.id.startsWith('o') || f.holes.length || !/^o\d+-0$/.test(f.id))
        return f;
    const row = [
        Number(f.id.slice(1, -2)),
        f.height || 8,
        f.roofTint || 0,
        f.buildingType || ''
    ];
    for (let i = 0; i < f.points.length - 1; i++) {
        row.push(
            Math.round(f.points[i][0] * 10),
            Math.round(f.points[i][1] * 10)
        );
    }
    return row;
}
/** @param {ReturnType<typeof packBuilding>} row
 * @returns {import('./geography.js').GeoFeature} */
export function unpackBuilding(row) {
    if (!Array.isArray(row)) return row;
    const points = [];
    for (let i = 4; i < row.length; i += 2)
        points.push([Number(row[i]) / 10, Number(row[i + 1]) / 10]);
    points.push(points[0]);
    return {
        id: 'o' + row[0] + '-0',
        kind: 'building',
        name: '',
        line: false,
        points,
        holes: [],
        height: Number(row[1]),
        roofTint: Number(row[2]),
        buildingType: String(row[3])
    };
}
