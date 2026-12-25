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
