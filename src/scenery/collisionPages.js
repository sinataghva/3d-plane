import { schedulePage } from './pageScheduler.js';
import { PACK } from './spatial.js';
import { sceneryBudget } from './sceneryBudget.js';
import {
    CONTACT_GROUP,
    checkDirectory,
    decodeContact,
    readContact,
    sectorOf
} from './contactFormat.js';

/** @typedef {{x:number,z:number,id?:string|number,vx?:number,vz?:number}} Actor */
/** @typedef {{x:number,z:number,time:number,heading:number,turn:number}} History */
/** @typedef {import('./contactFormat.js').ContactSize} Size */
/** @typedef {import('./contactFormat.js').Directory} Directory */
/** @typedef {ReturnType<typeof decodeContact>} Page */
/** @typedef {{controller:AbortController,lease: NonNullable<import('./sceneryBudget.js').Lease>,expires:number, page?:Page,directory?:Directory}} Entry */

/** @param {number} x @param {number} z */
function keyAt(x, z) {
    return Math.floor(x / PACK) + ',' + Math.floor(z / PACK);
}

/** @param {Set<string>} output @param {number} x @param {number} z @param {number} radius */
function around(output, x, z, radius) {
    for (
        let i = Math.floor((x - radius) / PACK);
        i <= Math.floor((x + radius) / PACK);
        i++
    )
        for (
            let j = Math.floor((z - radius) / PACK);
            j <= Math.floor((z + radius) / PACK);
            j++
        )
            output.add(i + ',' + j);
}

/** Forecast in real metres, separately for every actor. Include both continuing
 * straight and holding the measured turn rate. Teleports reset the history.
 * @param {Actor[]} actors @param {Map<number|string,History>} history
 * @param {number} now @param {number} latency */
export function contactDemand(actors, history, now, latency) {
    const required = new Set(),
        nearby = new Set(),
        predicted = new Set(),
        live = new Set();
    for (const [i, p] of actors.entries()) {
        const { x, z } = p,
            id = p.id ?? i;
        if (!Number.isFinite(x) || !Number.isFinite(z))
            throw Error('Invalid contact position');
        live.add(id);
        // Keep 500 m protected ahead of the next simulation step even during a
        // reversal. The wider halo lets the flight continue during a late fetch.
        around(required, x, z, 500);
        around(nearby, x, z, PACK);
        const prev = history.get(id);
        const dt = prev ? (now - prev.time) / 1000 : 0;
        const moving =
            prev &&
            dt > 0 &&
            dt < 1 &&
            Math.hypot(x - prev.x, z - prev.z) < dt * 2000;
        const vx = p.vx ?? (moving ? (x - prev.x) / dt : 0);
        const vz = p.vz ?? (moving ? (z - prev.z) / dt : 0);
        const speed = Math.hypot(vx, vz);
        const heading = Math.atan2(vz, vx);
        const delta = heading - (prev?.heading ?? heading);
        const omega =
            moving && speed > 20
                ? Math.atan2(Math.sin(delta), Math.cos(delta)) / dt
                : 0;
        const turn =
            moving && Math.abs(omega) < 1.5 ? prev.turn * 0.6 + omega * 0.4 : 0;
        history.set(id, { x, z, time: now, heading, turn });
        if (speed < 30) continue;
        // Adapt to queue + transfer time. Sample at most 1.5 km apart.
        const seconds = Math.min(12, Math.max(2, speed / 40 + latency * 0.004));
        const count = Math.ceil(Math.min(12000, speed * seconds) / 1500);
        for (let k = 1; k <= count; k++) {
            const t = (k / count) * Math.min(seconds, 12000 / speed);
            around(predicted, x + vx * t, z + vz * t, 900);
            if (Math.abs(turn) > 0.01) {
                const angle = heading + turn * t;
                around(
                    predicted,
                    x + (speed * (Math.sin(angle) - Math.sin(heading))) / turn,
                    z + (speed * (Math.cos(heading) - Math.cos(angle))) / turn,
                    900
                );
            }
        }
    }
    for (const key of history.keys()) if (!live.has(key)) history.delete(key);
    return { required, nearby, predicted };
}

