import { schedulePage } from './pageScheduler.js';

const EDGE = 512,
    PAD = 2,
    SIZE = EDGE + 2 * PAD;
const PIXELS = SIZE * SIZE * 4;
/** @typedef {{controller:AbortController,lease?:import('./sceneryBudget.js').Lease,image?:ImageBitmap,retry:number}} Tile */

/** Independent of the pannable map. The circular view plus its lead
 * margin fits into at most three rows and three columns of the level 3 grid.
 * @param {string} url @param {number} columns
 * @param {import('./sceneryBudget.js').Budget} [budget] */
export function createMiniMapPages(url, columns, budget) {
    /** @type {Map<number,Tile>} */
    const pages = new Map();
    let closed = false,
        firstVisible = Infinity;

    /** @param {number} id @param {Tile} page */
    function drop(id, page) {
        pages.delete(id);
        page.controller.abort();
        page.image?.close();
        if (page.image) page.lease?.release();
    }

    /** @param {number} id */
    function request(id) {
        const controller = new AbortController();
        const { signal } = controller;
        /** @type {Tile} */
        const page = { controller, retry: Infinity };
        pages.set(id, page);
        schedulePage('map', signal, async () => {
            page.lease = budget?.reserve(PIXELS, 256 * 1024);
            if (budget && !page.lease) throw Error('Minimap deferred');
            const response = await fetch(url + 'radar-' + id + '.webp', {
                signal
            });
            if (!response.ok) throw Error('Missing minimap tile');
            const blob = await response.blob();
            signal.throwIfAborted();
            if (blob.size > 256 * 1024) throw Error('Oversized minimap tile');
            const image = await createImageBitmap(blob);
            if (
                signal.aborted ||
                image.width !== SIZE ||
                image.height !== SIZE
            ) {
                image.close();
                throw Error('Invalid or obsolete minimap tile');
            }
            page.image = image;
            page.lease?.ready();
        }).catch(() => {
            page.lease?.release();
            page.retry = performance.now() + 2000;
        });
    }

    return {
        /** @param {CanvasRenderingContext2D} ctx
         * @param {{width:number,depth:number,minX:number,minZ:number}} world
         * @param {number} x @param {number} z @param {number} radius */
        draw(ctx, world, x, z, radius) {
            if (closed) return;
            const { minX, minZ, width, depth } = world;
            const span = width / columns;
            // A 12 km radius plus 800 m of prefetch fits inside one Gulf
            // tile span. Never expand the cache if a future view exceeds it.
            const lead = radius + 800;
            if (lead >= span) {
                for (const [id, page] of pages) drop(id, page);
                firstVisible = Infinity;
                return;
            }
            const left = Math.max(0, Math.floor((x - minX - lead) / span));
            const right = Math.min(
                columns - 1,
                Math.floor((x - minX + lead) / span)
            );
            const top = Math.max(0, Math.floor((z - minZ - lead) / span));
            const bottom = Math.min(
                Math.ceil(depth / span) - 1,
                Math.floor((z - minZ + lead) / span)
            );
            for (const [id, page] of pages) {
                const i = id % columns,
                    j = Math.floor(id / columns);
                if (i < left || i > right || j < top || j > bottom)
                    drop(id, page);
            }
            const now = performance.now();
            let coverage = 1;
            for (let j = top; j <= bottom; j++) {
                for (let i = left; i <= right; i++) {
                    const id = j * columns + i;
                    const page = pages.get(id);
                    if (page?.image) continue;
                    // Skip corners outside the disc. An unavailable corner
                    // must not fade the whole chart when it cannot be seen.
                    const margin = Math.hypot(
                        Math.max(
                            0,
                            Math.abs(x - minX - (i + 0.5) * span) - span / 2
                        ),
                        Math.max(
                            0,
                            Math.abs(z - minZ - (j + 0.5) * span) - span / 2
                        )
                    );
                    if (margin >= lead) continue;
                    if (!page || now >= page.retry) request(id);
                    coverage = Math.min(coverage, (margin - radius) / 800);
                }
            }
            if (coverage <= 0 || !pages.size) {
                firstVisible = Infinity;
                return;
            }
            // Restore detail gradually even if a pending tile finished
            // loading halfway through the fade to the ground surface.
            firstVisible = Math.max(
                Math.min(now, firstVisible),
                now - coverage * 180
            );
            ctx.globalAlpha = Math.min(coverage, (now - firstVisible) / 180);
            const pad = (span * PAD) / EDGE;
            for (const [id, { image }] of pages) {
                if (!image) continue;
                ctx.drawImage(
                    image,
                    minX + (id % columns) * span - pad,
                    minZ + Math.floor(id / columns) * span - pad,
                    span + pad * 2,
                    span + pad * 2
                );
            }
            ctx.globalAlpha = 1;
        },
        dispose() {
            closed = true;
            for (const [id, page] of pages) drop(id, page);
        }
    };
}
