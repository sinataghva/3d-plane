import { strict as assert } from 'node:assert';
import {
    packBuilding,
    unpackBuilding
} from '../../src/scenery/compactBuilding.js';
import { assembleTehran, layers, tehranSurface } from './tehranLayers.mjs';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mobileAircraft } from './mobile-aircraft.mjs';

import { bakeRural } from './rural.mjs';
const version = process.argv[2];
const path = 'node_modules/.cache/open-skies/' + version + '/';
if (
    existsSync(path + 'version') &&
    readFileSync(path + 'version', 'utf8') === version
)
    process.exit(0);
mkdirSync(path, { recursive: true });
const { module: api } = await runnerImport('./scripts/scenery/citySources.js', {
    configFile: false
});
globalThis.document = { createElement: () => createCanvas(1, 1) };
for (const city of ['paris', 'tehran']) await generate(city);
bakeRural(api, path);
await mobileAircraft(path);
writeFileSync(path + 'version', version);

// Keep the horizontal collision test independent of the network. Coordinates
// are decimetres relative to the 250 m cell, matching the source precision.
// The height includes the same terrain foundation used by the renderer.
function collisionCells(world, buildings) {
    const cells = new Map();
    for (const f of buildings) {
        if (!api.isSurfaceFeature(f)) continue;
        const xs = f.points.map((p) => p[0]),
            zs = f.points.map((p) => p[1]);
        const top = new Int16Array(
            new Float64Array([api.buildingBase(f, world) + (f.height || 8)])
                .buffer
        );
        for (
            let x = Math.floor(Math.min(...xs) / 250);
            x <= Math.floor(Math.max(...xs) / 250);
            x++
        )
            for (
                let z = Math.floor(Math.min(...zs) / 250);
                z <= Math.floor(Math.max(...zs) / 250);
                z++
            ) {
                const key = x + ',' + z;
                if (!cells.has(key)) cells.set(key, []);
                const out = cells.get(key);
                out.push(...top, 1 + f.holes.length);
                for (const ring of [f.points, ...f.holes]) {
                    const count =
                        world.data.airfield?.includes('OIII') &&
                        ring[0][0] === ring.at(-1)[0] &&
                        ring[0][1] === ring.at(-1)[1]
                            ? ring.length - 1
                            : ring.length;
                    out.push(count);
                    for (let k = 0; k < count; k++) {
                        const [u, v] = ring[k];
                        const a = Math.round(u * 10) - x * 2500,
                            b = Math.round(v * 10) - z * 2500;
                        if (
                            Math.abs(a) > 32767 ||
                            Math.abs(b) > 32767 ||
                            Math.abs(u * 10 - Math.round(u * 10)) > 1e-5 ||
                            Math.abs(v * 10 - Math.round(v * 10)) > 1e-5
                        )
                            throw Error('Collision precision ' + f.id);
                        out.push(a, b);
                    }
                }
            }
    }
    const chunks = [];
    for (const [key, values] of cells) {
        chunks.push(
            Buffer.from(
                Int16Array.from([
                    ...key.split(',').map(Number),
                    values.length & 65535,
                    values.length >> 16
                ]).buffer
            ),
            Buffer.from(Int16Array.from(values).buffer)
        );
    }
    return Buffer.concat(chunks);
}

