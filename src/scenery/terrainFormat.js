// Fixed metric cells address both elevations and the 32 m ground atlas.
// Posts -1 and 65 supply the slope on an edge, including across sectors.
export const CELLS = 64,
    STRIDE = CELLS + 3,
    PARENT = 8;
export const POST_BYTES = STRIDE * STRIDE * 4;
const header = 20;
export const TERRAIN_BYTES = POST_BYTES + header + 4;
/** @typedef {{version:1,shore?:boolean,origin:number[],minX:number,minZ:number,columns:number,rows:number,step:number,datum:number,revision:number}} TerrainGrid */
/** @param {TerrainGrid} g */
export function terrainBounds(g) {
    if (
        g?.version !== 1 ||
        g.step !== 64 ||
        !Array.isArray(g.origin) ||
        g.origin.length !== 2 ||
        ![...g.origin, g.minX, g.minZ, g.datum].every(Number.isFinite) ||
        !(Math.abs(g.origin[0]) < 90 && Math.abs(g.origin[1]) <= 180) ||
        ![g.columns, g.rows].every(
            (n) => Number.isSafeInteger(n) && n > 0 && n <= 8192
        ) ||
        !Number.isSafeInteger(g.revision) ||
        g.revision < 1 ||
        g.revision > 0xffffffff
    )
        throw Error('Invalid terrain grid');
    const { minX, minZ } = g,
        width = g.columns * CELLS * g.step,
        depth = g.rows * CELLS * g.step;
    return {
        minX,
        minZ,
        width,
        depth,
        maxX: minX + width,
        maxZ: minZ + depth,
        terrainSegments: g.columns * CELLS,
        terrainRows: g.rows * CELLS
    };
}
/** @param {number} level @param {number} x @param {number} z */
export const terrainKey = (level, x, z) => level + '-' + x + '-' + z;
const crcTable = Uint32Array.from({ length: 256 }, (_, c) => {
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    return c;
});
/** @param {Uint8Array} data */
function checksum(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length - 4; i++)
        c = crcTable[(c ^ data[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
}
/** @param {number} revision @param {number} level @param {number} x @param {number} z @param {Float32Array} values */
export function encodeTerrain(revision, level, x, z, values) {
    if (values.length !== STRIDE * STRIDE)
        throw Error('Incomplete terrain page');
    const flat = values.every((h) => h === values[0]);
    const data = new Uint8Array(header + (flat ? 4 : POST_BYTES) + 4),
        view = new DataView(data.buffer);
    for (const [i, n] of [0x31534b59, revision, level, x, z].entries())
        view.setUint32(i * 4, n, true);
    for (let i = 0; i < (flat ? 1 : values.length); i++)
        view.setFloat32(header + i * 4, values[i], true);
    view.setUint32(data.length - 4, checksum(data), true);
    return data;
}
/** @param {Uint8Array} data @param {number} revision @param {number} level @param {number} x @param {number} z */
export function decodeTerrain(data, revision, level, x, z) {
    const view = new DataView(data.buffer, data.byteOffset, data.length);
    if (
        (data.length !== TERRAIN_BYTES && data.length !== header + 8) ||
        [0x31534b59, revision, level, x, z].some(
            (n, i) => view.getUint32(i * 4, true) !== n
        ) ||
        view.getUint32(data.length - 4, true) !== checksum(data)
    )
        throw Error('Invalid terrain page');
    const values = new Float32Array(STRIDE * STRIDE);
    if (data.length === header + 8) values.fill(view.getFloat32(header, true));
    else
        for (let i = 0; i < values.length; i++)
            values[i] = view.getFloat32(header + 4 * i, true);
    if (!values.every(Number.isFinite)) throw Error('Missing elevation sample');
    return values;
}
/** @param {Float32Array} values @param {number} u @param {number} v */
export function triangleHeight(values, u, v) {
    const x = Math.min(CELLS - 1, Math.floor(u)),
        z = Math.min(CELLS - 1, Math.floor(v));
    const i = (z + 1) * STRIDE + x + 1,
        a = u - x,
        b = v - z;
    return a + b <= 1
        ? values[i] * (1 - a - b) + values[i + 1] * a + values[i + STRIDE] * b
        : values[i + 1 + STRIDE] * (a + b - 1) +
              values[i + STRIDE] * (1 - a) +
              values[i + 1] * (1 - b);
}
