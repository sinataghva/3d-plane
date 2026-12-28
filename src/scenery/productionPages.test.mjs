import { it, expect } from 'vitest';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { crc32, gunzipSync, gzipSync } from 'node:zlib';
import { productionPages } from '../../scripts/scenery/productionPages.mjs';
import { openChart } from '../../scripts/scenery/chartArchive.mjs';
import { bundleEntry, checksum, decodeBlock } from './bundleFormat.js';

const json = (value) => gzipSync(JSON.stringify(value));
const parse = (data) => JSON.parse(gunzipSync(data));

it('rebuilds nested contact records including encoded size, decoded size and CRC', () => {
    const files = {};
    let raw = Buffer.from('small contact fixture'.repeat(1000));
    const leaf = raw;
    let size;
    const names = [
        'contact-0,0.gz',
        'contact-sector-0,0.gz',
        'contact-branch-1-0,0.gz'
    ];
    for (const name of names) {
        const bytes = (files[name] = gzipSync(raw, { level: 1 }));
        size = [
            raw.length,
            bytes.length,
            crc32(raw),
            name === names[0] ? 200 : 0
        ];
        raw = Buffer.from(JSON.stringify({ '0,0': size }));
    }
    files['region.gz'] = json({
        region: {},
        collisionIndex: { format: 2, levels: 1, branches: { '0,0': size } }
    });
    const reader = (name) => files[name];
    const emit = productionPages('fixture', reader);
    expect(emit('collision.gz', files[names[0]])).toBeNull();
    size = parse(emit('region.gz')).collisionIndex.branches['0,0'];
    for (const name of names.toReversed()) {
        const bytes = emit(name, files[name]);
        const data = gunzipSync(bytes);
        expect(size).toEqual([
            data.length,
            bytes.length,
            crc32(data),
            name === names[0] ? 200 : 0
        ]);
        if (name === names[0]) {
            expect(data.equals(leaf)).toBe(true);
            expect(bytes.length).toBeLessThan(files[name].length);
        } else size = JSON.parse(data)['0,0'];
    }
    files[names[0]] = json('modified');
    expect(() => productionPages('fixture', reader)).toThrow(
        'Invalid source contact'
    );
});

it('prunes only verified map levels and keeps geographic page lengths correct', () => {
    const entries = { 'm8-1': 0, 'r16-1': 0, 'm32-1': 0 };
    const node = { key: 'geo-sector-0', items: entries };
    const directory = {
        version: 1,
        mapWidth: 8192,
        map: [{ key: node.key, bytes: JSON.stringify(node).length }]
    };
    const payload = {
        region: {},
        directory,
        manifest: Object.keys(entries),
        packBytes: entries
    };
    const read = (name) => json(name === 'region.gz' ? payload : node);
    const emit = productionPages('luxeuil', read);
    const region = parse(emit('region.gz'));
    expect(region.manifest).toEqual(['m8-1', 'r16-1']);
    expect(region.packBytes).toEqual({ 'm8-1': 0, 'r16-1': 0 });
    const sector = gunzipSync(emit('geo-sector-0.gz'));
    expect(sector.length).toBe(region.directory.map[0].bytes);
    expect(JSON.parse(sector).items).toEqual(region.packBytes);
    expect(emit('m32-1.gz', json(1))).toBeNull();
    for (const name of ['collision.gz', 'r16-1.gz', 'm8-1.gz'])
        expect(parse(emit(name, json(1)))).toBe(1);
    directory.mapWidth = 16384;
    const future = productionPages('luxeuil', read);
    expect(parse(future('m32-1.gz', json(1)))).toBe(1);
});

it('retains the original Gulf tile bytes after inflation, including external slots', () => {
    const cache = 'data/gulf/cache';
    const { parts, version } = parse(readFileSync(cache + '/index.json.gz'));
    const external = parts
        .flatMap((part) => part.files)
        .find(([name]) => name.endsWith('.gz.bin'))[0];
    const { key, slot } = bundleEntry(external.slice('bundles/'.length, -4));
    const archive = openChart(cache, version);
    const input = archive.read(key);
    const emit = productionPages('gulf', () => json({ region: {} }));
    const result = emit(key, input);
    const before = decodeBlock(key, input),
        after = decodeBlock(key, result);
    const overflow = archive.read(external);
    expect(emit(external, overflow)).toBe(overflow);
    expect(after[slot]).toEqual({
        length: -overflow.length,
        hash: checksum(overflow)
    });
    expect(result.length).toBeLessThanOrEqual(input.length);
    for (const [i, page] of before.entries()) {
        if (!page.bytes) expect(after[i]).toEqual(page);
        else
            expect(
                gunzipSync(after[i].bytes).equals(gunzipSync(page.bytes))
            ).toBe(true);
    }
});