async function generate(city) {
    const paris = city === 'paris',
        root = path + city + '/';
    mkdirSync(root, { recursive: true });
    const read = (file) =>
        JSON.parse(readFileSync('data/' + city + '/' + file + '.json'));
    const data = read('map'),
        life = read('life');
    data.airfield = paris ? 'Le Bourget · LFPB' : 'Mehrabad · OIII';
    data.regionalSites = true;
    if (paris) {
        data.centralSeine = read('seine');
        data.fabric = await loadImage('data/paris/fabric.png');
    } else {
        assembleTehran(data, life);
        api.prepareRegion(data, life);
    }
    const elevation = read(
        !paris && layers.has('terrain') ? 'relief' : 'elevation'
    );
    if (!paris) {
        writeFileSync(
            root + 'elevation.gz',
            gzipSync(JSON.stringify(elevation))
        );
        writeFileSync(
            root + 'map.gz',
            gzipSync(
                JSON.stringify({
                    ...data,
                    license: 'ODbL-1.0',
                    credits:
                        '© OpenStreetMap contributors, Overture Maps Foundation 2026-11-18.0, Microsoft. Roof tints © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. CC BY 4.0.'
                }),
                { level: 4 }
            )
        );
    }
    // Keep an unmodified set of runway and crossing features for the runtime
    // geography constructor. Its joining and height corrections run only once.
    const raw = data.features.map((f) => ({ ...f }));
    const world = api.createGeography(
        data,
        elevation,
        paris
            ? { icao: 'LFPB', runwayRef: '03/21', reverse: true }
            : { icao: 'OIII', runwayRef: '11R/29L' }
    );
    // Include roads passing UNDER elevated spans, even without a shared
    // vertex. They constrain the bridge deck and its approach grades.
    const persistent = new Set(world.replacedLandmarks);
    const structures = api.getRoadStructures(world, persistent);
    const features = world.data.features;
    const tint = paris ? undefined : await tehranSurface();
    for (const size of [2048, 3072, 4096]) {
        const sheet = api.createGeographicCanvas(
            world,
            size,
            size === 2048,
            undefined,
            tint
        );
        writeFileSync(root + size + '.webp', sheet.toBuffer('image/webp', 95));
        sheet.width = sheet.height = 1;
    }
    for (const f of api.azadiLayout(world)?.paths || []) persistent.add(f.id);
    // Keep connections used to resolve bridge slopes, tunnel mouths and decks.
    const nodes = new Set();
    for (const f of structures.roads)
        if (
            f.bridge ||
            f.covered ||
            f.tunnel ||
            api.isStructuredBridge(f) ||
            structures.approaches.has(f.id)
        ) {
            persistent.add(f.id);
            for (const p of f.points) nodes.add(p.join(','));
        }
    for (const f of structures.roads)
        if (f.points.some((p) => nodes.has(p.join(',')))) persistent.add(f.id);
    const packs = new Map();
    function pack(layer, x, z) {
        const id = layer + Math.floor(x / 2000) + ',' + Math.floor(z / 2000);
        if (!packs.has(id)) packs.set(id, {});
        return packs.get(id);
    }
    const skyline = new Set(),
        boundaries = features.filter((f) => f.kind === 'airfield');
    const remote = [],
        buildings = [];
    for (const f of features) {
        if (persistent.has(f.id)) continue;
        if (f.kind === 'building' && f.points.length >= 4) {
            const ring = f.points.slice(0, -1);
            const x = ring.reduce((s, p) => s + p[0], 0) / ring.length,
                z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
            const key = Math.floor(x / 360) + ',' + Math.floor(z / 360);
            if (
                !skyline.has(key) ||
                f.aeroway ||
                f.palace ||
                f.height >= 52 ||
                api.airfieldBuilding(f, boundaries) ||
                api.isBoat(f, world.quays) ||
                Math.hypot(x - world.spawn.x, z - world.spawn.z) <
                    (paris ? 1100 : 2000)
            ) {
                skyline.add(key);
                continue;
            }
            const batch = Math.floor(x / 500) + ',' + Math.floor(z / 500);
            (pack('b', x, z)[batch] ??= []).push(paris ? f : packBuilding(f));
            buildings.push(f);
        } else if (
            f.kind === 'road' &&
            f.line &&
            !f.bridge &&
            !f.tunnel &&
            !f.covered &&
            !world.quays?.replaced.has(f.id)
        ) {
            if (api.isSurfaceFeature(f)) {
                const foot = ['footway', 'path', 'steps', 'cycleway'].includes(
                    f.class
                );
                if (!foot || (!paris && f.class !== 'steps')) {
                    api.indexRibbon(
                        {
                            points: f.points,
                            width: f.width || 5,
                            kind: foot ? 'path' : 'road'
                        },
                        500,
                        (i, j, t) => {
                            const cell = (pack('s', i * 500, j * 500)[
                                i + ',' + j
                            ] ??= {});
                            (cell.ribbons ??= []).push([
                                t.ribbon,
                                Array.from(t.spans)
                            ]);
                        }
                    );
                }
            }
        } else if (
            !paris ||
            !['forest', 'field', 'urban', 'grass'].includes(f.kind)
        )
            continue;
        remote.push(f);
    }
    for (const j of api.roadJunctions(features)) {
        for (
            let x = Math.floor((j.x - j.radius) / 500);
            x <= Math.floor((j.x + j.radius) / 500);
            x++
        )
            for (
                let z = Math.floor((j.z - j.radius) / 500);
                z <= Math.floor((j.z + j.radius) / 500);
                z++
            ) {
                const cell = (pack('s', x * 500, z * 500)[x + ',' + z] ??= {});
                (cell.junctions ??= []).push(j);
            }
    }
    for (const [key, cell] of Object.entries(life.trees)) {
        const [i, j] = key.split(',').map(Number);
        (pack('s', i * 400, j * 400).trees ??= {})[key] = cell;
    }
    // Compute turns and directionality against the entire network. Lanes
    // crossing a pack boundary have stable IDs and are shared at runtime.
    const { network } = api.regionalTrafficNetwork(world);
    network.edges.forEach(
        ({ road, path, start, end, reverse, spacing }, id) => {
            const record = [
                id,
                road.id,
                start,
                end,
                reverse,
                spacing,
                path.points
            ];
            const touched = new Set();
            for (const [x, z] of path.points) touched.add(pack('t', x, z));
            for (const p of touched) (p.edges ??= []).push(record);
        }
    );
    const removed = new Set(remote.map((f) => f.id));
    const region = { ...data };
    delete region.fabric;
    delete region.centralSeine;
    delete region.features;
    region.features = raw.filter((f) => !removed.has(f.id));
    if (raw.length - region.features.length !== remote.length)
        throw Error('Lost features during partition');
    const write = (name, bytes) =>
        writeFileSync(root + name + '.gz', gzipSync(bytes, { level: 4 }));
    write('collision', collisionCells(world, buildings));
    if (!paris) write('horizon', horizon(packs, world));
    for (const [name, value] of packs) write(name, JSON.stringify(value));
    // The map uses the original geographic grid, not the flight grid.
    // Include paint gutters, so each canvas can be published independently.
    const manifest = [...packs.keys()];
    for (const columns of [8, 16, 32]) {
        const grid = api.createDetailIndex(world, columns * 512);
        for (const f of remote) if (!paris || f.kind === 'road') grid.add(f);
        grid.buckets.forEach((layers, id) => {
            const local = layers.flat();
            if (!local.length) return;
            const name = 'm' + columns + '-' + id;
            manifest.push(name);
            // Flight-only attributes, including roof colors, need not be
            // repeated at each map zoom. Map drawing uses only the rings.
            write(
                name,
                JSON.stringify(
                    paris
                        ? local
                        : local.map((f) =>
                              f.kind === 'building'
                                  ? {
                                        kind: 'building',
                                        points: f.points,
                                        holes: f.holes,
                                        line: false
                                    }
                                  : f
                          )
                )
            );
            if (!paris && columns >= 16) {
                const roads = local.filter((f) => f.kind === 'road');
                if (roads.length) {
                    const ground = 'r' + columns + '-' + id;
                    manifest.push(ground);
                    write(ground, JSON.stringify(roads));
                }
            }
        });
    }
    // Carry a small, shared color sample for the two rolling ground atlases.
    // The full filtered image is already baked into the distant surface.
    let land;
    if (tint) {
        const sample = createCanvas(384, 220);
        sample
            .getContext('2d')
            .drawImage(tint, 0, 0, sample.width, sample.height);
        land = sample.toDataURL('image/webp', 0.95);
    }
    const payload = {
        land,
        region,
        manifest,
        life: {
            trees: {},
            routes: life.routes,
            services: life.services,
            source: life.source,
            license: life.license
        },
        counts: {
            buildings: features.filter((f) => f.kind === 'building').length,
            trees: Object.values(life.trees).reduce(
                (sum, c) => sum + c.length,
                0
            )
        }
    };
    const json = JSON.stringify(payload);
    write('region', json);
    process.stdout.write(
        city +
            ' ' +
            region.features.length +
            ' resident, ' +
            remote.length +
            ' local, ' +
            (json.length / 1048576).toFixed(1) +
            ' MiB base\n'
    );
}

