import { CELLS, PAGE, SECTOR, EDGE, SLOTS, slot } from './landGrid.js';

/** @typedef {{startX:number,startZ:number,cols:number,rows:number,width:number,height:number,count:number,wood:boolean,cover:boolean,page:number,texels:number,gutter:number}} Landscape */
/** @typedef {{x:number,z:number}} Position */
/** @typedef {{name:string,x:number,z:number,bytes:number,d:number}} Job */
/** @typedef {{job:Job, controller:AbortController,lease:NonNullable<import('./sceneryBudget.js').Lease>,data?:Uint32Array,ready?:number,upload?:Uint8Array}} Entry */

/** The 36 counts and their roots share one buffer. Validate the entire page
 * before exposing any views, so a failed decode can be safely retried.
 * @param {Uint32Array} data @param {number} x @param {number} z */
export function treeViews(data, x, z) {
    let n = CELLS ** 2;
    /** @type {Record<string,Uint32Array>} */
    const result = {};
    for (let i = 0; i < CELLS ** 2; i++) {
        const end = n + data[i];
        if (end > n)
            result[
                x * CELLS +
                    (i % CELLS) +
                    ',' +
                    (z * CELLS + Math.floor(i / CELLS))
            ] = data.subarray(n, end);
        n = end;
    }
    if (n !== data.length) throw Error('Invalid tree page');
    return result;
}

/** @param {Landscape} manifest @param {boolean} gpu @param {import('./sceneryBudget.js').Budget} budget
 * @param {(name:string,signal:AbortSignal)=>Promise<ArrayBuffer>} read
 * @param {{upload:(x:number,z:number,bytes:Uint8Array,renderer?:unknown)=>void,fade:(x:number,z:number,amount:number)=>void}} [surface] */
