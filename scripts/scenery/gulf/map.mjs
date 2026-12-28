import { mapColumns } from '../../../src/scenery/featureDirectory.js';
import { MEMBER_BYTES } from '../../../src/scenery/bundleFormat.js';
import { log } from 'node:console';

// Index one stripe at a time. Never allocate a full regional array of features.
// Include the same 30 m gutter as createDetailIndex, including neighbouring
// water and road strokes across signed cell boundaries.
export function mapLayers(world, source, write) {
    const n = mapColumns(world.width),
        largest = {};
    // Fill the gap between the full-chart image and the existing street
    // pyramid. Keep 512 px columns and the same projection at every level.
    const extra = [];
    for (let cols = 8; cols * 1.5 <= n / 4; cols *= 2) extra.push(cols);
    const levels = [n, n / 2, n / 4, ...extra].map((cols) => ({
        cols,
        span: world.width / cols,
        rows: new Map()
    }));
    const flush = (limit) => {
        for (const { cols, span, rows } of levels) {
            for (const [j, row] of rows) {
                if ((j + 1) * span > limit) continue;
                for (const [i, { ground, buildings }] of row) {
                    const key = cols + '-' + (i + j * cols);
                    if (ground.length && cols === n) {
                        const bytes = write('r' + key, JSON.stringify(ground));
                        if (bytes > (largest.bytes ?? 0))
                            Object.assign(largest, { bytes, key });
                        if (bytes > MEMBER_BYTES)
                            throw Error(
                                'Oversized ground page ' + key + ' ' + bytes
                            );
                    }
                    if (ground.length || buildings.length)
                        write(
                            'm' + key,
                            JSON.stringify([...ground, ...buildings])
                        );
                }
                rows.delete(j);
            }
        }
    };
    for (let j = 0; j < source.rows; j++) {
        for (let i = 0; i < source.columns; i++) {
            for (const f of source.readCell(i, j, true)) {
                const building = f.kind === 'building';
                let x0 = Infinity,
                    z0 = Infinity,
                    x1 = -Infinity,
                    z1 = -Infinity;
                for (const [x, z] of f.points) {
                    x0 = Math.min(x, x0);
                    x1 = Math.max(x, x1);
                    z0 = Math.min(z, z0);
                    z1 = Math.max(z, z1);
                }
                const value = building
                    ? {
                          kind: f.kind,
                          points: f.points,
                          holes: f.holes,
                          line: false
                      }
                    : f;
                for (const { cols, span, rows } of levels) {
                    if (
                        cols !== n &&
                        (building || (f.kind === 'road' && f.width < 7))
                    )
                        continue;
                    if (cols < n / 4) {
                        // Thin minor roads and subpixel land cover at regional
                        // scale. Keep both sides of every clipped sea edge.
                        if (f.kind === 'road') {
                            const minimum =
                                cols === 8 ? 11 : cols === 16 ? 10 : 8;
                            if (f.width < minimum) continue;
                        } else if (
                            f.kind !== 'water' &&
                            Math.max(x1 - x0, z1 - z0) < span / 256
                        )
                            continue;
                    }
                    const left = Math.max(
                        0,
                        Math.floor((x0 - world.minX - 30) / span)
                    );
                    const right = Math.min(
                        cols - 1,
                        Math.floor((x1 - world.minX + 30) / span)
                    );
                    const bottom = Math.min(
                        Math.ceil(world.depth / span) - 1,
                        Math.floor((z1 - world.minZ + 30) / span)
                    );
                    for (
                        let b = Math.max(
                            0,
                            Math.floor((z0 - world.minZ - 30) / span)
                        );
                        b <= bottom;
                        b++
                    ) {
                        if (!rows.has(b)) rows.set(b, new Map());
                        const row = rows.get(b);
                        for (let a = left; a <= right; a++) {
                            if (!row.has(a))
                                row.set(a, { ground: [], buildings: [] });
                            const tile = row.get(a);
                            (building ? tile.buildings : tile.ground).push(
                                value
                            );
                        }
                    }
                }
            }
        }
        flush(j * 4096 - 30);
        if (j % 10 === 0) log('surface vector row', j, largest);
    }
    flush(Infinity);
    return { ...largest, extra };
}
