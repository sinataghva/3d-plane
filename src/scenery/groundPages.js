import * as THREE from 'three';
import { checksum } from './bundleFormat.js';
import { fetchPage } from './delivery.js';
import { schedulePage } from './pageScheduler.js';
import { unpack } from './cityStream.js';
import {
    groundGrid,
    seaBytes,
    seaPage,
    OCEAN_COLOR,
    pageKey,
    PAGE_PIXELS as edge,
    PAGE_PADDING as pad
} from './groundGrid.js';

/** @typedef {import('./groundGrid.js').Bounds} Bounds */
/** @typedef {{x:number,z:number}} Point */
/** @typedef {import('./sceneryBudget.js').Budget} Budget */
/** @typedef {Awaited<ReturnType<typeof openPages>>} Pages */
/** @type {WeakMap<object,Pages>} */
const pages = new WeakMap();
const CACHE_BYTES = 1024 * 1024;

/** @param {ArrayBuffer} buffer */
export function decodeDeparture(buffer) {
    const data = new Uint8Array(buffer);
    const end = data.indexOf(10);
    if (end < 0 || end > 8192) throw Error('Missing departure image header');
    /** @type {{version:number,bounds:Bounds,seaHash?:number,pages:[string,number][]}} */
    const header = JSON.parse(new TextDecoder().decode(data.subarray(0, end)));
    const { version, bounds, pages } = header;
    if (
        (version !== 1 && version !== 2) ||
        (version === 1 && !pages.length) ||
        pages.length > 65 ||
        !(bounds.width > 0 && bounds.depth > 0) ||
        !Number.isFinite(
            bounds.width +
                bounds.depth +
                bounds.minX +
                bounds.minZ +
                bounds.spawn.x +
                bounds.spawn.z
        )
    )
        throw Error('Invalid departure images');
    let offset = end + 1;
    let sea;
    if (version === 2) {
        const grid = groundGrid(bounds, 0),
            size = seaBytes(grid);
        sea = data.slice(offset, offset + size);
        if (
            grid.whole ||
            sea.length !== size ||
            header.seaHash !== checksum(sea)
        )
            throw Error('Invalid sea coverage');
        offset += size;
    }
    /** @type {Map<string,Blob>} */
    const blobs = new Map();
    for (const [key, length] of pages) {
        if (
            !Number.isSafeInteger(length) ||
            length <= 0 ||
            offset + length > data.length ||
            blobs.has(key)
        )
            throw Error('Invalid departure image range');
        blobs.set(
            key,
            new Blob([data.subarray(offset, offset + length)], {
                type: 'image/webp'
            })
        );
        offset += length;
    }
    if (offset !== data.length) throw Error('Trailing departure image data');
    return { bounds, blobs, sea };
}
/** @param {string} url @param {Budget} [budget] */
export async function loadGroundPages(url, budget) {
    const startup = budget?.reserve(0, 5 * 1024 * 1024, true);
    if (budget && !startup) throw Error('Insufficient ground decode memory');
    try {
        const source = await unpack(url + 'ground-meta');
        const { bounds, blobs, sea } = decodeDeparture(
            await source.arrayBuffer()
        );
        const pager = await openPages(url, bounds, blobs, budget, sea);
        pages.set(pager.near.canvas, pager);
        return pager.near.canvas;
    } finally {
        startup?.release();
    }
}

/** Region loading starts before adapter initialization. A browser can expose
 * navigator.gpu while denying a device. In that case prepare a whole WebGL
 * surface before any terrain or road material sees the moving window.
 * @param {HTMLImageElement|HTMLCanvasElement|undefined} surface
 * @param {boolean} gpu @param {Point} position */
export async function prepareGroundSurface(surface, gpu, position) {
    const pager = surface && pages.get(surface);
    if (!pager) return;
    if (gpu) {
        await pager.prepare(position);
        return;
    }
    const canvas = pager.near.canvas;
    pager.dispose();
    pages.delete(canvas);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src =
        pager.url + (navigator.maxTouchPoints ? '3072' : '4096') + '.webp';
    await image.decode();
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d')?.drawImage(image, 0, 0);
}

/** @param {THREE.Texture} texture */
export function bindGroundPages(texture) {
    const p = pages.get(texture.image);
    if (!p) return;
    p.near.texture = texture;
    if (p.parent) {
        const parent = new THREE.CanvasTexture(p.parent.canvas);
        parent.colorSpace = texture.colorSpace;
        parent.anisotropy = texture.anisotropy;
        p.parent.texture = parent;
    }
    pages.set(texture, p);
}
/** @param {THREE.Texture|HTMLCanvasElement|HTMLImageElement} source */
export const groundPages = (source) => pages.get(source);

