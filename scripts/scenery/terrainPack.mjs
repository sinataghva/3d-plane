import { splitShore, withShore } from '../../src/scenery/shoreMask.js';
import {
    closeSync,
    existsSync,
    fstatSync,
    mkdirSync,
    openSync,
    readFileSync,
    readSync,
    renameSync,
    writeFileSync
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import {
    CELLS,
    STRIDE,
    PARENT,
    encodeTerrain,
    decodeTerrain,
    triangleHeight,
    terrainBounds,
    terrainKey
} from '../../src/scenery/terrainFormat.js';

// A georeferenced, little-endian Float32 source includes one shared east and
// south post. Read only the nearest rows and columns, even for long corridors.
export function openRaster(file, grid) {
    const { terrainSegments: w, terrainRows: h } = terrainBounds(grid);
    const fd = openSync(file, 'r');
    if (fstatSync(fd).size !== (w + 1) * (h + 1) * 4) {
        closeSync(fd);
        throw Error('Wrong terrain raster length');
    }
    const blocks = new Map();
    function sample(x, z) {
        const i = Math.round((x - grid.minX) / grid.step),
            j = Math.round((z - grid.minZ) / grid.step);
        const first = Math.floor(i / 1024) * 1024,
            key = j * (w + 1) + first;
        let buf = blocks.get(key);
        if (!buf) {
            if (blocks.size >= 256) blocks.delete(blocks.keys().next().value);
            buf = Buffer.alloc(4 * Math.min(1024, w + 1 - first));
            if (readSync(fd, buf, 0, buf.length, key * 4) !== buf.length)
                throw Error('Incomplete terrain row');
            blocks.set(key, buf);
        }
        return buf.readFloatLE((i - first) * 4);
    }
    return {
        sample,
        close() {
            blocks.clear();
            closeSync(fd);
        }
    };
}

// Resolve each runway grade from its complete axis once. The same predicate
// applies to halo posts and to all levels. No airport is required in a cell.
function grades(runways, source, step) {
    return runways.map(({ points, width = 50, elevation }) => {
        const [x, z] = points[0],
            [u, v] = points.at(-1),
            dx = u - x,
            dz = v - z,
            d2 = dx * dx + dz * dz;
        const height = elevation ?? source((x + u) / 2, (z + v) / 2);
        if (!Number.isFinite(height) || !(d2 > 0) || !(width > 0))
            throw Error('Invalid terrain runway');
        return { x, z, dx, dz, d2, height, r: width / 2 + step * Math.SQRT2 };
    });
}

export function bakeTerrain(
    root,
    grid,
    source,
    { runways = [], coast, dirty, shoreline } = {}
) {
    const bounds = terrainBounds(grid);
    const span = grid.step * CELLS;
    const strips = grades(runways, source, grid.step);
    const file = join(root, 'terrain.json');
    if (
        dirty &&
        (!existsSync(file) ||
            JSON.stringify(JSON.parse(readFileSync(file, 'utf8'))) !==
                JSON.stringify(grid))
    )
        throw Error('Incremental terrain requires the original grid');
    const changed = new Set();
    if (dirty)
        for (const [x, z] of dirty) {
            if (
                !Number.isInteger(x) ||
                !Number.isInteger(z) ||
                x < 0 ||
                x >= grid.columns ||
                z < 0 ||
                z >= grid.rows
            )
                throw Error('Unknown terrain edit');
            for (const level of [1, PARENT])
                for (let a = -1; a <= 1; a++)
                    for (let b = -1; b <= 1; b++)
                        changed.add(
                            terrainKey(
                                level,
                                Math.floor((x + a) / level),
                                Math.floor((z + b) / level)
                            )
                        );
        }
    const folder = join(root, 'elevation');
    mkdirSync(folder, { recursive: true });
    let pages = 0,
        bytes = 0;
    for (const level of [1, PARENT])
        for (let j = 0; j * level < grid.rows; j++)
            for (let i = 0; i * level < grid.columns; i++) {
                const key = terrainKey(level, i, j);
                if (dirty && !changed.has(key)) continue;
                const values = new Float32Array(STRIDE * STRIDE);
                const startX = grid.minX + i * span * level,
                    startZ = grid.minZ + j * span * level;
                const step = grid.step * level;
                const nearby = strips.filter(
                    ({ x, z, dx, dz, r }) =>
                        x + Math.max(0, dx) + r + 200 >= startX - step &&
                        x + Math.min(0, dx) - r - 200 <=
                            startX + step * (CELLS + 1) &&
                        z + Math.max(0, dz) + r + 200 >= startZ - step &&
                        z + Math.min(0, dz) - r - 200 <=
                            startZ + step * (CELLS + 1)
                );
                for (let b = 0; b < STRIDE; b++)
                    for (let a = 0; a < STRIDE; a++) {
                        const x = Math.min(
                            bounds.maxX,
                            Math.max(grid.minX, startX + (a - 1) * step)
                        );
                        const z = Math.min(
                            bounds.maxZ,
                            Math.max(grid.minZ, startZ + (b - 1) * step)
                        );
                        const mask = coast
                            ? coast.at(
                                  Math.min(x, bounds.maxX - 1e-5),
                                  Math.min(z, bounds.maxZ - 1e-5)
                              )
                            : 'land';
                        if (mask !== 'sea' && mask !== 'land')
                            throw Error(
                                'No verified coast coverage for ' + key
                            );
                        let h = mask === 'sea' ? 0 : source(x, z);
                        if (!Number.isFinite(h))
                            throw Error('Missing elevation at ' + x + ',' + z);
                        let distance = 200,
                            target = h;
                        for (const s of nearby) {
                            const px = x - s.x,
                                pz = z - s.z;
                            const f = Math.min(
                                1,
                                Math.max(0, (px * s.dx + pz * s.dz) / s.d2)
                            );
                            const d =
                                Math.hypot(px - f * s.dx, pz - f * s.dz) - s.r;
                            if (d < distance) {
                                distance = d;
                                target = s.height;
                            }
                        }
                        const t = Math.max(0, distance / 200);
                        values[b * STRIDE + a] =
                            target +
                            (h - target) * t * t * (3 - 2 * t) -
                            grid.datum;
                    }
                const packet = encodeTerrain(
                    grid.revision,
                    level,
                    i,
                    j,
                    values
                );
                const data =
                    grid.shore && level === 1
                        ? withShore(packet, shoreline(i, j))
                        : packet;
                const name = join(folder, key + '.bin');
                writeFileSync(name + '.tmp', data);
                renameSync(name + '.tmp', name);
                pages++;
                bytes += data.length;
            }
    writeFileSync(file, JSON.stringify(grid));
    return { pages, bytes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [, , recipe, root] = process.argv;
    if (!root) throw Error('Expected a terrain recipe and staging directory');
    const { grid, raster, runways, coast, dirty } = JSON.parse(
        readFileSync(recipe, 'utf8')
    );
    const path = (name) => resolve(dirname(recipe), name);
    const mask = coast
        ? (await import('./coast.mjs')).openCoast(path(coast), grid)
        : undefined;
    const source = openRaster(path(raster), grid);
    try {
        process.stdout.write(
            JSON.stringify(
                bakeTerrain(root, grid, source.sample, {
                    runways,
                    coast: mask,
                    dirty
                })
            ) + '\n'
        );
    } finally {
        source.close();
    }
}

// Offline geometry, foundations and contact cells must read the identical
// graded triangles that the browser will receive. Limit source residency
// independently of the size of the normalized chart.
export function terrainReader(root, grid) {
    const bounds = terrainBounds(grid),
        cache = new Map();
    function height(x, z) {
        const u = Math.max(
            0,
            Math.min(bounds.terrainSegments, (x - grid.minX) / grid.step)
        );
        const v = Math.max(
            0,
            Math.min(bounds.terrainRows, (z - grid.minZ) / grid.step)
        );
        const i = Math.min(grid.columns - 1, Math.floor(u / CELLS)),
            j = Math.min(grid.rows - 1, Math.floor(v / CELLS));
        const k = terrainKey(1, i, j);
        let values = cache.get(k);
        if (!values) {
            const packet = readFileSync(join(root, 'elevation', k + '.bin'));
            values = decodeTerrain(
                grid.shore ? splitShore(packet).heights : packet,
                grid.revision,
                1,
                i,
                j
            );
            if (cache.size >= 64) cache.delete(cache.keys().next().value);
            cache.set(k, values);
        }
        return triangleHeight(values, u - i * CELLS, v - j * CELLS);
    }
    return { grid, bounds, height };
}
