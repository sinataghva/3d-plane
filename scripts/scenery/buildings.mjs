import { Buffer } from 'node:buffer';
import { Color } from 'three';
import {
    PACK,
    DISTRICT,
    HORIZON,
    HEIGHT_SCALE
} from '../../src/scenery/spatial.js';
import { footprint, quantizeCentre } from '../../src/scenery/buildingLod.js';
import {
    packBuilding,
    unpackBuilding
} from '../../src/scenery/compactBuilding.js';

// A page has a single priority relative to water. If moving an anchor
// could reverse the source ordering at a shoreline, keep it in that order.
function shorePriority(world) {
    const cells = new Map();
    function visit(f, callback) {
        const pad = f.width || 2;
        let x = Infinity,
            z = Infinity,
            u = -Infinity,
            v = -Infinity;
        for (const [a, b] of f.points) {
            x = Math.min(x, a - pad);
            z = Math.min(z, b - pad);
            u = Math.max(u, a + pad);
            v = Math.max(v, b + pad);
        }
        const rect = { x, z, u, v };
        for (let i = Math.floor(x / PACK); i <= Math.floor(u / PACK); i++)
            for (let j = Math.floor(z / PACK); j <= Math.floor(v / PACK); j++)
                if (callback(i + ',' + j, rect)) return true;
        return false;
    }
    world.data.features.forEach((f, index) => {
        if (f.kind !== 'water' && f.kind !== 'waterway') return;
        visit(f, (key, box) => {
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push({ ...box, index });
        });
    });
    const first = Boolean(world.parisSites?.length);
    return (feature, index) =>
        visit(feature, (key, b) =>
            cells
                .get(key)
                ?.some(
                    (w) =>
                        first === w.index < index &&
                        w.x <= b.u &&
                        w.u >= b.x &&
                        w.z <= b.v &&
                        w.v >= b.z
                )
        );
}

// Airport structures, authored replacements and large silhouettes never
// acquire an ordinary district owner. Keep one skyline anchor per occupied
// neighbourhood and stream its full silhouette separately from the district fade.
export function partitionBuildings(
    api,
    world,
    persistent,
    pack,
    localWorker,
    streamAnchors = false
) {
    const buildings = [],
        claimed = new Set(),
        anchors = new Set();
    const boundaries = world.data.features.filter((f) => f.kind === 'airfield');
    const priority = shorePriority(world);
    for (const [index, f] of world.data.features.entries()) {
        if (
            f.kind !== 'building' ||
            f.points.length < 4 ||
            persistent.has(f.id)
        )
            continue;
        if (claimed.has(f.id)) throw Error('Duplicate building owner ' + f.id);
        claimed.add(f.id);
        const { x, z, area } = footprint(f);
        const key = Math.floor(x / 360) + ',' + Math.floor(z / 360);
        const id = Math.floor(x / DISTRICT) + ',' + Math.floor(z / DISTRICT);
        if (
            f.aeroway ||
            f.palace ||
            f.height >= 52 ||
            area > 30000 ||
            api.airfieldBuilding(f, boundaries) ||
            api.isBoat(f, world.quays) ||
            Math.hypot(x - world.spawn.x, z - world.spawn.z) <
                (localWorker ? 1100 : 2000)
        ) {
            anchors.add(key);
            continue;
        }
        const anchor = !anchors.has(key);
        anchors.add(key);
        if (
            anchor &&
            (!streamAnchors ||
                Math.hypot(x - world.spawn.x, z - world.spawn.z) <= 2200 ||
                priority(f, index) ||
                [f.points, ...f.holes].some((r) =>
                    r.some(
                        ([u, v]) =>
                            Math.abs(u * 10 - Math.round(u * 10)) > 1e-5 ||
                            Math.abs(v * 10 - Math.round(v * 10)) > 1e-5
                    )
                ))
        )
            continue;
        (pack(anchor ? 'a' : 'b', x, z)[id] ??= []).push(
            localWorker ? f : packBuilding(f)
        );
        buildings.push(f);
    }
    return buildings;
}

function rgb565(c, scale) {
    const q = (v, n) => Math.round(Math.min(1, v * scale) * n);
    return q(c.r, 31) * 2048 + q(c.g, 63) * 32 + q(c.b, 31);
}

// Every skyline instance comes from one owned footprint, in the same
// 500 m cell as its replacement. A page is independent of the map extent.
export function* skylinePages(
    packs,
    world,
    { buildingBase: baseOf, districtStyle }
) {
    const pages = new Map();
    for (const [name, blocks] of packs) {
        if (!name.startsWith('b')) continue;
        const [u, v] = name.slice(1).split(',').map(Number);
        const x = u * PACK,
            z = v * PACK;
        const key =
            'h' + Math.floor(x / HORIZON) + ',' + Math.floor(z / HORIZON);
        if (!pages.has(key)) pages.set(key, []);
        pages.get(key).push({ x, z, blocks });
    }
    const color = new Color();
    for (const [name, page] of pages) {
        const codes = [],
            tints = [],
            directory = [];
        for (const { x, z, blocks } of page) {
            const first = codes.length / 4;
            let floor = Infinity;
            const bases = [];
            for (const [id, list] of Object.entries(blocks)) {
                const [tx, tz] = id.split(',').map(Number);
                for (const row of list) {
                    const f = unpackBuilding(row);
                    const { x: cx, z: cz, area } = footprint(f);
                    const w = Math.min(
                        180,
                        Math.max(3, Math.round(Math.sqrt(area) * 1.06))
                    );
                    const h = Math.max(2, Math.round(f.height || 8));
                    const base = baseOf(f, world);
                    floor = Math.min(floor, Math.floor(base));
                    bases.push(base);
                    codes.push(
                        quantizeCentre(cx, tx),
                        quantizeCentre(cz, tz),
                        0,
                        w * 256 + h
                    );
                    const style = districtStyle(
                        f,
                        cx,
                        cz,
                        area,
                        world.data.landscape === 'arid',
                        !!world.versailles,
                        !!world.data.airfield?.includes('OIII')
                    );
                    tints.push(
                        rgb565(color.setHex(style.roof), style.district),
                        rgb565(color.setHex(style.wall), style.district)
                    );
                }
            }
            if (!bases.length) continue;
            for (const [i, y] of bases.entries())
                codes[(first + i) * 4 + 2] = Math.round(
                    (y - floor) * HEIGHT_SCALE
                );
            directory.push(x, z, floor, first, bases.length);
        }
        if (
            !codes.every((n) => Number.isInteger(n) && n >= 0 && n <= 65535) ||
            !directory.every((n) => n === (n | 0))
        )
            throw Error('Skyline block outside encoding bounds ' + name);
        const header = new Int32Array([directory.length / 5, ...directory]);
        yield [
            name,
            Buffer.concat([
                Buffer.from(header.buffer),
                Buffer.from(Uint16Array.from(codes).buffer),
                Buffer.from(Uint16Array.from(tints).buffer)
            ])
        ];
    }
}