/** @param {string} url @param {Bounds} bounds @param {Map<string,Blob>} departure @param {Budget} [budget] @param {Uint8Array} [sea] */
async function openPages(url, bounds, departure, budget, sea) {
    const cache = new Map();
    let bytes = 0,
        closed = false,
        active = 0;
    const metrics = {
        groundPagesLoaded: 0,
        groundSeaPages: 0,
        groundPagesReused: 0,
        groundPagesCached: 0,
        groundPageFailures: 0,
        groundPageCancels: 0,
        groundPageLate: 0,
        groundPageMisses: 0,
        groundPageSwaps: 0
    };
    const grid = groundGrid(bounds, 0);
    const maxBytes =
        (Math.min(896, grid.width) * Math.min(896, grid.height) +
            (grid.whole
                ? 0
                : Math.min(512, Math.ceil(grid.width / 4)) *
                  Math.min(512, Math.ceil(grid.height / 4)))) *
        4;
    const lease = budget?.reserve(
        maxBytes * 2 + (grid.whole ? 0 : CACHE_BYTES) + (sea?.byteLength ?? 0),
        0,
        true
    );
    if (budget && !lease) throw Error('Insufficient ground window memory');
    /** @param {string} key @param {Blob} image */
    function remember(key, image) {
        if (closed || grid.whole) return;
        if (cache.has(key)) {
            bytes -= cache.get(key).size;
            cache.delete(key);
        }
        cache.set(key, image);
        bytes += image.size;
        while (bytes > CACHE_BYTES) {
            const first = cache.keys().next().value;
            bytes -= cache.get(first).size;
            cache.delete(first);
        }
    }
    /** @param {string} key @param {AbortSignal} signal */
    async function load(key, signal) {
        let blob = departure.get(key);
        if (!blob) {
            blob = cache.get(key);
            if (blob) metrics.groundPagesCached++;
            else {
                blob = await schedulePage('flight', signal, async () => {
                    const response = await fetchPage(
                        url + key + '.webp',
                        signal
                    );
                    if (!response.ok) throw Error('Missing ground tile');
                    return response.blob();
                });
            }
        }
        if (!signal.aborted) remember(key, blob);
        metrics.groundPagesLoaded++;
        return blob;
    }
    /** @param {number} level */
    function layer(level) {
        const g = groundGrid(bounds, level);
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(g.count * edge, g.width);
        canvas.height = Math.min(g.count * edge, g.height);
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw Error('Unavailable ground window');
        const ctx = context;
        const view = {
            canvas,
            rect: new THREE.Vector4(),
            texture: /** @type {THREE.Texture|undefined} */ (undefined)
        };
        /** @typedef {{x:number,z:number,image?:ImageBitmap}} Tile */
        /** @typedef {{origin:Point,tiles:Tile[],next:number,done:number,ctl:AbortController}} Batch */
        /** @type {Batch|undefined} */
        let job;
        /** @type {Point|undefined} */
        let origin;
        let retry = 0;
        /** @param {Tile} tile */
        function release(tile) {
            tile.image?.close();
            tile.image = undefined;
        }
        function cancel() {
            if (!job) return;
            job.ctl.abort();
            job.tiles.forEach(release);
            job = undefined;
            metrics.groundPageCancels++;
        }
        // All pages of this window change coordinates on the same frame.
        /** @param {Batch} batch */
        function commit(batch) {
            const { x, z } = batch.origin;
            if (origin)
                ctx.drawImage(
                    canvas,
                    (origin.x - x) * edge,
                    (origin.z - z) * edge
                );
            for (const tile of batch.tiles) {
                if (seaPage(sea, grid, level, tile.x, tile.z)) {
                    ctx.fillStyle = OCEAN_COLOR;
                    ctx.fillRect(
                        (tile.x - x) * edge,
                        (tile.z - z) * edge,
                        edge,
                        edge
                    );
                    metrics.groundSeaPages++;
                    continue;
                }
                if (!tile.image) throw Error('Missing ground tile');
                ctx.drawImage(
                    tile.image,
                    (tile.x - x) * edge,
                    (tile.z - z) * edge
                );
                release(tile);
            }
            // Extend partial edge tiles for bilinear filtering.
            const w = Math.min(g.width - x * edge, canvas.width),
                h = Math.min(g.height - z * edge, canvas.height);
            if (w < canvas.width)
                ctx.drawImage(
                    canvas,
                    w - 1,
                    0,
                    1,
                    h,
                    w,
                    0,
                    canvas.width - w,
                    h
                );
            if (h < canvas.height)
                ctx.drawImage(
                    canvas,
                    0,
                    h - 1,
                    canvas.width,
                    1,
                    0,
                    h,
                    canvas.width,
                    canvas.height - h
                );
            view.rect.set(
                bounds.minX + x * edge * g.dx,
                bounds.minZ + z * edge * g.dz,
                canvas.width * g.dx,
                canvas.height * g.dz
            );
            if (view.texture) view.texture.needsUpdate = true;
            // Retain one row for reversals. The byte limit alone allows
            // thousands of tiny water/flatland images to outlive their area.
            for (const [key, blob] of cache) {
                if (!key.startsWith('surface-' + level + '-')) continue;
                const [, , i, j] = key.split('-').map(Number);
                if (
                    i < x - 1 ||
                    i > x + g.count ||
                    j < z - 1 ||
                    j > z + g.count
                ) {
                    bytes -= blob.size;
                    cache.delete(key);
                }
            }
            origin = batch.origin;
            job = undefined;
            retry = 0;
            metrics.groundPageSwaps++;
        }
        /** @param {Point} p */
        function plan(p) {
            const target = g.target(p);
            if (job?.origin.x === target.x && job.origin.z === target.z) return;
            if (job) cancel();
            if (
                (origin?.x === target.x && origin.z === target.z) ||
                performance.now() < retry
            )
                return;
            job = {
                origin: target,
                tiles: [],
                next: 0,
                done: 0,
                ctl: new AbortController()
            };
            for (
                let z = target.z;
                z < Math.min(g.rows, target.z + g.count);
                z++
            )
                for (
                    let x = target.x;
                    x < Math.min(g.cols, target.x + g.count);
                    x++
                ) {
                    if (
                        origin &&
                        x >= origin.x &&
                        x < origin.x + g.count &&
                        z >= origin.z &&
                        z < origin.z + g.count
                    ) {
                        metrics.groundPagesReused++;
                        continue;
                    }
                    job.tiles.push({ x, z });
                }
        }
        function launch() {
            const batch = job;
            if (!batch || batch.next >= batch.tiles.length) return false;
            const tile = batch.tiles[batch.next++],
                { x, z } = tile;
            if (seaPage(sea, grid, level, x, z)) {
                if (++batch.done === batch.tiles.length) commit(batch);
                return true;
            }
            const w = Math.min(edge, g.width - x * edge),
                h = Math.min(edge, g.height - z * edge);
            active++;
            load(pageKey(level, x, z), batch.ctl.signal)
                .then((blob) =>
                    createImageBitmap(blob, pad, pad, w, h, {
                        colorSpaceConversion: 'none'
                    })
                )
                .then((image) => {
                    if (batch !== job || closed) {
                        image.close();
                        return;
                    }
                    tile.image = image;
                    if (++batch.done === batch.tiles.length) commit(batch);
                })
                .catch(() => {
                    if (batch === job) {
                        metrics.groundPageFailures++;
                        cancel();
                        retry = performance.now() + 800;
                    }
                })
                .finally(() => {
                    active--;
                    pump();
                });
            return true;
        }
        /** @param {Point} p */
        function contains(p) {
            const r = view.rect;
            return (
                p.x >= r.x && p.x <= r.x + r.z && p.z >= r.y && p.z <= r.y + r.w
            );
        }
        return {
            get ready() {
                return !!origin;
            },
            view,
            plan,
            launch,
            cancel,
            contains
        };
    }
    const near = layer(0),
        parent = grid.whole ? undefined : layer(1);
    function pump() {
        if (!closed)
            while (active < 6 && (parent?.launch() || near.launch())) {
                /* bounded decode queue */
            }
    }
    /** @param {Point} p */
    function update(p) {
        if (closed || !parent) return;
        parent.plan(p);
        near.plan(p);
        pump();
        if (near.ready && !near.contains(p)) {
            if (parent.contains(p)) metrics.groundPageLate++;
            else metrics.groundPageMisses++;
        }
    }
    /** @returns {void} */
    function dispose() {
        closed = true;
        near.cancel();
        parent?.cancel();
        parent?.view.texture?.dispose();
        pages.delete(near.view.canvas);
        if (near.view.texture) pages.delete(near.view.texture);
        if (parent) parent.view.canvas.width = parent.view.canvas.height = 0;
        near.view.canvas.width = near.view.canvas.height = 0;
        lease?.release();
        cache.clear();
        departure.clear();
        bytes = 0;
    }
    try {
        if (grid.whole) {
            const whole = departure.get('whole');
            if (!whole) throw Error('Missing departure image');
            const image = await createImageBitmap(whole);
            try {
                if (image.width !== grid.width || image.height !== grid.height)
                    throw Error('Wrong ground sheet size');
                near.view.canvas.getContext('2d')?.drawImage(image, 0, 0);
            } finally {
                image.close();
            }
        } else {
            update(bounds.spawn);
            while (!near.ready || !parent?.ready) {
                if (metrics.groundPageFailures)
                    throw Error('Ground departure page failed');
                await new Promise((resolve) => setTimeout(resolve, 5));
            }
        }
        departure.clear();
        lease?.ready();
        return {
            url,
            /** @param {Point} position */
            async prepare(position) {
                if (!parent || closed) return;
                update(position);
                // Leave the parent visible for an in-range handoff. On a
                // long relocation wait only until that parent can cover it.
                const start = performance.now();
                while (!closed && !parent.contains(position)) {
                    if (performance.now() - start > 12000)
                        throw Error('Missing ground at destination');
                    await new Promise((resolve) => setTimeout(resolve, 30));
                    update(position);
                }
            },
            near: near.view,
            parent: parent?.view,
            update,
            dispose,
            stats: () => ({
                ...metrics,
                groundPageActive: active,
                groundPageCacheBytes: bytes,
                groundPagePixels: maxBytes / 4
            })
        };
    } catch (err) {
        dispose();
        throw err;
    }
}
