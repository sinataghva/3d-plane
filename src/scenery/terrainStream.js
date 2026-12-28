import { SHORE_BYTES, SHORE_LIMIT, seaAt, splitShore } from './shoreMask.js';
import { schedulePage } from './pageScheduler.js';
import { contactDemand } from './collisionPages.js';
import { PACK } from './spatial.js';
import {
    CELLS,
    PARENT,
    POST_BYTES,
    TERRAIN_BYTES,
    decodeTerrain,
    terrainBounds,
    terrainKey,
    triangleHeight
} from './terrainFormat.js';

/** @typedef {import('./terrainFormat.js').TerrainGrid} Grid */
/** @typedef {import('./collisionPages.js').Actor} Actor */
/** @typedef {import('./pageScheduler.js').Priority} Priority */
/** @typedef {{level:number,x:number,z:number,priority:Priority}} Request */
/** @typedef {import('./sceneryBudget.js').Lease} Lease */
/** @typedef {{lease:NonNullable<Lease>,shoreLease:Lease}} Reservations */
/** @typedef {Reservations & {values:Float32Array,mask?:Uint8Array,revision:number}} Page */
/** @typedef {ReturnType<typeof createTerrainStream>} TerrainStream */
/** @param {Reservations} page */
function release(page) {
    page.lease.release();
    page.shoreLease?.release();
}

/** @param {string} url @param {AbortSignal} signal @param {number} limit */
async function read(url, signal, limit) {
    const res = await fetch(url, { signal });
    if (
        !res.ok ||
        !res.body ||
        Number(res.headers.get('content-length')) > limit
    ) {
        await res.body?.cancel();
        throw Error('Invalid terrain response');
    }
    const bytes = await readBounded(res.body, limit);
    // Small flat packets stay raw. The terrain header always starts with
    // YKS1, so a gzip signature unambiguously identifies a packed page.
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
    signal.throwIfAborted();
    const stream = new ReadableStream({
        start(controller) {
            controller.enqueue(bytes);
            controller.close();
        }
    });
    return readBounded(
        stream.pipeThrough(new DecompressionStream('gzip'), { signal }),
        limit
    );
}

/** @param {ReadableStream<Uint8Array>} stream @param {number} limit */
async function readBounded(stream, limit) {
    const reader = stream.getReader(),
        data = new Uint8Array(limit);
    let offset = 0;
    for (;;) {
        const { value, done } = await reader.read();
        if (done) return data.subarray(0, offset);
        if (offset + value.length > limit) {
            await reader.cancel();
            throw Error('Excess terrain bytes');
        }
        data.set(value, offset);
        offset += value.length;
    }
}
/** @param {string} url @param {import('./sceneryBudget.js').Budget} budget */
export async function openTerrainStream(url, budget) {
    const root = await read(
        url + 'terrain.json',
        AbortSignal.timeout(15000),
        4096
    );
    return createTerrainStream(
        url,
        JSON.parse(new TextDecoder().decode(root)),
        budget
    );
}

