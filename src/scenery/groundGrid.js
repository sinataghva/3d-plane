// The same metric grid drives the offline departure pack and moving GPU windows.
export const PAGE_PIXELS = 128;
export const PAGE_PADDING = 4;
const levels = [
    { count: 7, scale: 1 },
    { count: 4, scale: 4 }
];
/** @typedef {{minX:number,minZ:number,width:number,depth:number,spawn:{x:number,z:number}}} Bounds */
/** @param {Bounds} bounds @param {number} level */
export function groundGrid(bounds, level) {
    const { count, scale } = levels[level];
    const width = Math.max(1, Math.round(bounds.width / 32)),
        height = Math.max(1, Math.round(bounds.depth / 32));
    const cols = Math.ceil(width / (PAGE_PIXELS * scale)),
        rows = Math.ceil(height / (PAGE_PIXELS * scale));
    const dx = (bounds.width / width) * scale,
        dz = (bounds.depth / height) * scale;
    const whole =
        cols <= levels[0].count && rows <= levels[0].count && level === 0;
    /** @param {number} n @param {number} max */
    const origin = (n, max) =>
        Math.max(
            0,
            Math.min(max - count, Math.round(n / PAGE_PIXELS - count / 2))
        );
    return {
        whole,
        cols,
        rows,
        dx,
        dz,
        count,
        width: Math.ceil(width / scale),
        height: Math.ceil(height / scale),
        /** @param {{x:number,z:number}} p */
        target(p) {
            return {
                x: origin((p.x - bounds.minX) / dx, cols),
                z: origin((p.z - bounds.minZ) / dz, rows)
            };
        }
    };
}
/** @param {number} level @param {number} x @param {number} z */
export const pageKey = (level, x, z) => 'surface-' + level + '-' + x + '-' + z;

// Same pigment as the geographic painter's LAND_COLORS.water. The compiler
// loads this file directly in Node, outside Vite's map asset pipeline.
export const OCEAN_COLOR = '#4b8d9b';

/** @param {{rows:number,cols:number}} grid */
export function seaBytes(grid) {
    const count = grid.rows * grid.cols;
    if (!Number.isSafeInteger(count) || count <= 0 || count > 65536)
        throw Error('Invalid sea coverage dimensions');
    return Math.ceil(count / 8);
}

/** Only an explicit positive for every constituent cell permits omitting
 * the WebP. This also handles edge parents with fewer than 16 children.
 * @param {Uint8Array|undefined} sea @param {{rows:number,cols:number}} grid
 * @param {number} level @param {number} x @param {number} z */
export function seaPage(sea, grid, level, x, z) {
    if (!sea) return false;
    const span = level ? 4 : 1;
    const left = x * span,
        top = z * span;
    if (left < 0 || top < 0 || left >= grid.cols || top >= grid.rows)
        return false;
    for (let j = top; j < Math.min(top + span, grid.rows); j++)
        for (let i = left; i < Math.min(left + span, grid.cols); i++) {
            const id = j * grid.cols + i;
            if (!(sea[id >> 3] & (1 << (id & 7)))) return false;
        }
    return true;
}
