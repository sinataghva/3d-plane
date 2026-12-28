import { expect, it, vi } from 'vitest';
import { MeshLambertMaterial } from 'three';
import { createTerrainTiles } from './terrainTiles.js';
import { sceneryBudget } from './sceneryBudget.js';

const span = 4096,
    material = new MeshLambertMaterial();
function chart(cols = 2, rows = 2) {
    return {
        minX: -span,
        minZ: -span,
        width: cols * span,
        depth: rows * span,
        terrainHeight: () => {
            throw Error('Unexpected synchronous DEM lookup');
        },
        coarseTerrainHeight: (x, z) => Math.sin(x / 1000) + z / 200
    };
}
function camera(x = 0, z = 0, y = 500) {
    return { position: { x, y, z } };
}
function height(x, z) {
    return Math.fround(
        100 * Math.sin(x * 0.26 + z * 0.13) + 20 * Math.sin((z * x) / 30)
    );
}
function page(tx, tz) {
    return {
        revision: 1,
        values: Float32Array.from({ length: 67 ** 2 }, (_, i) =>
            height(tx * 64 + (i % 67) - 1, tz * 64 + Math.floor(i / 67) - 1)
        )
    };
}
function geo(tiles, tx, tz) {
    return tiles.group.getObjectByName('terrain-' + tx + '-' + tz).geometry;
}
function seam(tiles) {
    for (let i = 0; i < 2; i++)
        for (let axis = 0; axis < 2; axis++) {
            const leftTile = tiles.group.getObjectByName(
                axis ? 'terrain-' + i + '-0' : 'terrain-0-' + i
            );
            const rightTile = tiles.group.getObjectByName(
                axis ? 'terrain-' + i + '-1' : 'terrain-1-' + i
            );
            const a = leftTile.geometry,
                b = rightTile.geometry;
            for (const key of ['position', 'normal', 'uv']) {
                const left = [],
                    right = [];
                for (let j = 0; j <= 64; j++) {
                    const v = j * (axis ? 1 : 65);
                    for (let c = 0; c < a.attributes[key].itemSize; c++) {
                        left.push(
                            (key === 'position'
                                ? leftTile.position.getComponent(c)
                                : 0) +
                                a.attributes[key].getComponent(
                                    v + (axis ? 64 * 65 : 64),
                                    c
                                )
                        );
                        right.push(
                            (key === 'position'
                                ? rightTile.position.getComponent(c)
                                : 0) + b.attributes[key].getComponent(v, c)
                        );
                    }
                }
                expect(left).toEqual(right);
            }
        }
}
function topology(geometry) {
    const edges = new Set(),
        ids = geometry.index.array;
    let area = 0;
    for (let i = 0; i < geometry.drawRange.count; i += 3) {
        const a = ids[i],
            b = ids[i + 1],
            c = ids[i + 2];
        const dy =
            (Math.floor(b / 65) - Math.floor(a / 65)) * ((c % 65) - (a % 65)) -
            (Math.floor(c / 65) - Math.floor(a / 65)) * ((b % 65) - (a % 65));
        if (dy <= 0) throw Error('Flipped or degenerate triangle');
        area += dy / 2;
        for (const [u, v] of [
            [a, b],
            [b, c],
            [c, a]
        ]) {
            if (!edges.delete(v * 4225 + u)) edges.add(u * 4225 + v);
        }
    }
    expect(area).toBe(4096);
    expect(edges.size).toBe(256);
    for (const id of edges) {
        const a = Math.floor(id / 4225),
            b = id % 4225;
        expect(
            (Math.abs(a - b) === 1 && [0, 64].includes(Math.floor(a / 65))) ||
                (Math.abs(a - b) === 65 && [0, 64].includes(a % 65))
        ).toBe(true);
    }
}
it('has opposite shared edges at full and half detail, four-way posts and halo normals', () => {
    const tiles = createTerrainTiles(chart(), material, { page });
    tiles.update(camera(-1600, -1600, 20000), 100);
    expect(tiles.stats().fine).toBe(1);
    seam(tiles);
    const near = geo(tiles, 0, 0),
        far = geo(tiles, 1, 1);
    topology(near);
    topology(far);
    expect(far.drawRange.count).toBeLessThan(near.drawRange.count * 0.45);
    const normal = near.attributes.normal;
    const dx = height(63, 64) - height(65, 64);
    const dz = height(64, 63) - height(64, 65);
    expect(normal.getX(4224)).toBeCloseTo(dx / Math.hypot(dx, 128, dz), 6);
    expect(normal.getZ(4224)).toBeCloseTo(dz / Math.hypot(dx, 128, dz), 6);
    expect(near.attributes.position.getY(33 * 65 + 31)).toBe(height(31, 33));
    expect(near.attributes.uv.getY(0)).toBe(1);
    expect(far.attributes.uv.getX(4224)).toBe(1);
    tiles.dispose();
});

