import { resolve } from 'node:path';
import { openCoast } from './coast.mjs';
import { openRaster, bakeTerrain, terrainReader } from './terrainPack.mjs';
import { log } from 'node:console';
import { resolveCrossings, lanePacks } from './roads.mjs';
import {
    PACK,
    HORIZON,
    DISTRICT,
    COLLISION,
    MAX_COLLISION_BYTES
} from '../../src/scenery/spatial.js';
import { partitionBuildings, skylinePages } from './buildings.mjs';
import { assembleTehran, layers, tehranSurface } from './tehranLayers.mjs';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import {
    mapColumns,
    groundColumns
} from '../../src/scenery/featureDirectory.js';
import { writeDirectory } from './featureDirectory.mjs';
import { bakeCollisionPages } from './collisionPages.mjs';
import { bakeGroundPages, paintCoast } from './groundPages.mjs';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { runnerImport } from 'vite';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mobileAircraft } from './mobile-aircraft.mjs';

import { bakeLand, bakeGrain } from './rural.mjs';
import { readRegions, readGeography, validateLandmarks } from './regions.mjs';
const version = process.argv[2];
if (!/^[a-f0-9]{16}$/.test(version)) throw Error('Invalid scenery version');
// The draft compiler never discovers a flight or populates the game's cache.
const target = process.argv[3];
const stage = process.argv[4];
if (
    stage !== undefined &&
    (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(target) ||
        !/^build-[a-z0-9_]+$/.test(stage))
)
    throw Error('Invalid draft');
