// The immutable delivery pack has many small files. Keep them byte-for-byte
// in a few bounded source archives. Development reads one slice per request.
// Static builds restore the original URLs so hosts need no Range support.
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
    closeSync,
    createReadStream,
    mkdirSync,
    openSync,
    readdirSync,
    readFileSync,
    readSync,
    writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const MAX = 32 * 1024 ** 2;
const digest = (data) => createHash('sha256').update(data).digest('hex');
const valid = (name) =>
    /^(?:(?:elevation|bundles)\/)?[\w,.-]+\.(?:json|webp|gz|bin|md)$/.test(
        name
    );
const part = (folder, i) => join(folder, 'pages-' + i + '.bin');

export function saveChart(source, folder, version) {
    mkdirSync(folder, { recursive: true });
    const names = readdirSync(source, { recursive: true }).sort();
    const parts = [];
    const buffer = Buffer.allocUnsafe(MAX);
    let offset = 0,
        files = [];
    function flush() {
        if (!offset) return;
        const data = buffer.subarray(0, offset);
        writeFileSync(part(folder, parts.length), data);
        parts.push({ sha256: digest(data), files });
        offset = 0;
        files = [];
    }
    for (const name of names) {
        if (name === 'elevation' || name === 'bundles') continue;
        if (!valid(name)) throw Error('Unexpected chart entry: ' + name);
        const data = readFileSync(join(source, name));
        if (!data.length || data.length > MAX)
            throw Error('Invalid chart size: ' + name);
        if (offset + data.length > MAX) flush();
        data.copy(buffer, offset);
        files.push([name, data.length]);
        offset += data.length;
    }
    flush();
    writeFileSync(
        join(folder, 'index.json.gz'),
        gzipSync(JSON.stringify({ version, parts }), { level: 9 })
    );
}

export function openChart(folder, version) {
    const index = JSON.parse(
        gunzipSync(readFileSync(join(folder, 'index.json.gz')))
    );
    if (index.version !== version) throw Error('Stale chart archive');
    const pages = new Map();
    for (const [i, { files, sha256 }] of index.parts.entries()) {
        const path = part(folder, i);
        const data = readFileSync(path);
        if (data.length > MAX || digest(data) !== sha256)
            throw Error('Corrupt chart archive: ' + path);
        let start = 0;
        for (const [name, size] of files) {
            if (
                !valid(name) ||
                pages.has(name) ||
                !Number.isSafeInteger(size) ||
                size <= 0
            )
                throw Error('Invalid chart entry: ' + name);
            pages.set(name, { path, start, end: start + size - 1 });
            start += size;
        }
        if (start !== data.length)
            throw Error('Incomplete chart archive: ' + path);
    }
    return {
        // The build reads sparse index dependencies before the sequential
        // extraction pass. Never load a whole archive part for one lookup.
        read(name) {
            const entry = pages.get(name);
            if (!entry) throw Error('Missing chart member: ' + name);
            const { path, start, end } = entry;
            const result = Buffer.allocUnsafe(end - start + 1);
            const fd = openSync(path, 'r');
            try {
                let offset = 0;
                while (offset < result.length) {
                    const n = readSync(
                        fd,
                        result,
                        offset,
                        result.length - offset,
                        start + offset
                    );
                    if (!n) throw Error('Truncated chart member: ' + name);
                    offset += n;
                }
                return result;
            } finally {
                closeSync(fd);
            }
        },
        response(name, res) {
            const entry = pages.get(name);
            if (!entry) return res.writeHead(404).end();
            const { path, start, end } = entry;
            res.setHeader('Content-Length', end - start + 1);
            res.setHeader(
                'Content-Type',
                name.endsWith('.webp')
                    ? 'image/webp'
                    : name.endsWith('.json')
                      ? 'application/json'
                      : name.endsWith('.md')
                        ? 'text/plain; charset=utf-8'
                        : 'application/octet-stream'
            );
            const stream = createReadStream(path, { start, end });
            res.once('close', () => stream.destroy());
            stream.on('error', () => res.destroy()).pipe(res);
        },
        extract(target, transform = (_, data) => data) {
            for (const dir of ['bundles', 'elevation'])
                mkdirSync(join(target, dir), { recursive: true });
            let active, bytes;
            for (const [name, { path, start, end }] of pages) {
                if (path !== active) {
                    active = path;
                    bytes = readFileSync(path);
                }
                const data = transform(name, bytes.subarray(start, end + 1));
                if (data !== null) writeFileSync(join(target, name), data);
            }
        }
    };
}
