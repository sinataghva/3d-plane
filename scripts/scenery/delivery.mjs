// Package a complete validated scenery draft outside the application.
// A new revision is visible only after all of its files are complete.
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
    closeSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    openSync,
    readFileSync,
    readSync,
    readdirSync,
    renameSync,
    rmSync,
    statSync,
    writeFileSync,
    constants
} from 'node:fs';
import { join, resolve, dirname, sep } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import {
    BLOCK_BYTES,
    MEMBER_BYTES,
    HEADER_BYTES,
    checksum,
    headerChecksum,
    bundleEntry
} from '../../src/scenery/bundleFormat.js';

function* files(dir, prefix = '') {
    for (const entry of readdirSync(dir + prefix, { withFileTypes: true }).sort(
        (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    )) {
        const name = prefix + entry.name;
        if (entry.isDirectory()) yield* files(dir, name + '/');
        else if (entry.isFile()) yield name;
        else throw Error('Unsupported scenery entry ' + name);
    }
}

function digest(path, buffer) {
    const hash = createHash('sha256');
    const file = openSync(path, 'r');
    try {
        let n;
        while ((n = readSync(file, buffer)) > 0)
            hash.update(buffer.subarray(0, n));
    } finally {
        closeSync(file);
    }
    return hash.digest('hex');
}

function pack(source, output) {
    const blocks = new Map();
    const counts = { pages: 0, blocks: 0, overflow: 0, other: 0 };
    for (const name of files(source + sep)) {
        const entry = bundleEntry(name);
        if (entry) {
            if (!blocks.has(entry.key)) blocks.set(entry.key, new Map());
            const slots = blocks.get(entry.key);
            if (slots.has(entry.slot))
                throw Error('Duplicate scenery slot: ' + name);
            slots.set(entry.slot, name);
            counts.pages++;
        } else {
            if (name.startsWith('bundles/'))
                throw Error('Expected unbundled scenery input');
            mkdirSync(dirname(join(output, name)), { recursive: true });
            // On clone-capable filesystems only changed data requires new disk.
            copyFileSync(
                join(source, name),
                join(output, name),
                constants.COPYFILE_FICLONE
            );
            counts.other++;
        }
    }
    mkdirSync(join(output, 'bundles'));
    for (const [key, slots] of blocks) {
        const header = Buffer.alloc(HEADER_BYTES);
        const parts = [header];
        let size = HEADER_BYTES;
        for (const [slot, name] of [...slots].sort(([a], [b]) => a - b)) {
            const path = join(source, name);
            const length = statSync(path).size;
            if (!length || length > MEMBER_BYTES)
                throw Error('Split oversized or empty member: ' + name);
            const bytes = readFileSync(path);
            const fits = size + length <= BLOCK_BYTES;
            header.writeInt32LE(fits ? length : -length, slot * 8);
            header.writeUInt32LE(checksum(bytes), slot * 8 + 4);
            if (fits) {
                size += length;
                parts.push(bytes);
            } else {
                writeFileSync(join(output, 'bundles', name + '.bin'), bytes);
                counts.overflow++;
            }
        }
        header.writeUInt32LE(headerChecksum(key, header), 32);
        writeFileSync(join(output, key), Buffer.concat(parts));
        counts.blocks++;
    }
    return counts;
}

export function publishPack(directory, outputRoot, id) {
    const source = resolve(directory),
        base = resolve(outputRoot);
    if (
        !/^[a-z0-9][a-z0-9_-]*$/i.test(id) ||
        base === source ||
        base.startsWith(source + sep)
    )
        throw Error('Invalid scenery destination');
    mkdirSync(base, { recursive: true });
    const buffer = Buffer.alloc(65536);
    function revision() {
        const hash = createHash('sha256').update('bundle-v1.1\n');
        for (const name of files(source + sep)) {
            hash.update(
                JSON.stringify([name, digest(join(source, name), buffer)])
            );
        }
        return hash.digest('hex');
    }
    const version = revision();
    const root = join(base, version, id);
    if (existsSync(root)) return { version, root, reused: true };
    const temp = mkdtempSync(join(base, '.packing-'));
    try {
        const counts = pack(source, temp);
        if (version !== revision())
            throw Error('Scenery changed during publication');
        mkdirSync(dirname(root), { recursive: true });
        renameSync(temp, root);
        return { version, root, reused: false, ...counts };
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}

if (
    process.argv[1] &&
    pathToFileURL(process.argv[1]).href === import.meta.url
) {
    const [source, base, id] = process.argv.slice(2);
    if (!source || !base || !id)
        throw Error('Expected <pack> <output> <region-id>');
    process.stdout.write(JSON.stringify(publishPack(source, base, id)) + '\n');
}
