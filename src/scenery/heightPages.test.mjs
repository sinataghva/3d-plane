import { it, expect } from 'vitest';
import {
    heightPages,
    renderedSurface,
    compactElevation,
    elevationAt
} from './heightPages.js';
import { referenceFrame, sharedCoverage } from './referenceFrame.js';
import { readRegions } from '../../scripts/scenery/regions.mjs';
import { scenerySpeed } from '../flight/flightMetrics.js';
import { sceneryBudget } from './sceneryBudget.js';

it('keeps the aircraft datum and double precision across nested charts', () => {
    const all = readRegions(),
        local = all.find((s) => s.id === 'saint-cyr'),
        parent = sharedCoverage(local, all);
    expect(parent.id).toBe('paris');
    expect(sharedCoverage(parent, all)).toBe(parent);
    const small = referenceFrame(local.grid.origin, 118.234),
        large = referenceFrame(parent.grid.origin, 47.144);
    const [s, w, n, e] = local.grid.bounds;
    for (let i = 0; i < 101; i++)
        for (const [a, b] of [
            [s, w + ((e - w) * i) / 100],
            [n, w + ((e - w) * i) / 100],
            [s + ((n - s) * i) / 100, w],
            [s + ((n - s) * i) / 100, e]
        ]) {
            const p = small.local(a, b, 500),
                l = small.geographic(p);
            const v = large.geographic(
                large.local(l.latitude, l.longitude, l.altitude)
            );
            const q = small.local(v.latitude, v.longitude, v.altitude);
            expect(Math.hypot(p.x - q.x, p.z - q.z, p.y - q.y)).toBeLessThan(
                0.001
            );
        }
});
it('packs exact signed decimetres and refuses to round incompatible sources', () => {
    const dem = { size: 2, values: [0, -0.2, 0.3, 1240.7] };
    const packed = compactElevation(dem);
    expect(packed.values.byteLength).toBe(8);
    expect(dem.values.map((_, i) => elevationAt(packed, i))).toEqual(
        dem.values
    );
    for (const h of [10000, 0.0003]) {
        const other = { ...dem, values: [1, 2, 3, h] };
        expect(compactElevation(other)).toBe(other);
    }
    expect(() => compactElevation({ ...dem, size: 3 })).toThrow();
});
it('avoids re-evaluating small height sheets on scattered startup queries', () => {
    const sample = heightPages({
        minX: 0,
        minZ: 0,
        width: 512,
        depth: 512,
        terrainSegments: 512,
        height: (x, z) => x + z
    });
    for (let pass = 0; pass < 2; pass++)
        for (let x = 0; x < 512; x += 32)
            for (let z = 0; z < 512; z += 32) sample(x, z);
    expect(sample.stats().misses).toBe(256);
    expect(sample.stats().bytes).toBeLessThan(1152 * 1024);
});
it('shares exact rendered triangles and evicts bounded pages, even across a 1000 km extent', () => {
    let reads = 0;
    const source = (x, z) => Math.sin(x * 0.17) + z * 0.000043;
    const world = {
        terrainSegments: 32768,
        width: 1048576,
        depth: 1048576,
        minX: -524288,
        minZ: -524288,
        height: (x, z) => {
            reads++;
            return source(x, z);
        }
    };
    const a = renderedSurface(world),
        b = renderedSurface(world);
    expect(a).toBe(b);
    expect(reads).toBe(0);
    const ref = heightPages(world, 2);
    for (let i = -480; i <= 480; i++) {
        for (const offset of [-0.001, 0, 0.001, 26.01]) {
            const x = i * 1024 + offset,
                z = -1024.5;
            const ix = Math.floor(x / 32) * 32,
                iz = Math.floor(z / 32) * 32;
            const gx = (x - world.minX) / 32,
                gz = (z - world.minZ) / 32;
            const u = gx - Math.floor(gx),
                v = gz - Math.floor(gz);
            const h = (dx, dz) =>
                Math.fround(source(ix + 32 * dx, iz + 32 * dz));
            const expected =
                u + v <= 1
                    ? h(0, 0) +
                      u * (h(1, 0) - h(0, 0)) +
                      v * (h(0, 1) - h(0, 0))
                    : h(1, 1) +
                      (1 - u) * (h(0, 1) - h(1, 1)) +
                      (1 - v) * (h(1, 0) - h(1, 1));
            expect(ref(x, z)).toBe(expected);
            expect(a(x, z)).toBe(expected);
        }
    }
    expect(a.stats().pages).toBe(96);
    expect(ref.stats().pages).toBe(2);
    expect(ref(-480 * 1024, 0)).toBe(a(-480 * 1024, 0));
});
it('keeps collision memory available while browsing and computes lead in metres per second', () => {
    const b = sceneryBudget(true, 100);
    const busy = b.reserve(100, 0, true),
        s = b.safety.reserve(1024, 512, true);
    expect(b.stats().contactPendingBytes).toBe(1536);
    s.ready();
    s.release();
    busy.release();
    expect(b.stats()).toMatchObject({
        contactPendingBytes: 0,
        contactBytes: 0,
        streamBytes: 0
    });
    expect(scenerySpeed({ aircraft: 'cessna', speed: 2 })).toBe(50);
    expect(scenerySpeed({ aircraft: 'rafale', speed: 2 })).toBe(120);
});
