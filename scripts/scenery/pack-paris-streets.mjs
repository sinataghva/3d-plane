import process from 'node:process';
import { Buffer } from 'node:buffer';
import fs from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
    module: { roadRibbon, clipToTerrain, createRenderedHeight }
} = await runnerImport('./src/scenery/groundDetail.js');
const {
    module: { createGeography }
} = await runnerImport('./src/scenery/geography.js');
const read = async (name) =>
    JSON.parse(await fs.readFile('data/paris/' + name, 'utf8'));
const data = await read('map.json');
data.airfield = 'LFPB';
const world = createGeography(data, await read('elevation.json'), {
    icao: 'LFPB',
    runwayRef: '03/21',
    reverse: true
});
const height = createRenderedHeight(world);
const source = process.argv[2],
    output = 'public/paris-detail/streets';
await fs.mkdir(output, { recursive: true });
const available = [];
for (const key of (await fs.readdir(source)).sort()) {
    const [tx, tz] = key.split('-').map(Number);
    const sx = world.width / 32,
        sz = world.depth / 32;
    const x0 = world.minX + tx * sx,
        z0 = world.minZ + tz * sz;
    const ox = Math.round(x0),
        oz = Math.round(z0);
    const vertices = [],
        cells = Array.from({ length: 16 }, () => []),
        lookup = new Map();
    function vertex(x, z, style) {
        const dx = Math.round((x - ox) * 10),
            dz = Math.round((z - oz) * 10);
        const id = (style * 32768 + dz) * 32768 + dx;
        if (lookup.has(id)) return lookup.get(id);
        const index = vertices.length / 4;
        lookup.set(id, index);
        vertices.push(
            dx,
            Math.round(height(ox + dx / 10, oz + dz / 10) * 50),
            dz,
            style
        );
        return index;
    }
    function add(polygon, style) {
        const points = clipToTerrain(polygon, world);
        for (let i = 0; i < points.length; i += 3) {
            const [a, b, c] = points.slice(i, i + 3);
            const x = (a[0] + b[0] + c[0]) / 3,
                z = (a[1] + b[1] + c[1]) / 3;
            if (x < x0 || x >= x0 + sx || z < z0 || z >= z0 + sz) continue;
            const cross =
                (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
            if (Math.abs(cross) < 0.01) continue;
            const ia = vertex(...a, style),
                ib = vertex(...b, style),
                ic = vertex(...c, style);
            const cell =
                Math.floor(((z - z0) * 4) / sz) * 4 +
                Math.floor(((x - x0) * 4) / sx);
            if (ia !== ib && ib !== ic && ia !== ic)
                cells[cell].push(ia, cross > 0 ? ic : ib, cross > 0 ? ib : ic);
        }
    }
    for (const row of (await fs.readFile(source + '/' + key, 'utf8'))
        .trimEnd()
        .split('\n')) {
        const [style, width, points] = JSON.parse(row);
        const strips = roadRibbon(points, width);
        for (const { corners } of strips) add(corners, style);
        // Only the outward half of an end cap adds coverage at a way junction.
        if (
            strips.length &&
            (points[0][0] !== points.at(-1)[0] ||
                points[0][1] !== points.at(-1)[1])
        ) {
            for (const [a, b] of [
                [strips[0].a, strips[0].b],
                [strips.at(-1).b, strips.at(-1).a]
            ]) {
                const end = Math.atan2(a[1] - b[1], a[0] - b[0]);
                add(
                    Array.from({ length: 4 }, (_, i) => {
                        const angle = end - Math.PI / 2 + (i * Math.PI) / 3;
                        return [
                            a[0] + width * 0.5 * Math.cos(angle),
                            a[1] + width * 0.5 * Math.sin(angle)
                        ];
                    }),
                    style
                );
            }
        }
    }
    const indices = cells.flat();
    if (!indices.length) continue;
    const count = vertices.length / 4;
    const faces =
        count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const bytes = Buffer.concat([
        Buffer.from(
            Uint32Array.of(count, ...cells.map((c) => c.length)).buffer
        ),
        Buffer.from(new Int16Array(vertices).buffer),
        Buffer.from(faces.buffer)
    ]);
    await fs.writeFile(
        output + '/' + key + '.gz',
        gzipSync(bytes, { level: 8 })
    );
    available.push(key);
}
await fs.writeFile(output + '/index.json', JSON.stringify(available));
