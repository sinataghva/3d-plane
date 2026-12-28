import {
    copyFileSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    renameSync,
    writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { MAX_MODEL_BYTES } from '../../src/assets/modelFormat.js';
import { productionPages } from './productionPages.mjs';

// The current liveries use the derived SVGs. Keep the references and old
// cannon recording in the repository along with all original source credits.
const sourceOnly = new Set([
    'textures/air-forces/french-air-force-original.svg',
    'textures/air-forces/french-air-force.png',
    'textures/golden-crown/iiaf-emblem.png',
    'textures/golden-crown/team-crest.png',
    'audio/gunfire.wav'
]);

export const compress = (bytes) => gzipSync(bytes, { level: 9 });

function writeModel(source, target) {
    const bytes = readFileSync(source);
    if (bytes.length > MAX_MODEL_BYTES)
        throw Error('Model exceeds runtime size limit: ' + source);
    writeFileSync(target + '.gz', compress(bytes));
}

export function publishPublic(source, target) {
    const paris = productionPages('paris-detail');
    function copy(dir) {
        mkdirSync(join(target, dir), { recursive: true });
        for (const entry of readdirSync(join(source, dir), {
            withFileTypes: true
        })) {
            const name = dir + entry.name;
            if (sourceOnly.has(name)) continue;
            const from = join(source, name),
                to = join(target, name);
            if (entry.isDirectory()) copy(name + '/');
            else if (name.endsWith('.glb')) writeModel(from, to);
            else if (name.startsWith('paris-detail/') && name.endsWith('.gz'))
                writeFileSync(
                    to,
                    paris(
                        name.slice('paris-detail/'.length),
                        readFileSync(from)
                    )
                );
            else copyFileSync(from, to);
        }
    }
    copy('');
}

export function publishRegion(id, folder, target, names) {
    const read = (name) => readFileSync(join(folder, name));
    const page = productionPages(id, read);
    mkdirSync(target, { recursive: true });
    for (const name of names) {
        if (name.endsWith('.glb')) {
            writeModel(join(folder, name), join(target, name));
            continue;
        }
        const bytes = page(name, read(name));
        if (bytes !== null) writeFileSync(join(target, name), bytes);
    }
}

export function publishChart(id, chart, target) {
    const page = productionPages(id, chart.read);
    chart.extract(target, (name, bytes) => {
        // Keep the address and decoded length stable. Uniform sea packets
        // can be smaller than a gzip header and should remain raw.
        if (name.startsWith('elevation/') && name.endsWith('.bin')) {
            const zipped = compress(bytes);
            return zipped.length < bytes.length ? zipped : bytes;
        }
        return page(name, bytes);
    });
}

// A .gz URL may be transparently decoded by a static host. Preserve the
// archive bytes for the map download, including on Vite's preview server.
export function publishMap(region, target) {
    const file = join(target, 'map.gz.bin');
    if (region.delivery?.terrain || region.provider === 'overture') {
        renameSync(join(target, 'map.gz'), file);
    } else {
        const source = join('data', region.id, region.sources.map);
        writeFileSync(file, compress(readFileSync(source)));
    }
}