it('morphs projected detail in both directions and keeps contact exact under zoom changes', () => {
    const tiles = createTerrainTiles(chart(), material, { page });
    const eye = camera(-2000, -2000, 10000);
    tiles.update(eye, 200);
    const tile = geo(tiles, 1, 1),
        p = tile.attributes.position;
    const low = (height(94, 96) + height(96, 94)) / 2,
        high = height(95, 95),
        k = 31 * 65 + 31;
    expect(p.getY(k)).toBeCloseTo(low, 4);
    tiles.update(eye, 2000, undefined, 0.175);
    expect(p.getY(k)).toBeCloseTo((low + high) / 2, 4);
    seam(tiles);
    tiles.update(eye, 2000, undefined, 0.175);
    expect(p.getY(k)).toBe(high);
    tiles.update(eye, 200, undefined, 0.175);
    expect(p.getY(k)).toBeCloseTo((low + high) / 2, 4);
    tiles.update(eye, 200, undefined, 0.175);
    expect(p.getY(k)).toBeCloseTo(low, 4);
    expect(tiles.stats().fine).toBe(1);
    tiles.update(eye, 200, { x: 10, z: 10 });
    expect(p.getY(k)).toBe(high);
    expect(tiles.stats().fine).toBe(4);
    tiles.dispose();
});

it('keeps coarse coverage until each replacement arrives and holds it through eviction', () => {
    const world = chart();
    let covered = false;
    const pages = new Map();
    const tiles = createTerrainTiles(world, material, {
        page: (x, z) => pages.get(x + 2 * z),
        covered: () => covered
    });
    const eye = camera(-2100, -2100);
    tiles.update(eye, 1200);
    expect(tiles.stats().active).toBe(0);
    covered = true;
    tiles.update(eye, 1200);
    expect(tiles.stats().fallback).toBe(4);
    seam(tiles);
    const p = geo(tiles, 1, 1).attributes.position,
        k = 32 + 65 * 32;
    const low = p.getY(k);
    pages.set(3, page(1, 1));
    tiles.update(eye, 1200, undefined, 0.175);
    expect(p.getY(k)).toBeCloseTo((low + height(96, 96)) / 2, 4);
    seam(tiles);
    for (const key of [0, 2, 1]) {
        pages.set(key, page(key % 2, Math.floor(key / 2)));
        tiles.update(eye, 1200, undefined, 0.07);
        seam(tiles);
    }
    pages.clear();
    covered = false;
    tiles.update(eye, 1200, undefined, 1);
    seam(tiles);
    expect(p.getY(k)).toBe(height(96, 96));
    expect(tiles.stats().fallback).toBe(0);
    const version = p.version;
    tiles.update(eye, 1200);
    expect(p.version).toBe(version);
    tiles.dispose();
});

