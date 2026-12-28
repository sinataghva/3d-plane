/** Link a clipped ground-page feature to its verified direction. Each cell's
 * sorted entries pack the local feature offset and two direction bits.
 * Stable, dense indices keep lane IDs independent of page arrival order.
 * @param {Record<string,number[]>} cells */
export function groundLaneIndex(cells) {
    const offsets = new Map();
    let offset = 0;
    for (const cell of Object.keys(cells)) {
        offsets.set(cell, offset);
        offset += cells[cell].length;
    }
    /** @param {string} id */
    return (id) => {
        const separator = id.indexOf('-');
        if (id[0] !== 'g' || separator < 2) return;
        const cell = id.slice(1, separator),
            codes = cells[cell],
            base = offsets.get(cell);
        if (!codes || base === undefined) return;
        const key = Number(id.slice(separator + 1));
        let lo = 0,
            hi = codes.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (codes[mid] >>> 2 < key) lo = mid + 1;
            else hi = mid;
        }
        if (lo === codes.length || codes[lo] >>> 2 !== key) return;
        const direction = codes[lo] & 3;
        return {
            first: 2 * (base + lo),
            oneway: direction === 2 ? 'no' : direction === 3 ? '-1' : 'yes'
        };
    };
}
