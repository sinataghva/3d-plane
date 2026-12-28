// Offline Gulf route verification against the chart used by the game.
// Run with node scripts/maritime/checkShipping.mjs from the repository root.
import console from 'node:console';
import { strict as assert } from 'node:assert';
import { PassThrough } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { readFileSync } from 'node:fs';
import { openChart } from '../scenery/chartArchive.mjs';
import { SHORE_SIDE, seaAt, splitShore } from '../../src/scenery/shoreMask.js';
import { CELLS, terrainKey } from '../../src/scenery/terrainFormat.js';
import {
    createShipping,
    shippingRoutes,
    updateShipping
} from '../../src/scenery/gulfShipping.js';

const { delivery } = JSON.parse(readFileSync('data/gulf/region.json'));
const chart = openChart('data/gulf/cache', delivery.version);
async function read(page) {
    const res = new PassThrough();
    res.setHeader = () => {};
    res.writeHead = (status) => {
        throw Error('Failed to read ' + page + ' (' + status + ')');
    };
    chart.response(page, res);
    return buffer(res);
}
const grid = JSON.parse((await read('terrain.json')).toString());
const step = 200,
    safety = 750;
const cell = grid.step * CELLS;
const side = cell / SHORE_SIDE;
assert.equal(side, 8);
// At most half a step lies between any arbitrary pose and the nearest
// sample. Test every mask pixel touching this enlarged square, including
// mixed cells and seams. No interpolation or nearest city approximation.
const masks = new Map();
async function clear({ x, z }) {
    const size = safety + step / 2;
    const rx = (x - grid.minX) / cell,
        rz = (z - grid.minZ) / cell;
    for (let i = Math.floor(rx - size / cell); i <= rx + size / cell; i++) {
        for (let j = Math.floor(rz - size / cell); j <= rz + size / cell; j++) {
            const name = 'elevation/' + terrainKey(1, i, j) + '.bin';
            if (!masks.has(name)) {
                const { mask } = splitShore(await read(name));
                masks.set(name, mask);
            }
            const mask = masks.get(name);
            if (mask.length === 1) {
                if (!mask[0]) return false;
                continue;
            }
            const u = (rx - i) * SHORE_SIDE,
                v = (rz - j) * SHORE_SIDE;
            const margin = size / side;
            for (
                let a = Math.max(0, Math.floor(u - margin));
                a <= Math.min(SHORE_SIDE - 1, u + margin);
                a++
            )
                for (
                    let b = Math.max(0, Math.floor(v - margin));
                    b <= Math.min(SHORE_SIDE - 1, v + margin);
                    b++
                )
                    if (!seaAt(mask, a / SHORE_SIDE, b / SHORE_SIDE))
                        return false;
        }
    }
    return true;
}

const ships = createShipping(144);
const samples = ships.filter((s) => s.anchored);
for (const [route, { length }] of shippingRoutes.entries()) {
    const probe = [ships.find((s) => s.route === route)];
    for (let d = 0; d < length; d += step) {
        updateShipping(probe, d / probe[0].speed);
        samples.push({ ...probe[0], along: d });
    }
}
const buckets = new Map();
const separation = 900;
const bin = separation + step;
// Every phase gap exceeds 10 km on a common loop and stays constant.
// Samples less than 2 km apart along that loop cannot represent two
// vessels. Check all other pairings with one full step of extra margin.
for (const [route, { length, speed }] of shippingRoutes.entries()) {
    const moving = ships.filter((s) => s.route === route);
    assert(moving.every((s) => s.speed === speed));
    const phases = moving.map((s) => s.phase % length).sort((a, b) => a - b);
    phases.push(phases[0] + length);
    for (let i = 1; i < phases.length; i++)
        assert(phases[i] - phases[i - 1] > 10000);
}
let errors = 0;
for (const p of samples) {
    if (!(await clear(p))) {
        if (errors++ < 10) console.log('shore', p.id, p.x, p.z);
    }
    const a = Math.floor(p.x / bin),
        b = Math.floor(p.z / bin);
    for (let i = a - 1; i <= a + 1; i++)
        for (let j = b - 1; j <= b + 1; j++) {
            for (const q of buckets.get(i + ',' + j) ?? []) {
                if (!p.anchored && p.route === q.route) {
                    const { length } = shippingRoutes[p.route];
                    const diff = Math.abs(p.along - q.along);
                    if (Math.min(diff, length - diff) < 2000) continue;
                }
                if (Math.hypot(p.x - q.x, p.z - q.z) < bin) {
                    if (errors++ < 10)
                        console.log(
                            'overlap',
                            p.id,
                            p.x,
                            p.z,
                            'with',
                            q.id,
                            q.x,
                            q.z
                        );
                }
            }
        }
    const key = a + ',' + b;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(p);
}
assert.equal(errors, 0);
console.log(
    'Route samples and anchorages',
    samples.length,
    '| coast masks',
    masks.size,
    '| shore clearance ≥',
    safety,
    'm | centre separation ≥',
    separation,
    'm'
);
