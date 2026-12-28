import { CONTACT_GROUP, sectorOf } from '../../src/scenery/contactFormat.js';
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, gunzipSync, gzipSync } from 'node:zlib';
import {
    COLLISION,
    PACK,
    MAX_COLLISION_BYTES
} from '../../src/scenery/spatial.js';

// Keep the horizontal collision test independent of the network. Coordinates
// are decimetres relative to the 250 m cell, matching the source precision.
// The height includes the same terrain foundation used by the renderer.
function accumulate(cells, world, buildings, api) {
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
}

function encodeCells(cells) {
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

export function collisionCells(world, buildings, api) {
    const cells = new Map();
    accumulate(cells, world, buildings, api);
    return encodeCells(cells);
}

// The 250 m records include a copy for every cell touched by a footprint.
// Preserve each record verbatim. The directory uses signed 2 km addresses.
function groupCells(buffer, pages, supplement = false) {
    for (let offset = 0; offset < buffer.length; ) {
        const u = buffer.readInt16LE(offset),
            v = buffer.readInt16LE(offset + 2);
        const length = buffer.readInt32LE(offset + 4) * 2;
        const end = offset + length + 8;
        if (length <= 0 || end > buffer.length)
            throw Error('Invalid source collision cell');
        const x = Math.floor((u * COLLISION) / PACK),
            z = Math.floor((v * COLLISION) / PACK);
        const key = x + ',' + z;
        if (!pages.has(key)) pages.set(key, { primary: [], local: new Map() });
        const page = pages.get(key);
        if (!supplement) page.primary.push(buffer.subarray(offset, end));
        else {
            // Different street packs can contribute to one cell. There must be
            // exactly one header per cell in the supplementary query index.
            const id = u + ',' + v;
            if (!page.local.has(id)) page.local.set(id, []);
            page.local.get(id).push(buffer.subarray(offset + 8, end));
        }
        offset = end;
    }
}

function addStreetPacks(pages, world, api) {
    const dir = 'public/paris-detail/';
    const keys = JSON.parse(readFileSync(dir + 'buildings.json'));
    for (const key of keys) {
        const rows = JSON.parse(
            gunzipSync(readFileSync(dir + 'b-' + key + '.gz'))
        );
        const buildings = [];
        for (const [id, height, points, holes] of rows) {
            // Mirror the visual batch exclusions. Keep this layer separate
            // because its hits have lower priority than quay and water contacts.
            if (world.replacedLandmarks.has(id) || points.length < 4) continue;
            const f = {
                id,
                height,
                points,
                holes,
                kind: 'building',
                line: false,
                name: ''
            };
            if (!api.isSurfaceFeature(f)) continue;
            buildings.push(f);
        }
        groupCells(collisionCells(world, buildings, api), pages, true);
    }
}

function emit(root, name, bytes, split = 0) {
    if (bytes.length > MAX_COLLISION_BYTES)
        throw Error('Oversized contact page: ' + name);
    const encoded = gzipSync(bytes, { level: 4 });
    writeFileSync(root + 'contact-' + name + '.gz', encoded);
    return [bytes.length, encoded.length, crc32(bytes), split];
}

export function bakeCollisionPages(root, collision, world, streetPacks, api) {
    const pages = new Map();
    groupCells(collision, pages);
    if (streetPacks) addStreetPacks(pages, world, api);
    const records = {};
    for (const [key, { primary, local }] of pages) {
        const split = primary.reduce((n, b) => n + b.length, 0);
        for (const [id, parts] of local) {
            const [u, v] = id.split(',').map(Number);
            const header = Buffer.alloc(8);
            header.writeInt16LE(u);
            header.writeInt16LE(v, 2);
            header.writeInt32LE(parts.reduce((n, b) => n + b.length, 0) / 2, 4);
            primary.push(header, ...parts);
        }
        records[key] = emit(root, key, Buffer.concat(primary), split);
    }
    return finish(root, world, records, streetPacks);
}

// Several source buckets may touch the same 250 m cell. Keep a single list
// of buildings per cell until the row sweep has passed its 2 km page.
export function streamingContacts(root, world, api) {
    const cells = new Map(),
        records = {};
    function add(buildings) {
        accumulate(cells, world, buildings, api);
    }
    function flush(beforeZ) {
        const pages = new Map();
        for (const [key, values] of cells) {
            const [u, v] = key.split(',').map(Number);
            const z = Math.floor((v * COLLISION) / PACK);
            if ((z + 1) * PACK > beforeZ) continue;
            const page = Math.floor((u * COLLISION) / PACK) + ',' + z;
            if (!pages.has(page)) pages.set(page, new Map());
            pages.get(page).set(key, values);
            cells.delete(key);
        }
        for (const [key, group] of pages) {
            if (key in records) throw Error('Repeated contact page ' + key);
            const bytes = encodeCells(group);
            records[key] = emit(root, key, bytes, bytes.length);
        }
    }
    function close() {
        flush(Infinity);
        return finish(root, world, records, false);
    }
    return { add, flush, close };
}

function finish(root, world, records, streetPacks) {
    const { x, z } = world.spawn;
    const index = { format: 1, span: PACK, spawn: { x, z }, streetPacks };
    if (Object.keys(records).length <= 1024)
        return { ...index, pages: records };
    return {
        ...index,
        ...writeContactDirectory(records, (name, bytes) =>
            emit(root, name, bytes)
        )
    };
}

// Keep the small region format. Only descend into populated sectors on
// larger maps. Each child inherits the same size and CRC checks as a leaf.
export function writeContactDirectory(records, write) {
    function group(rows, prefix, span) {
        const groups = new Map();
        for (const [key, descriptor] of Object.entries(rows)) {
            const parent = sectorOf(key, span);
            if (!groups.has(parent)) groups.set(parent, {});
            groups.get(parent)[key] = descriptor;
        }
        const parents = {};
        for (const [key, children] of groups)
            parents[key] = write(
                prefix + key,
                Buffer.from(JSON.stringify(children))
            );
        return parents;
    }
    const sectors = group(records, 'sector-', 6);
    if (Object.keys(sectors).length <= CONTACT_GROUP ** 2) return { sectors };
    let branches = sectors,
        levels = 0;
    while (Object.keys(branches).length > CONTACT_GROUP ** 2) {
        levels++;
        branches = group(branches, 'branch-' + levels + '-', CONTACT_GROUP);
    }
    return { format: 2, branches, levels };
}
