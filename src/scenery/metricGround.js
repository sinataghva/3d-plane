import { focalPixels } from './projectedDetail.js';
import { elevationAt } from './heightPages.js';
import { isStructuredBridge } from './roadStructures.js';
import * as THREE from 'three';
import {
    createDetailIndex,
    detailRegion,
    paintFeature,
    paintLandTint,
    TEMPERATE_PALETTE
} from '../map/detailMap.js';
import { parisCartography } from '../map/parisCartography.js';
import { createGroundAtlas } from './groundAtlas.js';

const meters = [9, 5, 3, 1],
    count = 7,
    samples = 7,
    tileSize = 260;
const lookup = count * samples;
const radius = Math.floor(count / 2);
// For the two aerial layers, horizontal reach limits the rolling window.
// Vertical distance counts less here because the shader separately tests
// metres per screen pixel. Fog still uses the full line-of-sight distance.
const aerial = { finest: 5, heightScale: 0.23 };
/** @typedef {{x:number,y:number,z:number}} Position */
/** @typedef {import('./geography.js').Geography} World */
/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {{key:string,level:number,x:number,z:number,score:number}} Tile */
/** @param {number} level @param {number} x @param {number} z */
const key = (level, x, z) => level + '/' + x + '/' + z;

/** Bound mobile refinement reach without changing the map's texel size.
 * The shader fades out at 1.95 times this focal length per metre/texel.
 * Standard and High reach roughly 500 m and 590 m on the finest layer.
 * @param {number} focal @param {boolean} mobile @param {string} tier */
export function groundFocal(focal, mobile, tier) {
    if (!mobile) return focal;
    if (tier === 'standard') return Math.min(focal, 256);
    if (tier === 'high') return Math.min(focal, 304);
    return focal;
}

/** Signed metric cells. Scanning is independent of total map area.
 * @param {Pick<World,'minX'|'maxX'|'minZ'|'maxZ'>} world @param {Position} p
 * @param {Position} dir @param {number} altitude @param {number} focal
 * @param {number} density @param {Map<string,unknown>} residents
 * @param {number} [aerialFocal] */
export function groundTargets(
    world,
    p,
    dir,
    altitude,
    focal,
    density,
    residents,
    aerialFocal = focal
) {
    /** @type {Tile[]} */
    const list = [];
    // Give the near layers their original slots on approach. As the 3 m
    // layer starts fading, let 5 m tiles enter the pool centre-first.
    const nearLimit = 3 * Math.min(focal * 1.95, 256 * 2.68);
    const transition = THREE.MathUtils.smoothstep(
        altitude / Math.max(1, nearLimit),
        0.4,
        0.95
    );
    for (const [level, m] of meters.entries()) {
        if (m === aerial.finest && !transition) continue;
        const span = m * 256,
            ox = Math.floor(p.x / span) - radius,
            oz = Math.floor(p.z / span) - radius;
        const wide = m >= aerial.finest;
        const height = wide ? altitude * aerial.heightScale : altitude;
        const pixels = wide ? aerialFocal : focal;
        const padding = Math.min(130, span * 0.25);
        const reach = Math.min(2.78 * span, 2.1 * pixels * m) + padding;
        const fog = 1.76 / density + padding;
        if (height > reach || altitude > fog) continue;
        const horizontalSq = Math.min(
            reach * reach - height * height,
            fog * fog - altitude * altitude
        );
        for (let x = ox; x < ox + count; x++)
            for (let z = oz; z < oz + count; z++) {
                if (
                    (x + 1) * span <= world.minX ||
                    (z + 1) * span <= world.minZ ||
                    x * span >= world.maxX ||
                    z * span >= world.maxZ
                )
                    continue;
                const dx = (x + 0.5) * span - p.x,
                    dz = (z + 0.5) * span - p.z;
                const nearSq =
                    Math.max(0, Math.abs(dx) - span / 2) ** 2 +
                    Math.max(0, Math.abs(dz) - span / 2) ** 2;
                if (nearSq > horizontalSq) continue;
                const dot = dir.x * dx + dir.z * dz - dir.y * altitude;
                if (
                    dot < -0.68 * span &&
                    nearSq + altitude ** 2 > (0.85 * span) ** 2
                )
                    continue;
                const id = key(level, x, z),
                    d = Math.hypot(dx, dz, altitude);
                list.push({
                    key: id,
                    x,
                    z,
                    level,
                    score:
                        (wide ? Math.hypot(dx, dz, height) : d) / span -
                        (0.95 * dot) / Math.max(1, d) +
                        (wide ? 0 : level - 2) * 0.2 +
                        (m === aerial.finest ? (1 - transition) * 2.5 : 0) -
                        (residents.has(id) ? 0.32 : 0)
                });
            }
    }
    return list.sort((a, b) => a.score - b.score);
}