/** @param {string} url @param {Grid} grid @param {import('./sceneryBudget.js').Budget} budget */
export function createTerrainStream(url, grid, budget) {
    const bounds = terrainBounds(grid),
        span = grid.step * CELLS;
    /** @type {Map<string,Page>} */ const pages = new Map();
    /** @type {Map<string,AbortController>} */ const loading = new Map();
    /** @type {Map<string,number>} */ const retry = new Map();
    /** @type {Map<string,Request>} */ let wanted = new Map();
    /** @type {Map<string|number,import('./collisionPages.js').History>} */ const history =
        new Map();
    let closed = false,
        evictions = 0,
        loads = 0,
        failures = 0,
        latency = 100,
        peak = 0,
        viewX = -1,
        viewZ = -1,
        pilotX = -1,
        pilotZ = -1;
    let signature = '';
    /** @type {Set<string>} */ let required = new Set();
    /** @type {Set<string>} */ let startup = new Set();
    /** @param {number} x */
    const column = (x) =>
        Math.max(
            0,
            Math.min(grid.columns - 1, Math.floor((x - grid.minX) / span))
        );
    /** @param {number} z */
    const row = (z) =>
        Math.max(
            0,
            Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / span))
        );

    /** @param {number} x @param {number} z @param {{x:number,z:number}} [pilot] */
    function view(x, z, pilot) {
        viewX = column(x);
        viewZ = row(z);
        pilotX = pilot ? column(pilot.x) : -1;
        pilotZ = pilot ? row(pilot.z) : -1;
    }
    /** @param {number} x @param {number} z */
    function page(x, z) {
        return pages.get(terrainKey(1, x, z));
    }
    /** @param {number} x @param {number} z */
    function parent(x, z) {
        return pages.get(
            terrainKey(PARENT, Math.floor(x / PARENT), Math.floor(z / PARENT))
        );
    }
    /** @param {number} x @param {number} z */
    function covered(x, z) {
        return !!parent(x, z);
    }
    /** @param {number} x @param {number} z @param {number} level */
    function sample(x, z, level) {
        const u = Math.max(0, Math.min(grid.columns, (x - grid.minX) / span)),
            v = Math.max(0, Math.min(grid.rows, (z - grid.minZ) / span));
        const i = Math.floor(Math.min(grid.columns - 1e-7, u) / level),
            j = Math.floor(Math.min(grid.rows - 1e-7, v) / level);
        const tile = pages.get(terrainKey(level, i, j));
        if (!tile) return undefined;
        return triangleHeight(
            tile.values,
            (u / level - i) * CELLS,
            (v / level - j) * CELLS
        );
    }
    // Only distant visual queries may fall back. The simulation tests every
    // actor's contact envelope before integrating a step.
    /** @param {number} x @param {number} z */
    function coarseTerrainHeight(x, z) {
        return sample(x, z, PARENT) ?? 0;
    }
    /** @param {number} x @param {number} z */
    function height(x, z) {
        return sample(x, z, 1) ?? coarseTerrainHeight(x, z);
    }
    function pump() {
        if (closed) return;
        for (const [key, r] of wanted) {
            // Allow urgent contact reads to reach the scheduler’s two reserved slots.
            if (loading.size >= (r.priority === 'safety' ? 10 : 8)) break;
            if (
                pages.has(key) ||
                loading.has(key) ||
                (retry.get(key) ?? 0) > performance.now()
            )
                continue;
            const shore = grid.shore && r.level === 1;
            const limit = shore ? SHORE_LIMIT : TERRAIN_BYTES;
            // Hold space for both the wire packet and decoded bytes until
            // the terrain and shoreline checks have finished.
            const lease = budget.terrain.reserve(
                POST_BYTES,
                2 * TERRAIN_BYTES,
                r.priority === 'safety'
            );
            if (!lease) break;
            // Both height windows must fit even on a wholly mixed coast.
            // Charge the extra packet bytes and decoded mask to the page
            // budget, then shrink the mask to its actual length on arrival.
            const shoreLease = shore
                ? budget.reserve(
                      SHORE_BYTES,
                      2 * (SHORE_LIMIT - TERRAIN_BYTES),
                      r.priority === 'safety'
                  )
                : null;
            if (shore && !shoreLease) {
                lease.release();
                // Parent coverage can still load without shoreline bytes.
                continue;
            }
            const reservations = { lease, shoreLease };
            const controller = new AbortController(),
                start = performance.now();
            loading.set(key, controller);
            const timeout = new AbortController();
            const timer = setTimeout(() => timeout.abort(), 12000);
            const signal = AbortSignal.any([controller.signal, timeout.signal]);
            schedulePage(r.priority, signal, async () => {
                const bytes = await read(
                    url + 'elevation/' + key + '.bin',
                    signal,
                    limit
                );
                const { heights, mask } = shore
                    ? splitShore(bytes)
                    : { heights: bytes, mask: undefined };
                return {
                    values: decodeTerrain(
                        heights,
                        grid.revision,
                        r.level,
                        r.x,
                        r.z
                    ),
                    mask
                };
            })
                .then(({ values, mask }) => {
                    if (
                        closed ||
                        controller.signal.aborted ||
                        !wanted.has(key)
                    ) {
                        release(reservations);
                        return;
                    }
                    lease.ready();
                    shoreLease?.ready(mask?.length);
                    pages.set(key, {
                        values,
                        mask,
                        revision: grid.revision,
                        ...reservations
                    });
                    retry.delete(key);
                    loads++;
                    peak = Math.max(peak, pages.size);
                    latency =
                        0.85 * latency + 0.15 * (performance.now() - start);
                })
                .catch(() => {
                    release(reservations);
                    if (
                        !closed &&
                        !controller.signal.aborted &&
                        wanted.has(key)
                    ) {
                        failures++;
                        retry.set(key, performance.now() + 500);
                    }
                })
                .finally(() => {
                    clearTimeout(timer);
                    loading.delete(key);
                    pump();
                });
        }
    }

    /** @param {Actor[]} actors */
    function update(actors) {
        if (closed) return false;
        const demand = contactDemand(
            actors,
            history,
            performance.now(),
            latency
        );
        const key =
            `${viewX},${viewZ}|${pilotX},${pilotZ}|` +
            [demand.required, demand.nearby, demand.predicted]
                .map((s) => [...s].join(';'))
                .join('|');
        if (key !== signature) {
            signature = key;
            wanted = new Map();
            required = new Set();
            startup = new Set();
            /** @param {number} level @param {number} x @param {number} z @param {Priority} priority */
            function add(level, x, z, priority) {
                if (x < 0 || z < 0 || x >= grid.columns || z >= grid.rows)
                    return;
                x = Math.floor(x / level);
                z = Math.floor(z / level);
                const k = terrainKey(level, x, z);
                if (!wanted.has(k)) wanted.set(k, { level, x, z, priority });
                if (priority === 'safety') required.add(k);
                if (priority !== 'detail') startup.add(k);
            }
            /** @param {Set<string>} keys @param {Priority} priority */
            function actorsAt(keys, priority) {
                for (const k of keys) {
                    const [i, j] = k.split(',').map(Number);
                    const x = (i * PACK - grid.minX) / span,
                        z = (j * PACK - grid.minZ) / span;
                    for (
                        let a = Math.floor(x);
                        a < Math.ceil(x + PACK / span);
                        a++
                    )
                        for (
                            let b = Math.floor(z);
                            b < Math.ceil(z + PACK / span);
                            b++
                        )
                            add(1, a, b, priority);
                }
            }
            actorsAt(demand.required, 'safety');
            // Union both windows by page key. Only actor safety data can
            // hold physics. Cover both with parents before loading detail.
            /** @param {number} cx @param {number} cz @param {number} level */
            function windowAt(cx, cz, level) {
                const radius = level === PARENT ? 5 : 4;
                for (let d = 0; d <= radius; d++)
                    for (let z = cz - d; z <= cz + d; z++)
                        for (let x = cx - d; x <= cx + d; x++) {
                            if (
                                Math.max(Math.abs(x - cx), Math.abs(z - cz)) !==
                                d
                            )
                                continue;
                            add(
                                level,
                                x,
                                z,
                                level === PARENT || d <= 1 ? 'flight' : 'detail'
                            );
                        }
            }
            const dual = pilotX >= 0 && (pilotX !== viewX || pilotZ !== viewZ);
            windowAt(viewX, viewZ, PARENT);
            if (dual) windowAt(pilotX, pilotZ, PARENT);
            actorsAt(demand.predicted, 'flight');
            actorsAt(demand.nearby, 'flight');
            windowAt(viewX, viewZ, 1);
            if (dual) windowAt(pilotX, pilotZ, 1);
            for (const [k, p] of pages)
                if (!wanted.has(k)) {
                    pages.delete(k);
                    release(p);
                    evictions++;
                }
            for (const [k, c] of loading) if (!wanted.has(k)) c.abort();
            for (const k of retry.keys()) if (!wanted.has(k)) retry.delete(k);
        }
        if (pages.size < wanted.size) pump();
        for (const k of required) if (!pages.has(k)) return false;
        return actors.every(
            (p) =>
                p.x >= bounds.minX &&
                p.z >= bounds.minZ &&
                p.x <= bounds.maxX &&
                p.z <= bounds.maxZ
        );
    }
    /** @param {Actor[]} actors @param {{x:number,z:number}} [camera] @param {boolean} [all] */
    async function prepare(actors, camera = actors[0], all = false) {
        view(camera.x, camera.z);
        const start = performance.now();
        while (!closed) {
            const ready = update(actors);
            if (
                ready &&
                [...(all ? wanted.keys() : startup)].every((k) => pages.has(k))
            )
                return;
            if (performance.now() - start > 20000)
                throw Error('Terrain coverage unavailable');
            await new Promise((resolve) => setTimeout(resolve, 8));
        }
        throw Error('Terrain stream closed');
    }
    function dispose() {
        closed = true;
        for (const c of loading.values()) c.abort();
        for (const p of pages.values()) release(p);
        pages.clear();
        wanted.clear();
        history.clear();
        retry.clear();
        startup.clear();
        required.clear();
    }
    return {
        grid,
        bounds,
        view,
        page,
        parent,
        covered,
        coarseTerrainHeight,
        /** @param {number} x @param {number} z */
        sea(x, z) {
            const i = column(x),
                j = row(z);
            const mask = page(i, j)?.mask;
            return (
                mask &&
                seaAt(
                    mask,
                    (x - grid.minX) / span - i,
                    (z - grid.minZ) / span - j
                )
            );
        },
        height,
        prepare,
        update,
        dispose,
        stats: () => ({
            terrainPages: pages.size,
            terrainWanted: wanted.size,
            terrainPending: loading.size,
            terrainRetries: retry.size,
            terrainPeak: peak,
            terrainLoads: loads,
            terrainFailures: failures,
            terrainEvictions: evictions
        })
    };
}
