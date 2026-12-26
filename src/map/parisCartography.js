import { schedulePage } from '../scenery/pageScheduler.js';
/** The offline pyramid shares the projection and width of the regional map.
 * Each consumer retains only a bounded set of decoded local images.
 * @param {{minX:number,minZ:number,width:number,depth:number,data:{airfield?:string}}} world @param {boolean} [flight] */
export function parisCartography(world, flight = false) {
    if (!world.data.airfield?.includes('LFPB')) return null;
    /** @type {Map<string, HTMLImageElement>} */
    const cache = new Map();
    const decoding = new WeakSet();
    // An HTML image can be decoded again when the staging canvas is
    // copied to the WebGPU atlas. Resolve the pixels asynchronously first.
    const useBitmaps = typeof createImageBitmap === 'function';
    /** @type {Map<string,ImageBitmap>} */
    const bitmaps = new Map();
    /** @type {Map<string,AbortController>} */
    const active = new Map();
    const retry = new Map();
    /** @param {string} key */
    function bitmap(key) {
        const ready = bitmaps.get(key);
        if (ready) {
            bitmaps.delete(key);
            bitmaps.set(key, ready);
            return ready;
        }
        if (
            active.size >= 3 ||
            active.has(key) ||
            performance.now() < (retry.get(key) ?? 0)
        )
            return;
        const controller = new AbortController();
        const { signal } = controller;
        active.set(key, controller);
        schedulePage(flight ? 'detail' : 'map', signal, async () => {
            const r = await fetch(
                import.meta.env.BASE_URL + 'paris-detail/' + key + '.webp',
                { signal }
            );
            if (!r.ok) throw Error('Unavailable ground sheet');
            return r.blob();
        })
            .then((blob) => createImageBitmap(blob))
            .then((image) => {
                if (signal.aborted) return image.close();
                retry.delete(key);
                const first = bitmaps.keys().next().value;
                if (bitmaps.size >= (flight ? 8 : 18) && first !== undefined) {
                    bitmaps.get(first)?.close();
                    bitmaps.delete(first);
                }
                bitmaps.set(key, image);
            })
            .catch(() => {
                if (signal.aborted) return;
                if (retry.size >= 16) retry.delete(retry.keys().next().value);
                retry.set(key, performance.now() + 2000);
            })
            .finally(() => {
                if (active.get(key) === controller) active.delete(key);
            });
    }
    return {
        dispose() {
            for (const controller of active.values()) controller.abort();
            for (const image of bitmaps.values()) image.close();
            active.clear();
            bitmaps.clear();
            retry.clear();
            cache.clear();
        },
        /** Paint the portion of the pyramid under a canvas, including its gutter.
         * False defers publication until all intersecting sheets have decoded.
         * @param {CanvasRenderingContext2D} ctx @param {number} resolution
         * @param {number} minX @param {number} minZ @param {number} columns */
        draw(ctx, resolution, minX, minZ, columns) {
            const span = world.width / columns,
                scale = resolution / world.width;
            const x0 = (minX - world.minX) * scale - 2;
            const z0 = (minZ - world.minZ) * scale - 2;
            const size = span * scale;
            const images = [];
            let waiting = false;
            for (
                let z = Math.max(0, Math.floor(z0 / size));
                z <=
                Math.min(
                    Math.ceil(world.depth / span) - 1,
                    Math.floor((z0 + ctx.canvas.height - 0.001) / size)
                );
                z++
            ) {
                for (
                    let x = Math.max(0, Math.floor(x0 / size));
                    x <=
                    Math.min(
                        columns - 1,
                        Math.floor((x0 + ctx.canvas.width - 0.001) / size)
                    );
                    x++
                ) {
                    const key = columns + '-' + x + '-' + z;
                    if (useBitmaps) {
                        const image = bitmap(key);
                        if (!image) waiting = true;
                        else
                            images.push({
                                image,
                                x: x * size - x0,
                                y: z * size - z0
                            });
                        continue;
                    }
                    let image = cache.get(key);
                    if (!image) {
                        image = new Image();
                        image.src =
                            import.meta.env.BASE_URL +
                            'paris-detail/' +
                            key +
                            '.webp';
                        // A completed request can still block the frame on the
                        // first drawImage. Wait for decoding before publication.
                        if (image.decode) {
                            decoding.add(image);
                            const pending = image;
                            const finish = () => decoding.delete(pending);
                            image.decode().then(finish, finish);
                        }
                    }
                    cache.delete(key);
                    cache.set(key, image);
                    images.push({ image, x: x * size - x0, y: z * size - z0 });
                }
            }
            while (cache.size > 18)
                cache.delete(cache.keys().next().value ?? '');
            if (
                waiting ||
                (!useBitmaps &&
                    images.some(
                        ({ image }) =>
                            'complete' in image &&
                            (!image.complete || decoding.has(image))
                    ))
            )
                return false;
            for (const { image, x, y } of images)
                if (!('naturalWidth' in image) || image.naturalWidth)
                    ctx.drawImage(image, x, y, size, size);
            return true;
        }
    };
}
