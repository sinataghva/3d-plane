import { CONTACT_GROUP, sectorOf } from '../../src/scenery/contactFormat.js';
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, gunzipSync, gzipSync } from 'node:zlib';
import {
    COLLISION,
    PACK,
    MAX_COLLISION_BYTES
} from '../../src/scenery/spatial.js';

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

function addStreetPacks(pages, world, api, collisionCells) {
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
        groupCells(collisionCells(world, buildings), pages, true);
    }
}

function emit(root, name, bytes, split = 0) {
    if (bytes.length > MAX_COLLISION_BYTES)
        throw Error('Oversized contact page: ' + name);
    const encoded = gzipSync(bytes, { level: 4 });
    writeFileSync(root + 'contact-' + name + '.gz', encoded);
    return [bytes.length, encoded.length, crc32(bytes), split];
}

export function bakeCollisionPages(
    root,
    collision,
    world,
    streetPacks,
    api,
    collisionCells
) {
    const pages = new Map();
    groupCells(collision, pages);
    if (streetPacks) addStreetPacks(pages, world, api, collisionCells);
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
    const { x, z } = world.spawn;
    const index = { format: 1, span: PACK, spawn: { x, z }, streetPacks };
    if (pages.size <= 1024) return { ...index, pages: records };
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