export function landStream(manifest, gpu, budget, read, surface) {
    const { startX, startZ, cols, rows } = manifest;
    /** @type {Map<string,Entry>} */
    const entries = new Map();
    /** @type {Record<string,Uint32Array>} */
    const cells = {};
    // Date the page at decode, not when the camera happens to face it.
    /** @type {WeakMap<Uint32Array,number>} */
    const arrival = new WeakMap();
    /** @type {Map<string,number>} */
    const retry = new Map();
    let revision = 0,
        errors = 0,
        closed = false,
        dirty = true,
        lastX = Infinity,
        lastZ = Infinity,
        lastHeight = Infinity;
    /** @type {Job[]} */
    let queue = [];
    /** @param {Entry} e */
    function drop(e) {
        const { name, x, z } = e.job;
        entries.delete(name);
        if (e.ready === undefined) e.controller.abort();
        if (name.startsWith('land')) surface?.fade(x, z, 0);
        if (name.startsWith('trees') && e.data) {
            for (let i = 0; i < CELLS ** 2; i++)
                delete cells[
                    x * CELLS +
                        (i % CELLS) +
                        ',' +
                        (z * CELLS + Math.floor(i / CELLS))
                ];
            revision++;
        }
        e.lease.release();
    }

    /** @param {Position} p @param {number} altitude */
    function plan({ x, z }, altitude) {
        dirty = false;
        lastX = x;
        lastZ = z;
        lastHeight = altitude;
        const wanted = new Set();
        queue = [];
        /** @param {string} name @param {number} i @param {number} j @param {number} bytes @param {number} d */
        function want(name, i, j, bytes, d) {
            if (wanted.has(name)) return;
            wanted.add(name);
            if (!entries.has(name)) queue.push({ name, x: i, z: j, bytes, d });
        }
        const cx = Math.round(x / PAGE),
            cz = Math.round(z / PAGE);
        // Preload past the last visible crown so a rapid bank doesn't expose
        // a missing strip. A flight at cruising altitude needs only overview.
        const radius = gpu ? 4900 : 2100;
        for (
            let i = Math.max(startX, cx - 3);
            i < Math.min(startX + cols, cx + 3);
            i++
        )
            for (
                let j = Math.max(startZ, cz - 3);
                j < Math.min(startZ + rows, cz + 3);
                j++
            ) {
                const dx = Math.max(
                    0,
                    Math.abs((i + 0.5) * PAGE - x) - PAGE / 2
                );
                const dz = Math.max(
                    0,
                    Math.abs((j + 0.5) * PAGE - z) - PAGE / 2
                );
                const d = Math.hypot(dx, dz, Math.max(0, altitude - 800));
                const paint =
                    surface &&
                    d < 3950 &&
                    i >= cx - SLOTS / 2 &&
                    i < cx + SLOTS / 2 &&
                    j >= cz - SLOTS / 2 &&
                    j < cz + SLOTS / 2;
                const roots = manifest.count && d < radius;
                if (!paint && !roots) continue;
                const a = Math.floor(i / SECTOR),
                    b = Math.floor(j / SECTOR);
                const dir = 'index' + a + ',' + b;
                want(dir, a, b, 4 * SECTOR ** 2, -1);
                const data = entries.get(dir)?.data;
                if (!data) continue;
                const value = data[slot(i, j, SECTOR)],
                    key = i + ',' + j;
                if (roots && value > 1)
                    want('trees' + key, i, j, value & ~1, d);
                if (paint)
                    want(
                        'land' + key,
                        i,
                        j,
                        value & 1 ? EDGE * EDGE * 4 : 0,
                        d
                    );
            }
        for (const [name, e] of entries) if (!wanted.has(name)) drop(e);
        for (const name of retry.keys())
            if (!wanted.has(name)) retry.delete(name);
        queue.sort((a, b) => a.d - b.d);
    }

    /** @param {Entry} e */
    async function fetchPage(e) {
        const {
            job: { name, x, z, bytes },
            controller: { signal },
            lease
        } = e;
        try {
            const raw = await read(name, signal);
            if (signal.aborted) return;
            if (raw.byteLength !== bytes)
                throw Error('Invalid landscape page size');
            if (name.startsWith('land')) {
                e.upload = new Uint8Array(raw);
                return;
            }
            const data = new Uint32Array(raw);
            if (name.startsWith('trees')) {
                const views = treeViews(data, x, z);
                const now = performance.now();
                for (const view of Object.values(views)) arrival.set(view, now);
                Object.assign(cells, views);
                revision++;
            } else dirty = true;
            e.data = data;
            e.ready = performance.now();
            lease.ready();
        } catch {
            if (signal.aborted) return;
            drop(e);
            errors++;
            retry.set(name, performance.now() + 2000);
            dirty = true;
        }
    }

    /** @param {Position} p @param {unknown} [renderer] @param {number} [altitude] */
    function update(p, renderer, altitude = 0) {
        if (closed) return;
        if (
            dirty ||
            Math.hypot(p.x - lastX, p.z - lastZ) > 120 ||
            Math.abs(lastHeight - altitude) > 180
        )
            plan(p, altitude);
        const now = performance.now();
        let uploaded = false,
            pending = 0;
        for (const e of entries.values()) {
            const { x, z, name } = e.job;
            if (e.upload && !uploaded) {
                surface?.upload(x, z, e.upload, renderer);
                e.upload = undefined;
                e.lease.ready(0);
                e.ready = now;
                uploaded = true;
            }
            if (e.ready === undefined) pending++;
            else if (name.startsWith('land')) {
                // The shader reserves the first 75% for missing neighbours.
                // Ramp into that range first, then blend detail for 450 ms.
                const t = now - e.ready;
                surface?.fade(
                    x,
                    z,
                    t < 150 ? t / 200 : Math.min(1, 0.75 + (t - 150) / 1800)
                );
            }
        }
        for (let k = 0; k < queue.length && pending < 4; k++) {
            const job = queue[k],
                { name, bytes, d } = job;
            if (now < (retry.get(name) ?? 0)) continue;
            retry.delete(name);
            const lease = budget.reserve(
                name.startsWith('land') ? 0 : bytes,
                bytes,
                d < 2200
            );
            if (!lease) {
                retry.set(name, now + 500);
                continue;
            }
            queue.splice(k--, 1);
            const e = { job, lease, controller: new AbortController() };
            entries.set(name, e);
            pending++;
            if (bytes) void fetchPage(e);
            else Object.assign(e, { upload: emptyPage() });
        }
    }
    return {
        manifest,
        cells,
        /** @param {Uint32Array | number[]} source */
        arrivalTime: (source) =>
            Array.isArray(source)
                ? -Infinity
                : (arrival.get(source) ?? -Infinity),
        update,
        get revision() {
            return revision;
        },
        stats: () => ({
            landPages: entries.size,
            landCells: Object.keys(cells).length,
            landErrors: errors,
            landQueue: queue.length
        }),
        dispose() {
            closed = true;
            for (const e of entries.values()) drop(e);
            queue = [];
            retry.clear();
        }
    };
}
/** @type {Uint8Array | undefined} */
let neutral;
function emptyPage() {
    if (!neutral) {
        neutral = new Uint8Array(EDGE ** 2 * 4);
        for (let i = 0; i < neutral.length; i += 4) {
            neutral[i] = 153;
            neutral[i + 1] = 128;
            neutral[i + 3] = 255;
        }
    }
    return neutral;
}
