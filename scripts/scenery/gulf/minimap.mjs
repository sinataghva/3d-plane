import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

// Use the same feature selection, projection, palette and two-pixel gutters
// as the 20× chart. Keep vector parsing and path rasterization off the flight
// thread, especially in dense cities. Empty desert cells still get a tile.
export function bakeMinimap(api, world, root, sizes, columns) {
    const resolution = columns * api.TILE_SIZE;
    const index = api.createDetailIndex(world, resolution);
    const palette = api.detailRegion(world);
    const { span } = index;
    const edge = api.TILE_SIZE + 4;
    const image = createCanvas(edge, edge);
    const ctx = image.getContext('2d');
    for (const f of world.data.features) index.add(f);
    for (let id = 0; id < columns * Math.ceil(world.depth / span); id++) {
        const name = 'm' + columns + '-' + id;
        if (sizes[name]) {
            const json = gunzipSync(readFileSync(root + name + '.gz'));
            for (const f of JSON.parse(json)) index.add(f, id);
        }
        const x = world.minX + (id % columns) * span;
        const z = world.minZ + Math.floor(id / columns) * span;
        ctx.fillStyle = palette.soil;
        ctx.fillRect(0, 0, edge, edge);
        for (const layer of index.buckets[id] ?? [])
            for (const f of layer)
                api.paintFeature(
                    ctx,
                    f,
                    resolution / world.width,
                    x,
                    z,
                    undefined,
                    palette
                );
        const bytes = image.toBuffer('image/webp', 98);
        if (bytes.length > 256 * 1024) throw Error('Oversize minimap tile');
        writeFileSync(root + 'radar-' + id + '.webp', bytes);
        delete index.buckets[id];
    }
}
