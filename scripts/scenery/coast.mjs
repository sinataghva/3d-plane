import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

function inside(ring, x, z) {
    let odd = false;
    for (let i = 1; i < ring.length; i++) {
        const [ax, az] = ring[i - 1],
            [bx, bz] = ring[i];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax)
            odd = !odd;
    }
    return odd;
}

// The reviewed coastline is a build input. No coast directory or mask has
// to be present in the application just to determine contact heights.
export function openCoast(path, expected = {}) {
    const { version, grid, sectors, counts, source } = JSON.parse(
        readFileSync(path, 'utf8')
    );
    if (
        version !== 1 ||
        grid.step !== 64 ||
        !grid.coverage ||
        ['minX', 'minZ', 'step', 'rows', 'columns'].some(
            (k) =>
                !Number.isFinite(grid[k]) ||
                (expected[k] !== undefined && expected[k] !== grid[k])
        ) ||
        (expected.origin &&
            expected.origin.some((v, i) => v !== grid.origin[i]))
    )
        throw Error('Coast grid mismatch');
    const size = grid.step * 64;
    const cache = new Map();
    function read(dir, hash) {
        if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Missing coast ' + dir);
        const bytes = readFileSync(join(dirname(path), dir, hash + '.json'));
        if (createHash('sha256').update(bytes).digest('hex') !== hash)
            throw Error('Corrupt coast ' + dir);
        return JSON.parse(bytes.toString());
    }
    let previous, entries;
    function tile(x, z) {
        if (
            !Number.isInteger(x) ||
            !Number.isInteger(z) ||
            x < 0 ||
            x >= grid.columns ||
            z < 0 ||
            z >= grid.rows
        )
            return { kind: 'unknown' };
        const index = z * grid.columns + x;
        if (cache.has(index)) return cache.get(index);
        const key = sectors[Math.floor(x / 4) + ',' + Math.floor(z / 4)];
        if (!key || key !== previous) {
            entries = read('sectors', key);
            previous = key;
        }
        const state = entries[4 * (z % 4) + (x % 4)];
        let result;
        if (state === 'land' || state === 'sea') result = { kind: state };
        else {
            const land = read('masks', state).map((poly) =>
                poly.map((ring) =>
                    ring.map(([u, v]) => [
                        grid.minX + x * size + u / 10,
                        grid.minZ + z * size + v / 10
                    ])
                )
            );
            if (!land.length) throw Error('Empty coast mask');
            result = { kind: 'coast', land };
        }
        if (cache.size >= 12) cache.delete(cache.keys().next().value);
        cache.set(index, result);
        return result;
    }
    function at(x, z) {
        const u = (x - grid.minX) / size,
            v = (z - grid.minZ) / size;
        if (u > grid.columns || v > grid.rows) return 'unknown';
        const cell = tile(
            Math.min(grid.columns - 1, Math.floor(u)),
            Math.min(grid.rows - 1, Math.floor(v))
        );
        if (cell.kind !== 'coast') return cell.kind;
        return cell.land.some(
            (poly) =>
                inside(poly[0], x, z) &&
                !poly.some((ring, i) => i && inside(ring, x, z))
        )
            ? 'land'
            : 'sea';
    }
    return { grid, counts, source, tile, at };
}
