import { Buffer } from 'node:buffer';
import { crc32, gunzipSync, gzipSync } from 'node:zlib';
import {
    HEADER_BYTES,
    checksum,
    decodeBlock,
    headerChecksum
} from '../../src/scenery/bundleFormat.js';
import { checkDirectory } from '../../src/scenery/contactFormat.js';

const compress = (raw) => gzipSync(raw, { level: 9 });
const encode = (value) => Buffer.from(JSON.stringify(value));

function repack(bytes, raw = gunzipSync(bytes)) {
    const smaller = compress(raw);
    return smaller.length < bytes.length ? smaller : bytes;
}

// Keep the 2×2 grouping, offsets by slot and separate overflow URLs. Negative
// entries already describe the external bytes, which pass through unchanged.
function roads(name, bytes) {
    const slots = decodeBlock(name, bytes);
    const header = Buffer.from(bytes.subarray(0, HEADER_BYTES));
    const parts = [header];
    for (const [i, slot] of slots.entries()) {
        if (!slot.bytes) continue;
        const data = repack(slot.bytes);
        header.writeInt32LE(data.length, i * 8);
        header.writeUInt32LE(checksum(data), i * 8 + 4);
        parts.push(data);
    }
    header.writeUInt32LE(headerChecksum(name, header), HEADER_BYTES - 4);
    return Buffer.concat(parts);
}

// The contact tree records both compressed and decoded lengths. Rewrite
// parents bottom-up, retaining the primary/local split of every leaf.
function contacts(index, read, output) {
    // Limit temporary storage even when the source chart grows. Uncached
    // leaves will be compressed again with the same settings on emission.
    let remaining = 24 * 1024 ** 2;
    function update(rows, level) {
        const prefix =
            level > 0 ? 'branch-' + level + '-' : level === 0 ? 'sector-' : '';
        for (const [key, sizes] of Object.entries(checkDirectory(rows))) {
            const name = 'contact-' + prefix + key + '.gz';
            const original = read(name);
            let raw = gunzipSync(original);
            if (
                raw.length !== sizes[0] ||
                original.length !== sizes[1] ||
                crc32(raw) !== sizes[2]
            )
                throw Error('Invalid source contact page: ' + name);
            if (level >= 0) {
                const children = JSON.parse(raw);
                update(children, level - 1);
                raw = encode(children);
                sizes[0] = raw.length;
                sizes[2] = crc32(raw);
            }
            const data = level < 0 ? repack(original, raw) : compress(raw);
            sizes[1] = data.length;
            if (level >= 0 || data.length <= remaining) {
                output.set(name, data);
                remaining -= data.length;
            }
        }
    }
    update(
        index.pages ?? index.sectors ?? index.branches,
        index.pages ? -1 : (index.levels ?? 0)
    );
}

// Limit pruning to verified region layouts. mapZoomSettings selects the
// three vector levels strictly above 4×, 8× and 12×. For the ground, keep
// both the metric grid and the WebGL grid (16 columns on temperate maps).
function unusedLayers(id, { region, directory }) {
    if (!region.mapLevels && directory?.version === 1) {
        const width = directory.mapWidth;
        if (id === 'saint-cyr' && width === 4096)
            return ['m8', 'm16', 'm32', 'r32'];
        if (id === 'luxeuil' && width === 8192) return ['m16', 'm32', 'r32'];
        if (id === 'tehran' && width === 16384 && region.landscape === 'arid')
            return ['r16'];
    }
    return [];
}

function prune(payload, omit, read, output) {
    function filter(entries) {
        for (const name of Object.keys(entries))
            if (omit(name)) delete entries[name];
    }
    function visit(rows) {
        for (const row of rows) {
            if (row.entries) {
                filter(row.entries);
                continue;
            }
            if (!/^geo-(branch|sector)-\d+$/.test(row.key))
                throw Error('Unexpected map directory key');
            const name = row.key + '.gz';
            const node = JSON.parse(gunzipSync(read(name)));
            if (row.key.startsWith('geo-branch-')) visit(node.items);
            else filter(node.items);
            const raw = encode(node);
            row.bytes = raw.length;
            output.set(name, compress(raw));
        }
    }
    payload.manifest = payload.manifest.filter((name) => !omit(name));
    filter(payload.packBytes);
    visit(payload.directory.map ?? []);
}

// Build a single region at a time. Never modify the input cache or the
// development response. All non-indexed gzip payloads inflate identically.
export function productionPages(id, read) {
    const output = new Map();
    const unused = new Set();
    function omit(name) {
        return unused.has(name.split('-', 1)[0]);
    }
    if (id !== 'paris-detail' && id !== '@shared') {
        const payload = JSON.parse(gunzipSync(read('region.gz')));
        if (payload.collisionIndex) {
            contacts(payload.collisionIndex, read, output);
            output.set('collision.gz', null);
        }
        for (const layer of unusedLayers(id, payload)) unused.add(layer);
        if (unused.size) prune(payload, omit, read, output);
        output.set('region.gz', compress(encode(payload)));
    }
    return (name, bytes) => {
        if (output.has(name)) return output.get(name);
        if (unused.size && omit(name)) return null;
        if (/^bundles\/r\d+-\d+-\d+\.bin$/.test(name))
            return roads(name, bytes);
        return name.endsWith('.gz') ? repack(bytes) : bytes;
    };
}