// Directory of 2 km blocks followed by 8 bytes per building. Keep each
// quantized centre in the original 500 m cell for the coverage handoff.
function horizon(packs, world) {
    const data = [],
        blocks = [];
    for (const key of [...packs.keys()]
        .filter((x) => x.startsWith('b'))
        .sort()) {
        const [u, v] = key.slice(1).split(',').map(Number);
        const start = data.length / 4;
        for (const [id, list] of Object.entries(packs.get(key)))
            for (const raw of list) {
                const f = unpackBuilding(raw),
                    r = f.points;
                let area = 0,
                    cx = 0,
                    cz = 0;
                for (let i = 1; i < r.length; i++) {
                    const [x, z] = r[i - 1],
                        [a, b] = r[i];
                    cx += x;
                    cz += z;
                    area += x * b - z * a;
                }
                cx /= r.length - 1;
                cz /= r.length - 1;
                const w = Math.min(
                    180,
                    Math.max(
                        3,
                        Math.round(Math.sqrt(Math.abs(area) * 0.5) * 1.06)
                    )
                );
                const h = Math.min(255, Math.max(2, Math.round(f.height || 8)));
                const base = api.buildingBase(f, world);
                const [tx, tz] = id.split(',').map(Number);
                const snap = (p, k) =>
                    Math.max(500 * k, Math.min(500 * k + 499, Math.round(p)));
                assert.ok(
                    Math.abs(snap(cx, tx) - cx) < 2 &&
                        Math.abs(snap(cz, tz) - cz) < 2
                );
                data.push(
                    snap(cx, tx) + 32768,
                    snap(cz, tz) + 32768,
                    Math.round(base * 8) + 8192,
                    w * 256 + h
                );
            }
        blocks.push([
            u * 2000 + 1000,
            v * 2000 + 1000,
            start,
            data.length / 4 - start
        ]);
    }
    assert.ok(data.every((n) => Number.isInteger(n) && n >= 0 && n <= 65535));
    const bytes = new Uint16Array(data);

    const directory = new Int32Array([blocks.length, ...blocks.flat()]);
    return Buffer.concat([
        Buffer.from(directory.buffer),
        Buffer.from(bytes.buffer)
    ]);
}
