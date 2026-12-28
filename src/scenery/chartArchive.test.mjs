import { it, expect, afterEach } from 'vitest';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';
import { gunzipSync, gzipSync } from 'node:zlib';
import { openChart, saveChart } from '../../scripts/scenery/chartArchive.mjs';
import { readGeography, readRegions } from '../../scripts/scenery/regions.mjs';
import { packPath } from '../regions.js';

let root;
afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = undefined;
});

function fixture() {
    root = mkdtempSync(join(tmpdir(), 'chart-archive-'));
    const source = join(root, 'input');
    const folder = join(root, 'cache');
    mkdirSync(join(source, 'bundles'), { recursive: true });
    mkdirSync(join(source, 'elevation'));
    const files = {
        'region.gz': 'world',
        'bundles/s0-4-1.bin': 'surface',
        'elevation/1-0-0.bin': 'heights',
        'radar-12.webp': 'image'
    };
    for (const [name, data] of Object.entries(files))
        writeFileSync(join(source, name), data);
    saveChart(source, folder, 'sample');
    return { folder, files };
}

async function serve(chart, name) {
    const headers = {};
    const sink = new PassThrough();
    sink.setHeader = (key, v) => {
        headers[key] = v;
    };
    sink.writeHead = (status) => {
        headers.status = status;
        return sink;
    };
    chart.response(name, sink);
    return { headers, body: await text(sink) };
}

it('serves original chart bytes before production transforms', async () => {
    const { folder, files } = fixture();
    const out = join(root, 'out');
    const chart = openChart(folder, 'sample');
    chart.extract(out);
    for (const [name, expected] of Object.entries(files)) {
        const { headers, body } = await serve(chart, name);
        expect(body).toBe(expected);
        expect(chart.read(name).toString()).toBe(expected);
        expect(headers['Content-Length']).toBe(expected.length);
        expect(headers['Content-Type']).toBe(
            name.endsWith('webp') ? 'image/webp' : 'application/octet-stream'
        );
        expect(readFileSync(join(out, name), 'utf8')).toBe(expected);
    }
    expect((await serve(chart, 'missing.gz')).headers.status).toBe(404);
});

it('rejects stale inputs, invalid member names and damaged page data', () => {
    const { folder } = fixture();
    expect(() => openChart(folder, 'later')).toThrow('Stale chart');
    const path = join(folder, 'index.json.gz');
    const data = JSON.parse(gunzipSync(readFileSync(path)));
    data.parts[0].files[0][0] = '../escape.gz';
    writeFileSync(path, gzipSync(JSON.stringify(data)));
    expect(() => openChart(folder, 'sample')).toThrow('Invalid chart entry');
    writeFileSync(join(folder, 'pages-0.bin'), 'damaged');
    expect(() => openChart(folder, 'sample')).toThrow('Corrupt chart');
});

it('uses the Gulf chart version, departure and overview at the same origin', async () => {
    const gulf = readRegions().find((r) => r.id === 'gulf');
    const { data, elevation } = readGeography(gulf);
    const chart = openChart('data/gulf/cache', gulf.delivery.version);
    const spec = JSON.parse((await serve(chart, 'input.json')).body);
    expect(spec.grid).toEqual(gulf.grid);
    expect(spec.departure).toEqual(gulf.departure);
    expect(spec.icao).toBe('OMAM');
    expect(elevation.bounds).toEqual(data.bounds);
    expect(packPath(gulf)).toMatch(
        '/cities/' + gulf.delivery.version + '/gulf/'
    );
});
