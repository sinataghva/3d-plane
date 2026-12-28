import { expect, test } from 'vitest';
import { BufferGeometry, MeshLambertMaterial } from 'three';
import { reliefGrid } from './distantTerrain.js';
import { createTerrainTiles } from './terrainTiles.js';
import { FADE_END, RELIEF_END, VIEW_FAR } from '../rendering/visibility.js';

const span = 4096,
    world = {
        minX: -206848,
        minZ: -190464,
        width: 103 * span,
        depth: 93 * span,
        terrainHeight: () => {
            throw Error('Distant terrain must not query flight terrain');
        },
        coarseTerrainHeight: () => 0
    };
const height = (x, z) => (Math.sin(x / 600) + Math.cos(z / 400)) * 155;
const centre = { x: world.minX + 49 * span, z: world.minZ + 48 * span };
test('far window covers the entire fade at every corner and reuses its buffers', () => {
    const grid = reliefGrid(world, height);
    const { geometry, origin } = grid;
    const pos = geometry.attributes.position;
    const index = geometry.index;
    const noTiles = () => false;
    for (const eye of [
        centre,
        { x: centre.x - 0.01, z: centre.z - 0.01 },
        { x: world.minX, z: world.minZ },
        { x: world.minX + world.width, z: world.minZ + world.depth },
        centre
    ]) {
        grid.update(eye, noTiles);
        expect(geometry.attributes.position).toBe(pos);
        expect(geometry.index).toBe(index);
        expect(
            Math.min(
                eye.x - origin.x,
                eye.z - origin.z,
                origin.x + pos.getX(pos.count - 1) - eye.x,
                origin.z + pos.getZ(pos.count - 1) - eye.z
            )
        ).toBeGreaterThan(FADE_END);
        expect(geometry.drawRange.count).toBe(index.count);
    }
    const before = [index.version, pos.version];
    grid.update({ ...centre, x: centre.x + 100 }, noTiles);
    expect([index.version, pos.version]).toEqual(before);
    expect(VIEW_FAR).toBeGreaterThan(FADE_END);
    expect(4 * span).toBeGreaterThan(RELIEF_END);
});
test('local morph lands on the same distant triangles across translated tile edges', () => {
    const grid = reliefGrid(world, height);
    const local = new BufferGeometry();
    grid.update(centre, () => false);
    const pos = grid.geometry.attributes.position;
    const side = Math.sqrt(pos.count);
    grid.bake(local, 49, 48);
    const attr = local.attributes.reliefHeight;
    const at = (x, z) => attr.getX(z * 65 + x);
    for (const [x, z] of [
        [0, 0],
        [64, 32],
        [56, 64],
        [64, 64],
        [8, 8]
    ]) {
        const index = (80 + z / 8) * side + 80 + x / 8;
        expect(at(x, z)).toBe(pos.getY(index));
    }
    expect(at(4, 4)).toBeCloseTo((at(8, 0) + at(0, 8)) / 2, 4);
    expect(at(6, 6)).toBeCloseTo((at(8, 0) + at(0, 8) + 2 * at(8, 8)) / 4, 4);
    const edge = Array.from({ length: 65 }, (_, z) => at(64, z));
    grid.bake(local, 50, 48);
    expect(local.attributes.reliefHeight).toBe(attr);
    expect(Array.from({ length: 65 }, (_, z) => at(0, z))).toEqual(edge);
});
test('each admitted page replaces exactly its own patch, including equal-count swaps', () => {
    const grid = reliefGrid(world, height);
    const geo = grid.geometry;
    grid.update(centre, () => false);
    const full = geo.drawRange.count;
    grid.update(centre, (x, z) => x === 49 && z === 48);
    const first = geo.index.array.slice(0, geo.drawRange.count);
    grid.update(centre, (x, z) => x === 50 && z === 48);
    expect(geo.drawRange.count).toBe(first.length);
    expect(first.some((i, k) => i !== geo.index.array[k])).toBe(true);
    const tiles = createTerrainTiles(world, new MeshLambertMaterial(), {
        mobile: true,
        bake: grid.bake
    });
    for (let i = 0; i < 22; i++) {
        tiles.update({ position: { ...centre, y: 900 } }, 700);
        grid.update(centre, tiles.visible);
        expect(geo.drawRange.count + tiles.stats().active * 8 * 8 * 6).toBe(
            full
        );
    }
    expect(tiles.stats().active).toBe(81);
    tiles.dispose();
    grid.update(centre, tiles.visible);
    expect(geo.drawRange.count).toBe(full);
});
