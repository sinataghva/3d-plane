import { Buffer } from 'node:buffer';
import { PACK, HORIZON } from '../../src/scenery/spatial.js';
import {
    groundColumns,
    DIRECTORY_VERSION
} from '../../src/scenery/featureDirectory.js';

const size = (value) => Buffer.byteLength(JSON.stringify(value));
const INLINE = 24 * 1024;
const PAGE = 128 * 1024;
const FANOUT = 32;
function bounds(rows) {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { box: r } of rows) {
        box[0] = Math.min(box[0], r[0]);
        box[1] = Math.min(box[1], r[1]);
        box[2] = Math.max(box[2], r[2]);
        box[3] = Math.max(box[3], r[3]);
    }
    return box;
}

function partition(rows, box, visit) {
    const a = box[2] - box[0] >= box[3] - box[1] ? 0 : 1;
    const center = (r) => r.box[a] + r.box[a + 2];
    rows.sort((u, v) => center(u) - center(v));
    const n = rows.length >> 1;
    visit(rows.slice(0, n));
    visit(rows.slice(n));
}

// A bounded tree over occupied signed sectors. Parent references carry
// child bounds so empty geography incurs no index or payload request.
export function writeDirectory(payload, world, write) {
    let serial = 0;
    const save = (type, box, items) => {
        const key = 'geo-' + type + '-' + serial++;
        const json = JSON.stringify({ version: DIRECTORY_VERSION, key, items });
        write(key, json);
        return { key, box, bytes: Buffer.byteLength(json) };
    };
    function tree(rows) {
        if (rows.length <= FANOUT) return rows;
        const parents = [];
        function group(set) {
            const box = bounds(set);
            if (set.length <= FANOUT) parents.push(save('branch', box, set));
            else partition(set, box, group);
        }
        group(rows);
        return tree(parents);
    }
    const dir = (payload.directory = {
        version: DIRECTORY_VERSION,
        mapWidth: groundColumns(world.width) * 512
    });
    if (size([payload.manifest, payload.packBytes]) > INLINE) {
        const flight = new Map(),
            map = new Map();
        for (const name of payload.manifest) {
            const match = /^([a-z])(-?\d+),(-?\d+)$/.exec(name);
            const grid = /^[mr](\d+)-(\d+)$/.exec(name);
            let x, z;
            if (match) {
                const step = ['h', 'a'].includes(match[1]) ? HORIZON : PACK;
                x = +match[2] * step;
                z = +match[3] * step;
            } else if (grid) {
                const columns = +grid[1],
                    id = +grid[2];
                x =
                    world.minX +
                    ((id % columns) + 0.5) * (world.width / columns);
                z =
                    world.minZ +
                    (Math.floor(id / columns) + 0.5) * (world.width / columns);
            } else throw Error('Unknown geographic key ' + name);
            const sector = [Math.floor(x / 12000), Math.floor(z / 12000)];
            const dict = grid ? map : flight;
            const key = sector.join(',');
            if (!dict.has(key))
                dict.set(key, { box: [...sector, ...sector], entries: {} });
            dict.get(key).entries[name] = payload.packBytes[name] ?? 0;
        }
        for (const [layer, dict] of Object.entries({ flight, map })) {
            // Inline small sector tables even when another layer is large.
            const rows = [...dict.values()];
            dir[layer] =
                size(rows) <= INLINE
                    ? rows
                    : tree(rows.map((r) => save('sector', r.box, r.entries)));
        }
        payload.manifest = [];
        payload.packBytes = {};
    }
    // Retain a small ranked overview for fitting and accessibility. Detail
    // names have one spatial owner, including at a signed tile boundary.
    const places = payload.region.places;
    if (places?.length > 1024) {
        const priority = new Map(
            ['city', 'town', 'village', 'suburb', 'hamlet'].map((kind, i) => [
                kind,
                i
            ])
        );
        const ranked = places
            .filter((p) => priority.has(p.kind))
            .sort((a, b) => priority.get(a.kind) - priority.get(b.kind));
        payload.region.places = ranked.slice(0, 512);
        const labels = [];
        function labelGroup(rows) {
            const box = bounds(rows);
            if (rows.length <= 256)
                labels.push(
                    save(
                        'label',
                        box,
                        rows.map((r) => r.place)
                    )
                );
            else partition(rows, box, labelGroup);
        }
        const rest = ranked
            .slice(512)
            .map((place) => ({ place, box: [...place.point, ...place.point] }));
        if (rest.length) labelGroup(rest);
        dir.labels = tree(labels);
    }
    // Ground colour is already present in the overview and coarse image.
    // These records have no physical contacts. Trees and landscape patches
    // have already been compiled from the full set before this partition.
    const kinds = new Set(['field', 'forest', 'grass', 'dry', 'urban']);
    const groups = new Map();
    let bytes = 0;
    payload.region.features.forEach((f, i) => {
        if (!kinds.has(f.kind) || !f.points.length) return;
        let x = Infinity,
            z = Infinity,
            u = -Infinity,
            v = -Infinity;
        for (const [a, b] of f.points) {
            x = Math.min(x, a);
            z = Math.min(z, b);
            u = Math.max(u, a);
            v = Math.max(v, b);
        }
        const pad = Math.max(30, f.width || 0);
        const scale = Math.max(
            0,
            Math.ceil(Math.log2(Math.max(1, u - x, v - z) / PACK))
        );
        if (!groups.has(scale)) groups.set(scale, []);
        const length =
            size(f) + size([x - pad, z - pad, u + pad, v + pad]) + 16;
        bytes += length;
        groups
            .get(scale)
            .push({ box: [x - pad, z - pad, u + pad, v + pad], i, f, length });
    });
    if (bytes > PAGE) {
        const leaves = [];
        function group(rows) {
            const box = bounds(rows);
            if (
                rows.length === 1 ||
                rows.reduce((n, r) => n + r.length, 0) <= PAGE
            ) {
                leaves.push(
                    save(
                        'land',
                        box,
                        rows
                            .sort((a, b) => a.i - b.i)
                            .map((r) => [r.i, r.f, r.box])
                    )
                );
            } else partition(rows, box, group);
        }
        for (const rows of groups.values()) group(rows);
        dir.land = tree(leaves);
        payload.region.features = payload.region.features.filter(
            (f) => !kinds.has(f.kind) || !f.points.length
        );
    }
}