it('reuses bounded slots on a rectangular chart, respects admission limits and releases leases', () => {
    const budget = sceneryBudget(true),
        world = chart(520, 14);
    const tiles = createTerrainTiles(world, material, {
        budget,
        mobile: true,
        radius: 1
    });
    const eye = camera(10 * span, 5 * span);
    tiles.update(eye, 700);
    expect(tiles.stats().active).toBe(4);
    tiles.update(eye, 700);
    tiles.update(eye, 700);
    const { bytes } = tiles.stats();
    const before = new Set(tiles.group.children);
    for (const i of [25, 515, 480, 10]) {
        for (let j = 0; j < 3; j++)
            tiles.update(camera(i * span, 5 * span), 700);
        expect(tiles.stats()).toMatchObject({
            active: 9,
            allocated: 9,
            capacity: 9,
            bytes
        });
        expect(tiles.group.children.every((m) => before.has(m))).toBe(true);
    }
    expect(tiles.stats().reuses).toBe(36);
    expect(budget.stats().districtBytes).toBe(bytes);
    const released = vi.fn(),
        materialDispose = vi.fn();
    material.addEventListener('dispose', materialDispose);
    for (const mesh of before)
        mesh.geometry.addEventListener('dispose', released);
    tiles.dispose();
    tiles.dispose();
    expect(released).toHaveBeenCalledTimes(9);
    expect(materialDispose).not.toHaveBeenCalled();
    material.removeEventListener('dispose', materialDispose);
    expect(budget.stats().districtBytes).toBe(0);
    expect(tiles.group.children).toHaveLength(0);
});

it('does no mesh work when the scenery budget denies a reservation', () => {
    const world = chart();
    world.coarseTerrainHeight = vi.fn();
    const budget = sceneryBudget();
    const block = budget.geometry.reserve(
        budget.stats().districtLimit,
        0,
        true
    );
    const tiles = createTerrainTiles(world, material, { budget });
    tiles.update(camera(), 700);
    expect(tiles.stats()).toMatchObject({ allocated: 0, deferrals: 4 });
    expect(world.coarseTerrainHeight).not.toHaveBeenCalled();
    block.release();
    tiles.update(camera(), 700);
    expect(tiles.stats().allocated).toBe(4);
    tiles.dispose();
});

it('interpolates a remote parent halo and keeps vertices local at two thousand kilometres', () => {
    const world = chart(520, 14);
    world.coarseTerrainHeight = world.terrainHeight;
    const tx = 511,
        tz = 7;
    const p = page(Math.floor(tx / 8), Math.floor(tz / 8));
    const tiles = createTerrainTiles(world, material, {
        radius: 0,
        parent: (x, z) => (x === tx && z === tz ? p : undefined)
    });
    const x0 = world.minX + tx * span,
        z0 = world.minZ + tz * span;
    tiles.update(camera(x0 + 100, z0 + 100), 700);
    const mesh = tiles.group.children[0];
    expect(mesh.position.toArray()).toEqual([x0, 0, z0]);
    const { position, normal } = mesh.geometry.attributes;
    expect(position.getX(4224)).toBe(span);
    expect(position.getZ(4224)).toBe(span);
    expect(position.getY(4224)).toBe(height(4096, 64));
    const dx = (height(4095, 64) - height(4097, 64)) / 8;
    const dz = (height(4096, 63) - height(4096, 65)) / 8;
    expect(normal.getX(4224)).toBeCloseTo(dx / Math.hypot(dx, 128, dz), 6);
    expect(normal.getZ(4224)).toBeCloseTo(dz / Math.hypot(dx, 128, dz), 6);
    tiles.dispose();
});

it('covers every side of a contact corner in the first mobile frame after a jump', () => {
    for (const x of [-10, 10])
        for (const z of [-10, 10]) {
            const tiles = createTerrainTiles(chart(14, 14), material, {
                mobile: true,
                page
            });
            tiles.update(camera(5 * span + x, 5 * span + z), 80);
            expect(tiles.stats()).toMatchObject({ active: 4, fine: 4 });
            for (let i = 5; i <= 6; i++)
                for (let j = 5; j <= 6; j++)
                    expect(geo(tiles, i, j).attributes.position.getY(0)).toBe(
                        height(i * 64, j * 64)
                    );
            tiles.dispose();
        }
});

