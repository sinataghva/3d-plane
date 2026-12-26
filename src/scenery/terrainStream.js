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
/** @typedef {{values:Float32Array,revision:number,lease:NonNullable<import('./sceneryBudget.js').Lease>}} Page */
/** @typedef {ReturnType<typeof createTerrainStream>} TerrainStream */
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
    const reader = res.body.getReader(),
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
            if (loading.size >= 8) break;
            if (
                pages.has(key) ||
                loading.has(key) ||
                (retry.get(key) ?? 0) > performance.now()
            )
                continue;
            const lease = budget.terrain.reserve(
                POST_BYTES,
                TERRAIN_BYTES,
                r.priority === 'safety'
            );
            if (!lease) break;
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
                    TERRAIN_BYTES
                );
                return decodeTerrain(bytes, grid.revision, r.level, r.x, r.z);
            })
                .then((values) => {
                    if (
                        closed ||
                        controller.signal.aborted ||
                        !wanted.has(key)
                    ) {
                        lease.release();
                        return;
                    }
                    lease.ready();
                    pages.set(key, { values, revision: grid.revision, lease });
                    retry.delete(key);
                    loads++;
                    peak = Math.max(peak, pages.size);
                    latency =
                        0.85 * latency + 0.15 * (performance.now() - start);
                })
                .catch(() => {
                    lease.release();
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
            actorsAt(demand.predicted, 'flight');
            actorsAt(demand.nearby, 'flight');
            // Union both windows by page key. Only actor safety data can
            // hold physics. The pilot moves even while the camera is away.
            /** @param {number} cx @param {number} cz */
            function windowAt(cx, cz) {
                for (let d = 0; d <= 5; d++)
                    for (let z = cz - d; z <= cz + d; z++)
                        for (let x = cx - d; x <= cx + d; x++) {
                            if (
                                Math.max(Math.abs(x - cx), Math.abs(z - cz)) !==
                                d
                            )
                                continue;
                            add(PARENT, x, z, 'flight');
                            if (d <= 4)
                                add(1, x, z, d <= 1 ? 'flight' : 'detail');
                        }
            }
            windowAt(viewX, viewZ);
            if (pilotX >= 0 && (pilotX !== viewX || pilotZ !== viewZ))
                windowAt(pilotX, pilotZ);
            for (const [k, p] of pages)
                if (!wanted.has(k)) {
                    pages.delete(k);
                    p.lease.release();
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
        for (const p of pages.values()) p.lease.release();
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