const draft = stage && 'note/region-drafts/' + target + '/' + stage + '/';
const path = draft
    ? draft + 'pack/'
    : 'node_modules/.cache/open-skies/' + version + '/';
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
if (draft) {
    const { grid, icao, departure, terrain } = JSON.parse(
        readFileSync(draft + 'input.json', 'utf8')
    );
    const region = {
        id: target,
        grid,
        terrain,
        icao,
        provider: 'local',
        compact: true,
        sources: { map: 'map.json', elevation: 'elevation.json' },
        departure: { ...departure, icao },
        landmarks: {},
        landmarkBytes: {}
    };
    await generate(region, readGeography(region, draft));
} else if (target === '@shared') {
    bakeGrain(path);
    await mobileAircraft(path);
} else {
    const region = readRegions().find((r) => r.id === target);
    if (!region) throw Error('Unknown scenery package: ' + target);
    const inputs = readGeography(region);
    await generate(region, inputs);
}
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
            new Float64Array([
                api.isBoat(f, world.quays)
                    ? api.boatLevel(
                          f.points,
                          world.quays?.water ?? world.height
                      ) + api.BOAT_HEIGHT
                    : api.buildingBase(f, world) + (f.height || 8)
            ]).buffer
        );
        for (
            let x = Math.floor(Math.min(...xs) / COLLISION);
            x <= Math.floor(Math.max(...xs) / COLLISION);
            x++
        )
            for (
                let z = Math.floor(Math.min(...zs) / COLLISION);
                z <= Math.floor(Math.max(...zs) / COLLISION);
                z++
            ) {
                if (Math.abs(x) > 32767 || Math.abs(z) > 32767)
                    throw Error('Collision cell outside encoding bounds');
                const key = x + ',' + z;
                if (!cells.has(key)) cells.set(key, []);
                const out = cells.get(key);
                out.push(...top, 1 + f.holes.length);
                for (const ring of [f.points, ...f.holes]) {
                    const count =
                        ring[0][0] === ring.at(-1)[0] &&
                        ring[0][1] === ring.at(-1)[1]
                            ? ring.length - 1
                            : ring.length;
                    out.push(count);
                    for (let k = 0; k < count; k++) {
                        const [u, v] = ring[k];
                        const a = Math.round(u * 10) - x * COLLISION * 10,
                            b = Math.round(v * 10) - z * COLLISION * 10;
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

async function generate(recipe, { data, life, elevation: baseElevation }) {
    const city = recipe.id,
        paris = recipe.provider === 'seine',
        root = path + city + '/';
    mkdirSync(root, { recursive: true });
    const read = (file) =>
        JSON.parse(readFileSync('data/' + city + '/' + file + '.json'));
    if (paris) {
        data.centralSeine = read('seine');
        data.fabric = await loadImage('data/' + city + '/fabric.png');
    } else if (recipe.provider === 'overture') {
        assembleTehran(data, life, 'data/' + city + '/');
        api.prepareRegion(data, life);
    } else api.prepareRegion(data, life);
    const elevation =
        recipe.provider === 'overture' && layers.has('terrain')
            ? read('relief')
            : baseElevation;
    if (recipe.provider === 'overture') {
        writeFileSync(
            root + 'elevation.gz',
            gzipSync(JSON.stringify(elevation))
        );
        writeFileSync(
            root + 'map.gz',
            gzipSync(
                JSON.stringify({
                    ...data,
                    airfield: recipe.airfield,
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
    data.supplementalStreets = recipe.supplementalStreets;
    let terrain, coast;
    if (recipe.terrain) {
        const { grid, raster, coast: mask } = recipe.terrain;
        if (elevation.size > 513)
            throw Error(
                'Use a compact elevation overview (up to 513 posts per side)'
            );
        const folder = draft + city + '/';
        const source = openRaster(resolve(folder, raster), grid);
        try {
            if (mask) coast = openCoast(resolve(folder, mask), grid);
            const base = api.createGeography(data, elevation, recipe.departure);
            if (
                grid.origin.some((n, i) => n !== data.origin[i]) ||
                Math.max(
                    Math.abs(base.minX - grid.minX),
                    Math.abs(base.minZ - grid.minZ),
                    Math.abs(base.width - grid.columns * grid.step * 64),
                    Math.abs(base.depth - grid.rows * grid.step * 64)
                ) > 0.01
            )
                throw Error('Terrain does not match normalized geography');
            const runways = base.runways.map((r) => ({
                ...r,
                elevation: r === base.runway ? grid.datum : undefined
            }));
            bakeTerrain(root, grid, source.sample, { runways, coast });
            terrain = terrainReader(root, grid);
            writeFileSync(
                root + 'overview.gz',
                gzipSync(JSON.stringify(elevation))
            );
            writeFileSync(root + 'map.gz', gzipSync(JSON.stringify(data)));
        } finally {
            source.close();
        }
    }
    const world = api.createGeography(
        data,
        elevation,
        recipe.departure,
        terrain
    );
    // Include roads passing UNDER elevated spans, even without a shared
    // vertex. They constrain the bridge deck and its approach grades.
    validateLandmarks(recipe, world);
    const landscape = bakeLand(world, life.trees, root);
    const persistent = new Set([
        ...world.replacedLandmarks,
        ...Object.keys(recipe.mapped ?? {})
    ]);

    const features = world.data.features;
    const tint =
        recipe.provider === 'overture'
            ? await tehranSurface('data/' + city + '/')
            : undefined;
    if (recipe.provider !== 'overture') {
        const { crossings, skipped, tunnelIds } = resolveCrossings(
            features,
            recipe.crossings ?? [],
            api.createRenderedHeight(world),
            api.crossingProfiles
        );
        data.crossings = world.data.crossings = crossings;
        data.tunnelIds = world.data.tunnelIds = tunnelIds;
        writeFileSync(
            root + 'crossings.json',
            JSON.stringify({ crossings, skipped, tunnelIds })
        );
        log(
            city,
            crossings.length,
            'river spans,',
            Object.fromEntries(
                Object.entries(skipped).map(([k, v]) => [k, v.length])
            )
        );
    }
    for (const size of [2048, 3072, 4096]) {
        const sheet = api.createGeographicCanvas(
            world,
            size,
            size === 2048,
            undefined,
            tint
        );
        if (coast) paintCoast(sheet, world, coast);
        writeFileSync(root + size + '.webp', sheet.toBuffer('image/webp', 95));
        if (size === 4096)
            bakeGroundPages(root, world, sheet, api, tint, coast);
        sheet.width = sheet.height = 1;
    }
    {
        const structures = api.getRoadStructures(world, persistent);
        for (const f of api.azadiLayout(world)?.paths || [])
            persistent.add(f.id);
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
            if (f.points.some((p) => nodes.has(p.join(','))))
                persistent.add(f.id);
    }
    const packs = new Map();
    function pack(layer, x, z) {
        const span = layer === 'a' ? HORIZON : PACK;
        const id = layer + Math.floor(x / span) + ',' + Math.floor(z / span);
        if (!packs.has(id)) packs.set(id, {});
        return packs.get(id);
    }
    const buildings = partitionBuildings(
        api,
        world,
        persistent,
        pack,
        paris,
        true
    );
    const remote = [...buildings];
    {
        for (const f of features) {
            if (persistent.has(f.id) || f.kind === 'building') continue;
            if (
                f.kind === 'road' &&
                f.line &&
                !f.bridge &&
                !f.tunnel &&
                !f.covered &&
                !world.quays?.replaced.has(f.id)
            ) {
                if (api.isSurfaceFeature(f)) {
                    const kind = api.roadKind(f, world);
                    if (kind) {
                        api.indexRibbon(
                            {
                                points: f.points,
                                width: api.roadWidth(f),
                                kind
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
                let x = Math.floor((j.x - j.radius) / DISTRICT);
                x <= Math.floor((j.x + j.radius) / DISTRICT);
                x++
            )
                for (
                    let z = Math.floor((j.z - j.radius) / DISTRICT);
                    z <= Math.floor((j.z + j.radius) / DISTRICT);
                    z++
                ) {
                    const cell = (pack('s', x * 500, z * 500)[x + ',' + z] ??=
                        {});
                    (cell.junctions ??= []).push(j);
                }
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
                if (road.junction === 'roundabout') record.push(true);
                const touched = new Set();
                lanePacks(path.points, PACK, (x, z) =>
                    touched.add(pack('t', x, z))
                );
                for (const p of touched) (p.edges ??= []).push(record);
            }
        );
    }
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
    const collision = collisionCells(world, buildings);
    // Preserve compact legacy readers for comparison. Oversized worlds
    // are distributed as individually validated contact pages only.
    if (collision.length <= MAX_COLLISION_BYTES) write('collision', collision);

    const packBytes = {};
    for (const [name, value] of packs) {
        const json = JSON.stringify(value);
        packBytes[name] = Buffer.byteLength(json);
        write(name, json);
    }
    if (!paris)
        for (const [name, bytes] of skylinePages(packs, world, api)) {
            packBytes[name] = bytes.length;
            write(name, bytes);
        }
    // The map uses the original geographic grid, not the flight grid.
    // Include paint gutters, so each canvas can be published independently.
    const manifest = Object.keys(packBytes);
    const largest = mapColumns(world.width);
    for (const columns of new Set([
        largest / 4,
        largest / 2,
        largest,
        16,
        32,
        groundColumns(world.width)
    ])) {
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
            if (
                !paris &&
                (columns >= 16 || columns === groundColumns(world.width))
            ) {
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
        packBytes,
        collisionBytes: collision.length,
        collisionIndex: bakeCollisionPages(
            root,
            collision,
            world,
            paris,
            api,
            collisionCells
        ),
        terrainSegments: world.terrainSegments,
        life: {
            routes: life.routes,
            services: life.services,
            source: life.source,
            license: life.license
        },
        counts: {
            buildings: features.filter((f) => f.kind === 'building').length,
            trees: landscape.count
        }
    };
    writeDirectory(payload, world, write);
    const json = JSON.stringify(payload);
    if (terrain && Buffer.byteLength(json) > 8 * 1024 * 1024)
        throw Error(
            'Partition resident scenery before publishing a paged chart (8 MiB root limit)'
        );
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