it('keeps pilot meshes out of the follow draw and restores them in one frame without a rebuild', () => {
    const budget = sceneryBudget(true);
    const tiles = createTerrainTiles(chart(64, 24), material, {
        page,
        budget,
        mobile: true
    });
    const eye = camera(10 * span + 100, 10 * span + 100);
    for (let i = 0; i < 22; i++) tiles.update(eye, 700);
    const home = budget.stats().districtBytes;
    const original = new Set(tiles.group.children);
    const pilot = eye.position;
    for (const distance of [3, 20, 3]) {
        const follow = camera(pilot.x + distance * span, pilot.z);
        for (let i = 0; i < 22; i++)
            tiles.update(follow, 700, pilot, 0.1, pilot);
        expect(tiles.stats()).toMatchObject({
            active: 81,
            retained: 9 * Math.min(distance, 9)
        });
        expect(tiles.group.children.filter((m) => m.visible)).toHaveLength(81);
        const builds = tiles.stats().builds;
        tiles.update(eye, 700);
        expect(tiles.stats()).toMatchObject({
            active: 81,
            allocated: 81,
            retained: 0,
            builds
        });
        expect(
            tiles.group.children.every((m) => original.has(m) && m.visible)
        ).toBe(true);
        expect(budget.stats().districtBytes).toBe(home);
    }
    tiles.dispose();
    expect(budget.stats().districtBytes).toBe(0);
});

it('preserves active view coverage when there is no budget for hidden meshes', () => {
    const budget = sceneryBudget(true);
    const tiles = createTerrainTiles(chart(12, 4), material, {
        page,
        budget,
        radius: 1
    });
    const eye = camera(10, 10);
    tiles.update(eye, 700);
    tiles.update(eye, 700);
    const lock = budget.geometry.reserve(
        budget.stats().districtLimit - budget.stats().districtBytes,
        0,
        true
    );
    lock.ready();
    for (let i = 0; i < 3; i++)
        tiles.update(
            camera(span * 7, 10),
            700,
            eye.position,
            0.1,
            eye.position
        );
    expect(tiles.stats()).toMatchObject({
        active: 9,
        allocated: 9,
        retained: 0
    });
    lock.release();
    tiles.dispose();
    expect(budget.stats().districtBytes).toBe(0);
});

it('retains the coastline triangles when inland and open water tiles simplify', () => {
    const tiles = createTerrainTiles(chart(), material, {
        page: (x, z) => ({
            ...page(x, z),
            mask: new Uint8Array(x && z ? 32768 : 1)
        })
    });
    tiles.update(camera(-1600, -1600, 20000), 100);
    expect(tiles.stats().fine).toBe(2);
    expect(geo(tiles, 1, 1).drawRange.count).toBe(
        geo(tiles, 0, 0).drawRange.count
    );
    seam(tiles);
    tiles.dispose();
});

it('smooths stair-step cliff lighting only on mixed shore tiles without changing heights', () => {
    const tiles = createTerrainTiles(chart(), material, {
        page: (x, z) => ({
            revision: 1,
            mask: new Uint8Array(z ? 1 : 32768),
            values: Float32Array.from({ length: 67 ** 2 }, (_, i) => {
                const east = 64 * x + (i % 67) - 1;
                const south = 64 * z + Math.floor(i / 67) - 1;
                return east > 32 + Math.floor(south / 2) ? 128 : 0;
            })
        })
    });
    tiles.update(camera(-1600, -1600), 30000);
    // At (48,32) the centre difference is (-128,128). The row
    // above has shifted one post west. Weighting gives (-128,64).
    const { position, normal } = geo(tiles, 0, 0).attributes;
    const i = 32 * 65 + 48;
    expect(position.getY(i)).toBe(0);
    expect(position.getY(i + 1)).toBe(128);
    expect(normal.getZ(i) / normal.getY(i)).toBeCloseTo(0.5, 6);
    expect(normal.getX(i) / normal.getY(i)).toBeCloseTo(-1, 6);
    // A uniform inland tile keeps the original unweighted difference.
    const inland = geo(tiles, 1, 1).attributes.normal;
    const j = 32 * 65 + 16;
    expect(inland.getZ(j) / inland.getY(j)).toBeCloseTo(1, 6);
    seam(tiles);
    tiles.dispose();
});
