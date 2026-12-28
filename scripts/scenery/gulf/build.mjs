import { PACK, DISTRICT, HORIZON } from '../../../src/scenery/spatial.js';
import { footprint } from '../../../src/scenery/buildingLod.js';
import { packBuilding } from '../../../src/scenery/compactBuilding.js';
import { skylinePages } from '../buildings.mjs';
import { streamingContacts } from '../collisionPages.mjs';

// Each source footprint has one owner by bounding-box midpoint. A flight
// pack belongs to exactly one horizon page, even at negative coordinates.
// Retire whole horizon rows so a skyline can never be split across batches.
export function build(api, world, source, root, write) {
    const { minZ, cell, columns, rows, present, counts } = source.index;
    const contacts = streamingContacts(root, world, api);
    const packs = new Map();
    let buildings = 0;
    function flush(beforeZ) {
        const ready = new Map();
        for (const [name, blocks] of packs) {
            const span = name.startsWith('a') ? HORIZON : PACK;
            const z = Number(name.split(',')[1]) * span;
            if ((Math.floor(z / HORIZON) + 1) * HORIZON > beforeZ) continue;
            ready.set(name, blocks);
            packs.delete(name);
            write(name, JSON.stringify(blocks));
        }
        for (const [name, bytes] of skylinePages(ready, world, api))
            write(name, bytes);
        contacts.flush(beforeZ);
    }
    for (let j = 0; j < rows; j++) {
        const start = minZ + j * cell;
        for (let i = 0; i < columns; i++) {
            if (present[j][i] !== '1') continue;
            const list = source
                .readCell(i, j, true)
                .filter((f) => f.kind === 'building');
            for (const f of list) {
                // A footprint can straddle the source row. Retain one row
                // of overlap and fail closed if the input violates the bound.
                if (
                    f.points.some(
                        ([, z]) => z < start - cell || z > start + 2 * cell
                    )
                )
                    throw Error('Footprint outside retained rows ' + f.id);
                const { x, z } = footprint(f);
                const anchor = f.height > 200;
                const span = anchor ? HORIZON : PACK;
                const name =
                    (anchor ? 'a' : 'b') +
                    Math.floor(x / span) +
                    ',' +
                    Math.floor(z / span);
                const id =
                    Math.floor(x / DISTRICT) + ',' + Math.floor(z / DISTRICT);
                if (!packs.has(name)) packs.set(name, {});
                (packs.get(name)[id] ??= []).push(packBuilding(f));
                buildings++;
            }
            contacts.add(list);
        }
        flush(start);
    }
    flush(Infinity);
    if (buildings !== counts.buildings)
        throw Error('Incomplete building ownership');
    return {
        collisionIndex: contacts.close(),
        counts: { buildings, trees: 0 }
    };
}