/** Equivalent to createReliefCanvas with a single upload instead of
 * hundreds of thousands of canvas draw calls at departure.
 * @param {World} world */
function shadeMap(world) {
    const canvas = document.createElement('canvas');
    const { size: n } = world.dem;
    canvas.width = canvas.height = n - 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    const image = ctx.createImageData(n - 1, n - 1),
        out = image.data;
    let p = 0;
    for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
            const k = j * n + i,
                shade =
                    (elevationAt(world.dem, k + 1) +
                        elevationAt(world.dem, k + n) -
                        2 * elevationAt(world.dem, k)) *
                    0.014;
            out[p++] = shade > 0 ? 10 : 255;
            out[p++] = shade > 0 ? 24 : 255;
            out[p++] = shade > 0 ? 18 : 230;
            out[p++] = Math.min(0.16, Math.abs(shade)) * 255;
        }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

/** @param {World} world @param {THREE.MeshLambertMaterial} material
 * @param {THREE.WebGLRenderer} renderer @param {THREE.Camera} camera
 * @param {THREE.Scene} scene @param {NonNullable<ReturnType<typeof import('./groundPages.js').groundPages>>} pages */
export function metricGround(world, material, renderer, camera, scene, pages) {
    const mobile =
        navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches;
    const city = world.data.city;
    // Reserve room for eight retained source sheets and three decodes
    // when painting from a pre-rendered 1024² map pyramid.
    const paris = parisCartography(world, true);
    const overhead =
        (paris ? 11 * 1024 ** 2 * 4 : 0) +
        4 *
            (tileSize ** 2 +
                (world.dem.size - 1) ** 2 +
                (city?.tint ? city.tint.width * city.tint.height : 0) +
                lookup ** 2 * meters.length);
    // Reserve the CPU backing and painting scratch before allocating. Leave
    // headroom for incoming vector pages and shrink the working set first.
    let columns = mobile ? 8 : 10;
    /** @type {import('./sceneryBudget.js').Lease|undefined} */
    let lease;
    while (city?.budget && columns > 0) {
        lease = city.budget.reserve(overhead + 4 * (columns * tileSize) ** 2);
        if (lease) break;
        columns = columns > 4 ? columns - 2 : 0;
    }
    const time = (material.userData.cloudTime = { value: 0 });
    if (!columns) {
        // A missing refinement is safe. Keep paging the coarse image.
        material.userData.ground = true;
        return {
            reset() {},
            /** @param {number[][]} [bounds] */
            invalidate(bounds) {
                void bounds;
            },
            dispose() {
                pages.dispose();
            },
            stats: () => ({
                ...pages.stats(),
                groundTextureReady: true,
                groundTexturePending: 0,
                groundTextureResolution: 0,
                groundTextureBytes: 0,
                groundTextureUploads: 0,
                groundTextureMaxWorkMs: 0,
                groundTextureWorkMs: 0
            }),
            /** @param {Position} p @param {string} quality @param {number} delta */
            update(p, quality, delta) {
                time.value += Math.min(0.1, delta);
                pages.update(p);
            }
        };
    }
    const sz = columns * tileSize;
    const staging = document.createElement('canvas');
    staging.width = staging.height = tileSize;
    const context = staging.getContext('2d', { alpha: false });
    if (!context) throw Error('Missing ground staging canvas');
    const ctx = context;
    const atlas = createGroundAtlas(sz, staging, renderer);
    atlas.texture.anisotropy = 1;
    const pixels = new Uint8Array(lookup * lookup * meters.length * 4);
    const table = new THREE.DataTexture(pixels, lookup, lookup * meters.length);
    table.minFilter = table.magFilter = THREE.LinearFilter;
    table.needsUpdate = true;
    const origins = meters.map(() => new THREE.Vector2()),
        view = new THREE.Vector3(500, 0.00016, 500);
    material.userData.metric = {
        map: atlas.texture,
        table,
        origins,
        view,
        columns,
        count,
        samples,
        tileSize,
        aerial,
        meters
    };
    const palette = detailRegion(world) ?? TEMPERATE_PALETTE;
    const index = createDetailIndex(
        world,
        city?.index?.mapWidth ?? 512 * 32,
        false,
        true
    );
    const relief = shadeMap(world);
    const bytes = overhead + 4 * sz ** 2;
    lease?.ready();
    const order = new WeakMap(),
        boxes = new WeakMap();
    const pool = Array.from({ length: columns * columns }, (_, idx) => ({
        idx,
        id: '',
        weight: 0,
        t: 0,
        level: 0,
        x: 0,
        z: 0,
        dirty: false,
        bridges: /** @type {number[][]} */ ([])
    }));
    /** @type {Map<string,typeof pool[number]>} */
    const residents = new Map();
    /** @type {Map<string,Tile>} */
    let wants = new Map();
    /** @type {{tile:Tile,layers:Feature[][],layer:number,item:number,bridges:number[][]}|undefined} */
    let pending;
    const direction = new THREE.Vector3();
    let next = 0,
        dirty = true,
        uploads = 0,
        uploadBytes = 0,
        evicted = 0,
        work = 0,
        peakWork = 0,
        cursor = 0,
        closed = false,
        altitude = 0,
        low = false;
    /** @param {Tile} tile */
    function prepare(tile) {
        const scale = 1 / meters[tile.level],
            x = (tile.x * 256) / scale,
            z = (tile.z * 256) / scale;
        const a = x - 2 / scale,
            b = z - 2 / scale,
            c = x + 258 / scale,
            d = z + 258 / scale;
        const ids = index.tiles([a, b, c, d]);
        if (!ids.length) return;
        if (!paris) {
            let ready = true;
            for (const id of ids)
                if (
                    !index.ensure(id) &&
                    (!index.failed(id) || !index.buckets[id])
                )
                    ready = false;
            if (!ready) return;
        }
        ctx.fillStyle = palette.soil;
        ctx.fillRect(0, 0, tileSize, tileSize);
        const resolution = world.width * scale;
        if (
            paris &&
            !paris.draw(
                ctx,
                resolution,
                x,
                z,
                resolution > 12500 ? 32 : resolution > 6000 ? 16 : 8
            )
        )
            return;
        /** @type {number[][]} */
        const bridges = [];
        const layers = index.buckets[ids[0]].map((_, layer) => {
            /** @type {Map<string,Feature>} */
            const seen = new Map();
            for (const id of ids)
                for (const f of index.buckets[id][layer]) {
                    if (seen.has(f.id)) continue;
                    let bounds = boxes.get(f);
                    if (!bounds) {
                        let left = Infinity,
                            top = Infinity,
                            right = -Infinity,
                            bottom = -Infinity;
                        for (const [px, pz] of f.points) {
                            left = Math.min(px, left);
                            top = Math.min(pz, top);
                            right = Math.max(px, right);
                            bottom = Math.max(pz, bottom);
                        }
                        const pad = Math.max(30, f.width || 0);
                        boxes.set(
                            f,
                            (bounds = [
                                left - pad,
                                top - pad,
                                right + pad,
                                bottom + pad
                            ])
                        );
                    }
                    if (
                        bounds[0] <= c &&
                        bounds[2] >= a &&
                        bounds[1] <= d &&
                        bounds[3] >= b
                    ) {
                        seen.set(f.id, f);
                        if (f.line && isStructuredBridge(f))
                            bridges.push(bounds);
                    }
                }
            return [...seen.values()].sort(
                (a, b) =>
                    (order.get(a) ?? index.sourceOrder.get(a) ?? Infinity) -
                    (order.get(b) ?? index.sourceOrder.get(b) ?? Infinity)
            );
        });
        return { tile, layers, bridges, layer: 0, item: 0 };
    }
    /** @param {number} now @param {number} deadline */
    function paint(now, deadline) {
        while (
            cursor < world.data.features.length &&
            performance.now() < deadline
        ) {
            const f = world.data.features[cursor++];
            if (paris ? f.kind === 'runway' : f.kind !== 'building') {
                order.set(f, cursor);
                index.add(f);
            }
        }
        if (cursor < world.data.features.length || !wants.size) return;
        if (!pending) {
            let waits = 0;
            // A distant bridge can dirty a large tile. Give newly visible
            // ground priority, but refresh stale underpainting regularly.
            const ordered = [...wants.values()].filter((tile) => {
                const slot = residents.get(tile.key);
                return !slot || slot.dirty;
            });
            if (uploads % 4 !== 0)
                ordered.sort(
                    (a, b) =>
                        a.score -
                        b.score +
                        (residents.has(a.key) ? 1 : 0) -
                        (residents.has(b.key) ? 1 : 0)
                );
            for (const tile of ordered) {
                // Limit speculation to avoid evicting an unfinished tile's inputs.
                pending = prepare(tile);
                if (pending) break;
                if (++waits >= 2 || performance.now() >= deadline) return;
            }
        }
        if (!pending) return;
        const { tile, layers } = pending;
        const scale = 1 / meters[tile.level],
            x = (tile.x * 256) / scale,
            z = (tile.z * 256) / scale;
        while (pending.layer < layers.length) {
            const layer = layers[pending.layer];
            while (pending.item < layer.length) {
                if ((pending.item & 15) === 0 && performance.now() >= deadline)
                    return;
                paintFeature(ctx, layer[pending.item++], scale, x, z, palette);
            }
            paintLandTint(ctx, world, pending.layer, scale, x, z);
            pending.layer++;
            pending.item = 0;
        }
        let slot = residents.get(tile.key) ?? pool.find((r) => !r.id);
        if (!slot)
            slot = pool
                .filter((r) => !wants.has(r.id) && r.weight <= 0)
                .sort((a, b) => a.t - b.t)[0];
        if (!slot) return;
        if (slot.id !== tile.key) {
            if (slot.id) {
                residents.delete(slot.id);
                evicted++;
            }
            slot.id = tile.key;
            slot.weight = 0;
        }
        Object.assign(slot, {
            x: tile.x,
            z: tile.z,
            level: tile.level,
            t: now,
            dirty: false,
            bridges: pending.bridges
        });
        ctx.drawImage(
            relief,
            (world.minX - x) * scale + 2,
            (world.minZ - z) * scale + 2,
            world.width * scale,
            world.depth * scale
        );
        uploadBytes += atlas.upload(
            (slot.idx % columns) * tileSize,
            Math.floor(slot.idx / columns) * tileSize,
            tileSize,
            tileSize
        );
        residents.set(tile.key, slot);
        uploads++;
        dirty = true;
        pending = undefined;
    }
    // Keep a one-tile border around the visible fade table. Each active
    // slot writes its weight once. Adjacent samples then share the same
    // numbers without generating string keys in the inner loop.
    const pitch = count + 2;
    const weights = new Float64Array(meters.length * pitch * pitch);
    // Duplicate the lesser of the two fade weights along every shared
    // boundary. A missing neighbour only exposes the coarser parent locally.
    function sync() {
        weights.fill(0);
        for (const { x, z, level, weight } of residents.values()) {
            const col = x - origins[level].x + 1,
                row = z - origins[level].y + 1;
            if (row >= 0 && row < pitch && col >= 0 && col < pitch)
                weights[(level * pitch + row) * pitch + col] = weight;
        }
        pixels.fill(0);
        for (const slot of residents.values()) {
            const { x, z, level, weight } = slot;
            if (!weight) continue;
            const col = x - origins[level].x,
                row = z - origins[level].y;
            if (row < 0 || row >= count || col < 0 || col >= count) continue;
            const center = (level * pitch + row + 1) * pitch + col + 1;
            for (let j = 0; j < samples; j++)
                for (let i = 0; i < samples; i++) {
                    const dx = i === 0 ? -1 : i === samples - 1 ? 1 : 0,
                        dz = j === 0 ? -1 : j === samples - 1 ? 1 : 0;
                    const a =
                        dx || dz
                            ? Math.min(
                                  weight,
                                  weights[center + dx],
                                  weights[center + dz * pitch],
                                  weights[center + dz * pitch + dx]
                              )
                            : weight;
                    const off =
                        4 *
                        (((level * count + row) * samples + j) * lookup +
                            col * samples +
                            i);
                    pixels[off] = (slot.idx % columns) * 24;
                    pixels[off + 1] = Math.floor(slot.idx / columns) * 24;
                    pixels[off + 2] = Math.round(255 * a);
                    pixels[off + 3] = 255;
                }
        }
        table.needsUpdate = true;
        dirty = false;
    }
    function reset() {
        pending = undefined;
        residents.clear();
        wants.clear();
        for (const slot of pool) {
            slot.id = '';
            slot.weight = 0;
        }
        index.releaseLocal();
        sync();
        next = 0;
    }
    return {
        reset,
        /** @param {number[][]} [bounds] */
        invalidate(bounds) {
            /** @param {{x:number,z:number,level:number}} tile */
            const touches = (tile) => {
                const s = 256 * meters[tile.level],
                    x = tile.x * s,
                    z = tile.z * s,
                    m = 2 * meters[tile.level];
                return (
                    !bounds ||
                    bounds.some(
                        (b) =>
                            b[0] <= x + s + m &&
                            b[2] >= x - m &&
                            b[1] <= z + s + m &&
                            b[3] >= z - m
                    )
                );
            };
            // Only bridges change the painted road underlay. Most cells
            // contain ordinary roads and can safely keep their existing art.
            /** @param {number[][]} bridges */
            const changed = (bridges) =>
                !bounds ||
                bridges.some((rect) =>
                    bounds.some(
                        (b) =>
                            rect[0] <= b[2] &&
                            rect[2] >= b[0] &&
                            rect[1] <= b[3] &&
                            rect[3] >= b[1]
                    )
                );
            for (const slot of residents.values())
                if (touches(slot) && changed(slot.bridges)) slot.dirty = true;
            if (pending && touches(pending.tile) && changed(pending.bridges))
                pending = undefined;
        },
        dispose() {
            closed = true;
            reset();
            paris?.dispose();
            table.dispose();
            atlas.dispose();
            pages.dispose();
            lease?.release();
            staging.width = staging.height = relief.width = relief.height = 0;
            index.buckets.length = index.streets.length = 0;
        },
        stats() {
            let queued = 0,
                closePending = 0,
                close = 0;
            for (const tile of wants.values()) {
                const slot = residents.get(tile.key);
                if (!slot || slot.dirty) {
                    queued++;
                    if (meters[tile.level] === 1) closePending++;
                }
            }
            for (const tile of wants.values())
                if (meters[tile.level] === 1 && residents.has(tile.key))
                    close++;
            // Upper bound at nadir. The fragment shader further reduces
            // this with slant distance, surface derivatives and edge fades.
            const strength = (/** @type {number} */ m) => {
                const limit = Math.min(view.x * 1.95, 256 * 2.68) * m;
                return low || closed
                    ? 0
                    : (1 -
                          THREE.MathUtils.smoothstep(
                              altitude,
                              limit * 0.52,
                              limit
                          )) *
                          (1 -
                              THREE.MathUtils.smoothstep(
                                  altitude * view.y,
                                  0.86,
                                  1.76
                              ));
            };
            return {
                ...pages.stats(),
                groundMetric: true,
                groundMetersPerPixel: meters,
                groundTextureCapacity: pool.length,
                groundTextureEvictions: evicted,
                groundTextureReady:
                    low || cursor === world.data.features.length,
                groundTexturePending: queued,
                groundTextureTiles: residents.size,
                groundCloseTiles: close,
                groundClosePending: closePending,
                groundTextureResolution: Math.round(world.width / 3),
                groundCloseResolution: Math.round(world.width),
                groundTextureGenerated: uploads,
                groundTextureUploads: uploads,
                groundTextureUploadBytes: uploadBytes,
                groundTextureStrength: strength(3),
                groundCloseStrength: strength(1),
                groundTextureBytes: closed ? 0 : bytes,
                groundTextureWorkMs: work,
                groundTextureMaxWorkMs: peakWork
            };
        },
        /** @param {Position} p @param {string} quality @param {number} delta */
        update(p, quality, delta) {
            if (closed) return;
            const now = performance.now(),
                dt = Math.max(0, Math.min(0.1, delta));
            time.value += dt;
            pages.update(p);
            if (quality === 'low') {
                if (!low) reset();
                low = true;
                return;
            }
            low = false;
            // Use one projection for both page requests and the shader fade.
            const projected = focalPixels(camera, renderer.domElement);
            const focal = groundFocal(projected, mobile, scene.userData.tier);
            const density =
                scene.fog instanceof THREE.FogExp2
                    ? Math.max(
                          scene.fog.density,
                          scene.userData.groundDensity ?? 0
                      )
                    : 0.00015;
            // Keep the 1 and 3 m mobile limits. For aerial tiles allow
            // enough reach to fill the existing window on a dense screen.
            const aerialFocal = Math.max(focal, Math.min(projected, 352));
            view.set(focal, density, aerialFocal);
            altitude = Math.max(0, p.y - world.height(p.x, p.z));
            if (now >= next) {
                camera.getWorldDirection(direction);
                for (const [l, m] of meters.entries()) {
                    const ox = Math.floor(p.x / (256 * m)) - radius,
                        oz = Math.floor(p.z / (256 * m)) - radius;
                    if (origins[l].x !== ox || origins[l].y !== oz)
                        dirty = true;
                    origins[l].set(ox, oz);
                }
                const list = groundTargets(
                    world,
                    p,
                    direction,
                    altitude,
                    focal,
                    density,
                    residents,
                    aerialFocal
                );
                wants = new Map(
                    list
                        .slice(0, pool.length - 4)
                        .map((tile) => [tile.key, tile])
                );
                if (pending && !wants.has(pending.tile.key))
                    pending = undefined;
                next = now + 85;
            }
            for (const slot of residents.values()) {
                const old = slot.weight;
                if (wants.has(slot.id)) {
                    slot.t = now;
                    slot.weight = Math.min(1, old + dt * 2.7);
                } else slot.weight = Math.max(0, old - dt * 3.1);
                if (old !== slot.weight) dirty = true;
            }
            paint(now, now + 2);
            if (dirty) sync();
            work = performance.now() - now;
            peakWork = Math.max(peakWork, work);
        }
    };
}
