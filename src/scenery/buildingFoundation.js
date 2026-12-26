import * as THREE from 'three';
import { clipToTerrain } from './groundDetail.js';

/** @typedef {{width:number,depth:number,terrainSegments?:number,terrainRows?:number,minX:number,minZ:number,height:(x:number,z:number)=>number}} Ground */
/** @type {WeakMap<Ground, WeakMap<object, number>>} */
const bases = new WeakMap();

/** Foundation for buildings: a level floor above the highest rendered
 * terrain point in the footprint, including terrain vertices inside large hangars.
 * @param {import('./geography.js').GeoFeature} f @param {Ground} world */
export function buildingBase(f, world) {
    const original = world.height(f.points[0][0], f.points[0][1]);
    let cache = bases.get(world);
    if (!cache) bases.set(world, (cache = new WeakMap()));
    const saved = cache.get(f);
    if (saved !== undefined) return saved;
    // A linear triangle reaches its maximum at a footprint vertex.
    // Most houses fit inside one DEM triangle, so skip clipping and a
    // second triangulation in that case. Keep the exact path for ridges.
    const segments = world.terrainSegments ?? 256;
    const sx = world.width / segments,
        sz = world.depth / (world.terrainRows ?? segments);
    const gx = (f.points[0][0] - world.minX) / sx,
        gz = (f.points[0][1] - world.minZ) / sz;
    const col = Math.floor(gx),
        row = Math.floor(gz);
    const lower = gx - col + gz - row <= 1;
    if (
        col >= 0 &&
        col < segments &&
        row >= 0 &&
        row < (world.terrainRows ?? segments) &&
        f.points.every(([x, z]) => {
            const u = (x - world.minX) / sx - col,
                v = (z - world.minZ) / sz - row;
            return (
                u >= 0 &&
                v >= 0 &&
                u <= 1 &&
                v <= 1 &&
                (lower ? u + v <= 1 : u + v >= 1)
            );
        })
    ) {
        const sample = (/** @type {number} */ dx, /** @type {number} */ dz) =>
            Math.fround(
                world.height(
                    world.minX + (col + dx) * sx,
                    world.minZ + (row + dz) * sz
                )
            );
        const start = lower ? sample(0, 0) : sample(1, 1);
        const dx = (lower ? sample(1, 0) : sample(0, 1)) - start;
        const dz = (lower ? sample(0, 1) : sample(1, 0)) - start;
        let highest = original;
        for (const [x, z] of f.points) {
            const u = (x - world.minX) / sx - col,
                v = (z - world.minZ) / sz - row;
            highest = Math.max(
                highest,
                start + (lower ? u : 1 - u) * dx + (lower ? v : 1 - v) * dz
            );
        }
        cache.set(f, highest);
        return highest;
    }
    const rings = [f.points, ...f.holes].map((r) => r.slice(0, -1));
    const vectors = rings.map((r) =>
        r.map(([x, z]) => new THREE.Vector2(x, z))
    );
    const points = rings.flat();
    let base = original;
    // Minimal fixtures without a rendered grid still use footprint elevations.
    if (!(world.width > 0 && world.depth > 0)) {
        for (const [x, z] of points) base = Math.max(base, world.height(x, z));
    } else {
        for (const triangle of THREE.ShapeUtils.triangulateShape(
            vectors[0],
            vectors.slice(1)
        )) {
            for (const [x, z] of clipToTerrain(
                triangle.map((i) => points[i]),
                world
            )) {
                const gx = Math.max(
                    0,
                    Math.min(segments - 1e-6, (x - world.minX) / sx)
                );
                const gz = Math.max(
                    0,
                    Math.min(segments - 1e-6, (z - world.minZ) / sz)
                );
                const ix = Math.floor(gx),
                    iz = Math.floor(gz),
                    fx = gx - ix,
                    fz = gz - iz;
                const h = (
                    /** @type {number} */ dx,
                    /** @type {number} */ dz
                ) =>
                    Math.fround(
                        world.height(
                            world.minX + (ix + dx) * sx,
                            world.minZ + (iz + dz) * sz
                        )
                    );
                const y =
                    fx + fz <= 1
                        ? h(0, 0) +
                          (h(1, 0) - h(0, 0)) * fx +
                          (h(0, 1) - h(0, 0)) * fz
                        : h(1, 1) +
                          (h(0, 1) - h(1, 1)) * (1 - fx) +
                          (h(1, 0) - h(1, 1)) * (1 - fz);
                base = Math.max(base, y);
            }
        }
    }
    cache.set(f, base);
    return base;
}
