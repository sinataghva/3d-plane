import {
    BLOCK_BYTES,
    bundleEntry,
    checksum,
    decodeBlock
} from './bundleFormat.js';

/** @typedef {import('./sceneryBudget.js').Budget} Budget */
/** @typedef {import('./sceneryBudget.js').Lease} Lease */
/** @typedef {ReturnType<typeof decodeBlock>} Slots */
/** @typedef {{ctl:AbortController,count:number,job:Promise<Slots>}} Pending */
/** @type {Map<string,ReturnType<typeof openDelivery>>} */
const roots = new Map();

function openDelivery(
    /** @type {string} */ root,
    /** @type {Budget} */ budget
) {
    /** @type {Map<string,{slots:Slots,lease:NonNullable<Lease>,bytes:number}>} */
    const cache = new Map();
    /** @type {Map<string,Pending>} */
    const inflight = new Map();
    const active = new Set();
    let closed = false;
    const counters = {
        bundleBytes: 0,
        bundleHits: 0,
        bundleRequests: 0,
        bundleTransferred: 0
    };

    /** @param {string} name @param {number} limit @param {AbortSignal} signal */
    async function read(name, limit, signal) {
        counters.bundleRequests++;
        const response = await fetch(root + name, { signal });
        if (!response.ok || !response.body)
            throw Error('Missing scenery block');
        const reader = response.body.getReader();
        const data = new Uint8Array(limit);
        let offset = 0;
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (offset + value.length > limit) {
                await reader.cancel();
                throw Error('Oversized scenery response');
            }
            data.set(value, offset);
            offset += value.length;
            counters.bundleTransferred += value.length;
        }
        signal.throwIfAborted();
        return data.slice(0, offset);
    }

    function evict() {
        const first = cache.entries().next();
        if (first.done) return;
        const [key, entry] = first.value;
        counters.bundleBytes -= entry.bytes;
        entry.lease.release();
        cache.delete(key);
    }
    /** @param {string} key @param {AbortSignal} signal */
    async function load(key, signal) {
        let lease = budget.reserve(BLOCK_BYTES, BLOCK_BYTES, true);
        while (!lease && cache.size) {
            evict();
            lease = budget.reserve(BLOCK_BYTES, BLOCK_BYTES, true);
        }
        if (!lease) throw Error('Insufficient scenery cache memory');
        try {
            const data = await read(key, BLOCK_BYTES, signal);
            signal.throwIfAborted();
            const slots = decodeBlock(key, data);
            lease.ready(data.length);
            cache.set(key, { slots, lease, bytes: data.length });
            counters.bundleBytes += data.length;
            while (counters.bundleBytes > 1024 * 1024 || cache.size > 64)
                evict();
            return slots;
        } catch (error) {
            lease.release();
            throw error;
        }
    }

    // One transport per block. A caller leaving the window must not cancel
    // sibling pages that are still waiting for the same response.
    /** @param {string} key @param {AbortSignal} [signal] @returns {Promise<Slots>} */
    function block(key, signal) {
        const cached = cache.get(key);
        if (cached) {
            counters.bundleHits++;
            cache.delete(key);
            cache.set(key, cached);
            return Promise.resolve(cached.slots);
        }
        let pending = inflight.get(key);
        if (!pending) {
            const ctl = new AbortController();
            const job = load(key, ctl.signal).finally(() => {
                if (inflight.get(key)?.ctl === ctl) inflight.delete(key);
            });
            pending = { ctl, count: 0, job };
            inflight.set(key, pending);
        }
        const shared = pending;
        shared.count++;
        return new Promise((resolve, reject) => {
            function detach() {
                signal?.removeEventListener('abort', abort);
                if (--shared.count === 0 && inflight.get(key) === shared) {
                    inflight.delete(key);
                    shared.ctl.abort();
                }
            }
            function abort() {
                detach();
                reject(signal?.reason);
            }
            signal?.addEventListener('abort', abort, { once: true });
            shared.job.then(resolve, reject).then(() => {
                if (!signal?.aborted) detach();
            });
        });
    }

    /** @param {string} name @param {AbortSignal} [signal] */
    async function page(name, signal) {
        const entry = bundleEntry(name);
        if (!entry) return fetch(root + name, { signal });
        signal?.throwIfAborted();
        const slot = (await block(entry.key, signal))[entry.slot];
        signal?.throwIfAborted();
        if (closed || !slot.length) throw Error('Unavailable scenery member');
        const headers = {
            'Content-Type': name.endsWith('.gz')
                ? 'application/octet-stream'
                : 'image/webp'
        };
        if (slot.bytes) return new Response(slot.bytes, { headers });
        // Only an explicit overflow reference may trigger a second request.
        const size = -slot.length;
        const lease = budget.reserve(0, size * 3, true);
        if (!lease) throw Error('Insufficient scenery member memory');
        const ctl = new AbortController();
        const abort = () => ctl.abort();
        signal?.addEventListener('abort', abort, { once: true });
        active.add(ctl);
        try {
            const bytes = await read(
                'bundles/' + name + '.bin',
                size,
                ctl.signal
            );
            if (bytes.length !== size || checksum(bytes) !== slot.hash)
                throw Error('Corrupt scenery overflow');
            return new Response(bytes, { headers });
        } finally {
            active.delete(ctl);
            signal?.removeEventListener('abort', abort);
            lease.release();
        }
    }

    return {
        page,
        stats: () => ({
            ...counters,
            bundlePending: inflight.size + active.size
        }),
        dispose() {
            closed = true;
            for (const item of inflight.values()) item.ctl.abort();
            for (const ctl of active) ctl.abort();
            while (cache.size) evict();
        }
    };
}

/** @param {string} url @param {Budget} budget */
export function registerDelivery(url, budget) {
    const root = url.endsWith('/') ? url : url + '/';
    if (roots.has(root)) throw Error('Scenery delivery already registered');
    const delivery = openDelivery(root, budget);
    roots.set(root, delivery);
    return {
        stats: delivery.stats,
        dispose() {
            if (roots.get(root) === delivery) roots.delete(root);
            delivery.dispose();
        }
    };
}

/** @param {string} url @param {AbortSignal} [signal] */
export function fetchPage(url, signal) {
    const start = url.lastIndexOf('/') + 1;
    const delivery = roots.get(url.slice(0, start));
    if (delivery) return delivery.page(url.slice(start), signal);
    return fetch(url, { signal });
}
