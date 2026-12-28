import { bakeMinimap } from './minimap.mjs';
import { sources } from './tiles.mjs';
import { terrainReader } from '../terrainPack.mjs';
import { writeDirectory } from '../featureDirectory.mjs';
import { publishPack } from '../delivery.mjs';
import { runnerImport } from 'vite';
import { createCanvas } from '@napi-rs/canvas';
import { argv, memoryUsage } from 'node:process';
import { log } from 'node:console';
import { Buffer } from 'node:buffer';
import { gzipSync } from 'node:zlib';
import {
    writeFileSync,
    readFileSync,
    copyFileSync,
    renameSync,
    existsSync
} from 'node:fs';

const base = argv[3] ?? 'note/adhafra',
    root = base + '/work/';
const source = sources(base);
const { index, region, input, grid, dem } = source;
if (index.waterOnly) throw Error('Missing feature layers');
const terrain = terrainReader(root, grid);
const { module: api } = await runnerImport('./scripts/scenery/citySources.js', {
    configFile: false
});
globalThis.document = { createElement: () => createCanvas(1, 1) };
const world = api.createGeography(
    globalThis.structuredClone(region),
    dem,
    input.departure,
    terrain
);
function save(name, bytes) {
    const data = gzipSync(bytes, { level: 3 });
    writeFileSync(root + name + '.gz', data);
    return data.length;
}
const stage = argv[2] ?? 'all';
for (const step of ['ground', 'map', 'buildings', 'package']) {
    if (stage !== 'all' && stage !== step) continue;
    const packBytes = {};
    function write(name, bytes) {
        if (name in packBytes) throw Error('Duplicate ' + name);
        packBytes[name] = Buffer.byteLength(bytes);
        return save(name, bytes);
    }
    log(step, new Date().toISOString(), world.spawn);
    if (step === 'package') {
        const [m, b] = ['map', 'buildings'].map((k) =>
            JSON.parse(readFileSync(base + '/' + k + '-packs.json', 'utf8'))
        );
        const sizes = { ...m.packBytes, ...b.packBytes };
        if (m.result.extra?.length) region.mapLevels = m.result.extra;
        if (region.mapLevels?.includes(32)) {
            region.radarColumns = 32;
            bakeMinimap(api, world, root, sizes, region.radarColumns);
        }
        const payload = {
            region,
            manifest: Object.keys(sizes),
            packBytes: sizes,
            life: {
                routes: [],
                services: [],
                source: region.credits,
                license: region.license
            },
            terrainSegments: world.terrainSegments,
            ...b.result
        };
        writeDirectory(payload, world, save);
        const json = JSON.stringify(payload);
        if (Buffer.byteLength(json) > 8 * 1024 ** 2)
            throw Error('Oversized startup');
        save('region', json);
        save('overview', JSON.stringify(dem));
        save('map', JSON.stringify(region));
        writeFileSync(root + 'input.json', JSON.stringify(input));
        copyFileSync(
            base + '/terrain/terrain-attribution.md',
            root + 'terrain-attribution.md'
        );
        writeFileSync(
            root + 'README.md',
            '# Al Dhafra · private development chart\n\n' +
                index.credit +
                '\n\n' +
                index.sources
                    .map((s) => s.url + ' · ' + s.timestamp + ' · ' + s.sha256)
                    .join('\n\n') +
                '\n\nSee terrain-attribution.md for elevation credits.\n'
        );
        const revision = publishPack(root, base + '/revisions', 'gulf');
        const target = base + '/pack';
        if (existsSync(target))
            renameSync(target, base + '/previous-' + Date.now());
        // Point the private server at the verified immutable revision.
        const { symlinkSync } = await import('node:fs');
        symlinkSync('revisions/' + revision.version + '/gulf', target, 'dir');
        const audit = {
            revision,
            bytes: Buffer.byteLength(json),
            files: Object.keys(sizes).length,
            counts: b.result.counts,
            source: index.counts,
            airport: region.features.length,
            spawn: world.spawn
        };
        writeFileSync(base + '/compiled.json', JSON.stringify(audit, null, 2));
        log(audit);
    } else {
        let result;
        if (step === 'buildings')
            result = await (
                await import('./build.mjs')
            ).build(api, world, source, root, write);
        if (step === 'map')
            result = await (
                await import('./map.mjs')
            ).mapLayers(world, source, write);
        if (step === 'ground')
            result = await (
                await import('./ground.mjs')
            ).surface(api, world, source, root);
        writeFileSync(
            base + '/' + step + '-packs.json',
            JSON.stringify({ result, packBytes })
        );
        log(
            step,
            Object.keys(packBytes).length,
            Math.round(memoryUsage().rss / 1048576),
            'MiB',
            new Date().toISOString()
        );
    }
}
