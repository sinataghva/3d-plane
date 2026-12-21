/** The offline pyramid shares the projection and width of the regional map.
 * Each consumer retains only a bounded set of decoded local images.
 * @param {{minX:number,minZ:number,width:number,depth:number,data:{airfield?:string}}} world */
export function parisCartography(world) {
    if (!world.data.airfield?.includes('LFPB')) return null;
    /** @type {Map<string, HTMLImageElement>} */
    const cache = new Map();
    const decoding = new WeakSet();
    return {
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
                images.some(
                    ({ image }) => !image.complete || decoding.has(image)
                )
            )
                return false;
            for (const { image, x, y } of images)
                if (image.naturalWidth) ctx.drawImage(image, x, y, size, size);
            return true;
        }
    };
}