/** @param {string} url @param {import('./contactFormat.js').ContactIndex} index
 * @param {import('./contactFormat.js').Decoder} decode
 * @param {import('./sceneryBudget.js').Budget} budget */
export async function openCollisionPages(
    url,
    index,
    decode,
    budget = sceneryBudget()
) {
    const legacy =
        index.format === 1 &&
        !!index.pages !== !!index.sectors &&
        index.branches === undefined &&
        index.levels === undefined;
    const tree =
        index.format === 2 &&
        index.pages === undefined &&
        index.sectors === undefined &&
        index.branches &&
        Object.keys(index.branches).length <= CONTACT_GROUP ** 2 &&
        Number.isInteger(index.levels) &&
        index.levels !== undefined &&
        index.levels >= 1 &&
        index.levels <= 3;
    const directory = index.pages ?? index.sectors ?? index.branches;
    if (index.span !== PACK || !directory || !(legacy || tree))
        throw Error('Unsupported contact index');
    checkDirectory(directory);
    /** @type {Map<string,Entry>} */
    const cache = new Map();
    /** @type {Map<string,number>} */
    const retry = new Map();
    /** @type {Map<number|string,History>} */
    const history = new Map();
    const pool = budget.safety;
    let active = 0,
        failures = 0,
        cancelled = 0,
        requests = 0,
        holds = 0,
        latency = 600;
    let closed = false,
        held = false,
        next = -Infinity;
    /** @type {ReturnType<typeof contactDemand>} */
    let demand;
    // A verified directory without an entry proves emptiness. A missing
    // directory in the path is unknown, even when the next sector is sparse.
    /** @param {string} key @param {(id:string,size:Size)=>void} [retain] */
    function descriptor(key, retain) {
        if (index.pages) return index.pages[key];
        const sector = sectorOf(key);
        let table = index.sectors ?? index.branches;
        for (let level = index.levels ?? 0; level >= 0; level--) {
            const id = level
                ? sectorOf(sector, CONTACT_GROUP ** level)
                : sector;
            const size = table?.[id];
            if (!size) return;
            const name = level ? 'branch-' + level + '-' + id : 'sector-' + id;
            retain?.(name, size);
            table = cache.get(name)?.directory;
            if (!table) return null;
        }
        return table?.[key];
    }
    /** @param {string} key */
    function verified(key) {
        return !!cache.get(key)?.page || descriptor(key) === undefined;
    }
    /** @param {string} key @param {Entry} entry */
    function drop(key, entry) {
        cache.delete(key);
        if (entry.page || entry.directory) entry.lease.release();
        else {
            cancelled++;
            entry.controller.abort();
        }
    }
    /** @param {string} key @param {Size} size @param {Entry} entry */
    async function load(key, size, entry) {
        requests++;
        active++;
        const timeout = new AbortController();
        const timer = setTimeout(() => timeout.abort(), 12000);
        const signal = AbortSignal.any([
                entry.controller.signal,
                timeout.signal
            ]),
            start = performance.now();
        try {
            const raw = await schedulePage('safety', signal, () =>
                readContact(url + 'contact-' + key + '.gz', size, signal)
            );
            signal.throwIfAborted();
            const branch = key.startsWith('branch-');
            if (branch || key.startsWith('sector-')) {
                entry.directory = checkDirectory(
                    JSON.parse(new TextDecoder().decode(raw)),
                    key.replace(/^(?:branch-\d+-|sector-)/, ''),
                    branch ? CONTACT_GROUP : 6
                );
            } else {
                entry.page = decodeContact(raw, size[3], key, decode);
            }
            latency = 0.75 * latency + 0.25 * (performance.now() - start);
            entry.lease.ready();
        } catch {
            if (!entry.controller.signal.aborted) {
                failures++;
                retry.set(key, performance.now() + 500);
                cache.delete(key);
            }
        } finally {
            clearTimeout(timer);
            active--;
            if (!entry.directory && !entry.page) entry.lease.release();
        }
    }
    function pump(relocated = false) {
        const now = performance.now();
        /** @type {Map<string,Size>} */
        const wanted = new Map();
        const pinned = new Set();
        for (const group of [
            demand.required,
            demand.nearby,
            demand.predicted
        ]) {
            for (const key of group) {
                const size = descriptor(key, (name, size) => {
                    wanted.set(name, size);
                    pinned.add(name);
                });
                if (size) wanted.set(key, size);
                if (group === demand.required) pinned.add(key);
            }
        }
        for (const [key, entry] of cache) {
            if (wanted.has(key)) entry.expires = now + 2400;
            else if (
                relocated ||
                now > entry.expires ||
                (!entry.page && !entry.directory)
            )
                drop(key, entry);
        }
        for (const [key, until] of retry)
            if (!wanted.has(key) || now >= until) retry.delete(key);
        for (const [key, size] of wanted) {
            if (active >= 6) break;
            if (cache.has(key) || retry.has(key)) continue;
            const [bytes, zip] = size;
            // Each decoded page owns at most 64 Map entries. Allow a second
            // copy when splitting off a street layer and account for gzip IO.
            // Larger branch pages hold up to 256 parsed JSON tuples.
            const resident = bytes + (key.startsWith('branch-') ? 65536 : 8192),
                scratch = bytes + zip + 65536;
            const urgent = pinned.has(key);
            if (urgent && !pool.fits(resident + scratch, true)) {
                for (const [old, entry] of cache) {
                    if (!pinned.has(old) && (entry.page || entry.directory))
                        drop(old, entry);
                    if (pool.fits(resident + scratch, true)) break;
                }
            }
            const lease = pool.reserve(resident, scratch, urgent);
            if (!lease) continue;
            const entry = {
                lease,
                expires: now + 2400,
                controller: new AbortController()
            };
            cache.set(key, entry);
            void load(key, size, entry);
        }
    }
    /** @param {Actor[]} actors */
    function update(actors) {
        if (closed) return false;
        const now = performance.now();
        // Keep a margin even if a scripted handoff occurred between scans.
        if (
            !demand ||
            now >= next ||
            actors.length !== history.size ||
            actors.some((p, i) => {
                const h = history.get(p.id ?? i);
                return (
                    !h || Math.abs(h.x - p.x) > 200 || Math.abs(h.z - p.z) > 200
                );
            })
        ) {
            // A proposed move can still be rejected. Keep the last safe
            // contacts through a turn until a relocation is confirmed by prepare.
            demand = contactDemand(actors, history, now, latency);
            next = now + 150;
            pump();
        } else if (held) pump();
        const ready = Array.from(demand.required).every(verified);
        if (!ready && !held) holds++;
        held = !ready;
        return ready;
    }
    /** @param {Actor[]} actors */
    async function prepare(actors) {
        const start = performance.now();
        history.clear();
        demand = contactDemand(actors, history, start, latency);
        while (!closed) {
            pump(true);
            if (Array.from(demand.nearby).every(verified)) return;
            if (performance.now() - start > 20000) break;
            await new Promise((resolve) => setTimeout(resolve, 12));
        }
        throw Error('Unable to verify collision coverage');
    }
    function dispose() {
        closed = true;
        for (const [key, entry] of cache) drop(key, entry);
        history.clear();
        retry.clear();
    }
    try {
        await prepare([index.spawn]);
    } catch (error) {
        dispose();
        throw error;
    }
    // Rendering also probes distant positions, outside pinned flight paths.
    // Unknowns remain distinct from empty pages. Only update() grants physics
    // permission to enter a neighborhood and it requires verified coverage.
    /** @param {'primary'|'local'} layer */
    function lookup(layer) {
        return (
            /** @type {number} */ x,
            /** @type {number} */ z,
            /** @type {number} */ y
        ) => {
            if (closed) return;
            const key = keyAt(x, z);
            const page = cache.get(key)?.page;
            if (!page) return descriptor(key) === undefined ? false : undefined;
            return page[layer]?.(x, z, y) ?? false;
        };
    }
    return {
        update,
        prepare,
        dispose,
        collision: lookup('primary'),
        supplemental: lookup('local'),
        hasSupplemental: index.streetPacks,
        has: (/** @type {number} */ x, /** @type {number} */ z) =>
            !closed && verified(keyAt(x, z)),
        stats: () => ({
            contactPages: cache.size,
            contactRequests: requests,
            contactFailures: failures,
            contactCancelled: cancelled,
            contactHolds: holds,
            contactLoading: active
        })
    };
}
