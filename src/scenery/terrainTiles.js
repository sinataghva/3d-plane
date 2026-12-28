import * as THREE from 'three';
import {
    CELLS as N,
    STRIDE as H,
    PARENT,
    triangleHeight
} from './terrainFormat.js';

/** @typedef {{values:Float32Array,revision:number,mask?:Uint8Array}} HeightPage */
/** @typedef {{minX:number,minZ:number,width:number,depth:number,terrainHeight:(x:number,z:number)=>number,coarseTerrainHeight?:(x:number,z:number)=>number}} TileWorld */
/** @typedef {{bake?:(g:THREE.BufferGeometry,x:number,z:number)=>void,radius?:number,span?:number,mobile?:boolean,maxBuilds?:number,budget?:import('./sceneryBudget.js').Budget,page?:(x:number,z:number)=>HeightPage|undefined,parent?:(x:number,z:number)=>HeightPage|undefined,covered?:(x:number,z:number)=>boolean}} Options */
const V = N + 1,
    count = V * V;
const duration = 0.35;
const baseBytes = count * (3 + 3 + 2 + 4) * 4 + N * N * 6 * 2;

// The fine diagonal must agree with the SW–NE ground-contact interpolation.
// Keep a fine rim even between coarse neighbours. In the next ring, fan
// triangles through the diagonal midpoint to absorb every hanging edge post.
// No index depends on the asynchronous arrival or LOD of another mesh.
/** @param {boolean} coarse */
function faces(coarse) {
    const ids = [];
    /** @param {number} a @param {number} step */
    function quad(a, step) {
        const b = a + step,
            d = a + step * V;
        ids.push(a, d, b, b, d, d + step);
    }
    for (let z = 0; z < N; z += 2)
        for (let x = 0; x < N; x += 2) {
            const a = z * V + x,
                distance = Math.min(x, z, N - x - 2, N - z - 2);
            if (!coarse || distance === 0) {
                quad(a, 1);
                quad(a + 1, 1);
                quad(a + V, 1);
                quad(a + V + 1, 1);
            } else if (distance === 2) {
                const rim = [a];
                if (z === 2) rim.push(a + 1);
                rim.push(a + 2);
                if (x === N - 4) rim.push(a + 2 + V);
                rim.push(a + 2 + 2 * V);
                if (z === N - 4) rim.push(a + 1 + 2 * V);
                rim.push(a + 2 * V);
                if (x === 2) rim.push(a + V);
                for (let i = 0; i < rim.length; i++)
                    ids.push(a + V + 1, rim[(i + 1) % rim.length], rim[i]);
            } else quad(a, 2);
        }
    return Uint16Array.from(ids);
}
const fine = faces(false),
    coarse = faces(true);

// At the coarse endpoint every redundant interior post lies on its parent
// triangle. Substituting indices then changes neither the surface nor the
// silhouette. Boundary samples retain their true heights throughout.
const offset = new Uint16Array(count);
for (let z = 1; z < N; z++)
    for (let x = 1; x < N; x++) {
        offset[z * V + x] = Math.abs((z % 2) * V - (x % 2));
    }

/** @param {THREE.Material} material @param {import('./sceneryBudget.js').Lease} lease */
function createSlot(material, lease) {
    const geometry = new THREE.BufferGeometry();
    /** @param {string} name @param {number} n */
    function add(name, n) {
        const attribute = new THREE.BufferAttribute(
            new Float32Array(count * n),
            n
        );
        geometry.setAttribute(name, attribute);
        return attribute;
    }
    const position = add('position', 3),
        normal = add('normal', 3),
        uv = add('uv', 2);
    const index = new THREE.BufferAttribute(new Uint16Array(fine.length), 1);
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    lease?.ready();
    return {
        mesh,
        lease,
        position,
        normal,
        uv,
        index,
        target: new Float32Array(count * 4),
        tx: 0,
        tz: 0,
        revision: /** @type {number|undefined} */ (undefined),
        detailed: false,
        remaining: 0,
        dirty: false
    };
}
/** @typedef {ReturnType<typeof createSlot>} Slot */

/** @param {Slot} slot @param {TileWorld} world @param {number} span */
function place(slot, world, span) {
    const x0 = slot.tx * span,
        z0 = slot.tz * span;
    slot.mesh.position.set(world.minX + x0, 0, world.minZ + z0);
    for (let z = 0, k = 0; z <= N; z++)
        for (let x = 0; x <= N; x++, k++) {
            const dx = x0 + (x * span) / N,
                dz = z0 + (z * span) / N;
            slot.position.setXYZ(k, (x * span) / N, 0, (z * span) / N);
            slot.uv.setXY(k, dx / world.width, 1 - dz / world.depth);
        }
    slot.uv.needsUpdate = true;
    slot.mesh.name = 'terrain-' + slot.tx + '-' + slot.tz;
}

/** @param {Slot} slot @param {Float32Array} samples @param {number} span @param {boolean} coast */
function setSurface(slot, samples, span, coast) {
    if (samples.length !== H * H)
        throw RangeError('Expected a 64-cell height page with one halo ring');
    const y = (2 * span) / N;
    for (let z = 0, k = 0; z <= N; z++)
        for (let x = 0; x <= N; x++, k += 4) {
            const i = (z + 1) * H + x + 1;
            let nx = samples[i - 1] - samples[i + 1],
                nz = samples[i - H] - samples[i + H];
            // Flattened shoreline cells form steps along diagonal cliffs.
            // Horn's 1:2:1 gradient smooths their lighting using the existing
            // halo. Preserve every height for water and ground contact.
            if (coast) {
                const a = samples[i - H - 1] - samples[i + H + 1],
                    b = samples[i + H - 1] - samples[i - H + 1];
                nx = (2 * nx + a + b) * 0.25;
                nz = (2 * nz + a - b) * 0.25;
            }
            const inverse = 1 / Math.sqrt(nx * nx + y * y + nz * nz);
            slot.target[k] = samples[i];
            slot.target[k + 1] = nx * inverse;
            slot.target[k + 2] = y * inverse;
            slot.target[k + 3] = nz * inverse;
        }
}

/** @param {Slot} slot @param {number} seconds */
function blend(slot, seconds) {
    const { target, position, normal, index, mesh } = slot;
    const weight = seconds >= slot.remaining ? 1 : seconds / slot.remaining;
    slot.remaining = Math.max(0, slot.remaining - seconds);
    // A replacement between two coarse surfaces needs no temporary
    // promotion. Refinement promotes before the first post moves and
    // coarsening drops the extra faces after the final post settles.
    const retainFine =
        mesh.geometry.drawRange.count === fine.length && slot.remaining > 0;
    const indices = slot.detailed || retainFine ? fine : coarse;
    if (mesh.geometry.drawRange.count !== indices.length) {
        index.array.set(indices);
        index.needsUpdate = true;
        mesh.geometry.setDrawRange(0, indices.length);
    }
    for (let i = 0; i < count; i++) {
        const delta = slot.detailed ? 0 : offset[i];
        const a = (i - delta) * 4,
            b = (i + delta) * 4;
        for (let c = 0; c < 4; c++) {
            const to = (target[a + c] + target[b + c]) * 0.5;
            const data = c === 0 ? position.array : normal.array;
            const j = i * 3 + (c === 0 ? 1 : c - 1);
            data[j] = weight === 1 ? to : data[j] + (to - data[j]) * weight;
        }
    }
    slot.dirty = true;
}

// The finer source owns an edge during page replacement. Copy from the
// longer resident at equal resolution so late arrivals follow the existing
// surface, including its halo-derived normals. Resolve corners separately.
/** @param {Slot} a @param {Slot} b */
function preferred(a, b) {
    if ((a.revision === undefined) !== (b.revision === undefined))
        return a.revision !== undefined ? a : b;
    return a.remaining <= b.remaining ? a : b;
}
/** @param {Slot} dest @param {number} d @param {Slot} src @param {number} s */
function copyPost(dest, d, src, s) {
    const a = dest.normal.array,
        b = src.normal.array;
    if (
        dest.position.getY(d) === src.position.getY(s) &&
        a[3 * d] === b[3 * s] &&
        a[3 * d + 1] === b[3 * s + 1] &&
        a[3 * d + 2] === b[3 * s + 2]
    )
        return;
    dest.position.setY(d, src.position.getY(s));
    dest.normal.copyAt(d, src.normal, s);
    dest.dirty = true;
}
/** @param {Slot} a @param {Slot} b @param {number} step @param {number} end */
function join(a, b, step, end) {
    const src = preferred(a, b),
        dest = src === a ? b : a;
    for (let i = step; i < N * step; i += step)
        copyPost(
            dest,
            i + (dest === a ? end : 0),
            src,
            i + (src === a ? end : 0)
        );
}

/** Rolling terrain for regular, page-aligned charts. The caller owns the
 * ground material, coarse coverage and DEM requests. Only resident pages
 * are queried here. pixels is focalPixels(camera, drawingCanvas).
 * @param {TileWorld} world @param {THREE.Material} material @param {Options} [options] */
export function createTerrainTiles(world, material, options = {}) {
    const {
        radius = 4,
        span = 4096,
        page,
        covered,
        budget,
        maxBuilds = options.mobile ? 4 : 8
    } = options;
    const slotBytes = baseBytes + (options.bake ? count * 4 : 0);
    const cols = world.width / span,
        rows = world.depth / span;
    if (
        !Number.isInteger(cols) ||
        !Number.isInteger(rows) ||
        cols < 1 ||
        rows < 1 ||
        !Number.isInteger(radius) ||
        radius < 0
    )
        throw RangeError('Expected a page-aligned terrain grid');
    const group = new THREE.Group();
    group.name = 'Rolling terrain';
    const capacity =
        Math.min(cols, 2 * radius + 1) * Math.min(rows, 2 * radius + 1);
    /** @type {{x:number,z:number}[]} */
    const order = [];
    for (let z = -radius; z <= radius; z++)
        for (let x = -radius; x <= radius; x++) order.push({ x, z });
    // Reflect the traversal into the camera quadrant. The first four
    // admissions then cover all sides of a runway crossing a tile corner,
    // even on the first frame with the smaller mobile budget.
    /** @param {{x:number,z:number}} tile */
    const distance = (tile) => (tile.x - 0.25) ** 2 + (tile.z - 0.25) ** 2;
    order.sort((a, b) => distance(a) - distance(b));
    const active = /** @type {Map<number,Slot>} */ (new Map());
    const spare = /** @type {Slot[]} */ ([]);
    let builds = 0,
        reuses = 0,
        deferrals = 0,
        disposed = false;
    const scratch = new Float32Array(H * H);
    const lattice = new Float32Array(H * H);
    // Copy only the 8x8 parent patch plus endpoints and halo. Reading the
    // parent's halo prevents a hole when its neighbour has yet to arrive.
    /** @param {number} tx @param {number} tz */
    function fallback(tx, tz) {
        const parent = options.parent?.(tx, tz);
        const cells = N / PARENT;
        const x0 = (tx % PARENT) * cells,
            z0 = (tz % PARENT) * cells;
        const sample = world.coarseTerrainHeight ?? world.terrainHeight;
        for (let z = 0; z < cells + 3; z++)
            for (let x = 0; x < cells + 3; x++)
                lattice[z * H + x] = parent
                    ? parent.values[(z0 + z) * H + x0 + x]
                    : sample(
                          world.minX +
                              span *
                                  THREE.MathUtils.clamp(
                                      tx + (x - 1) / cells,
                                      0,
                                      cols
                                  ),
                          world.minZ +
                              span *
                                  THREE.MathUtils.clamp(
                                      tz + (z - 1) / cells,
                                      0,
                                      rows
                                  )
                      );
        for (let z = 0; z < H; z++)
            for (let x = 0; x < H; x++)
                scratch[z * H + x] = triangleHeight(
                    lattice,
                    (x - 1) / PARENT,
                    (z - 1) / PARENT
                );
        return scratch;
    }

    /** @param {number} x @param {number} z */
    function get(x, z) {
        return x < 0 || x >= cols || z < 0 || z >= rows
            ? undefined
            : active.get(x + z * cols);
    }
    function stitch() {
        for (const a of active.values()) {
            const { tx, tz } = a;
            const right = get(tx + 1, tz),
                bottom = get(tx, tz + 1);
            if (right && (a.dirty || right.dirty)) join(a, right, V, N);
            if (bottom && (a.dirty || bottom.dirty)) join(a, bottom, 1, V * N);
        }
        for (const a of active.values()) {
            if (!a.dirty) continue;
            for (let z = a.tz; z <= a.tz + 1; z++)
                for (let x = a.tx; x <= a.tx + 1; x++) {
                    const cells = [
                        get(x, z),
                        get(x - 1, z),
                        get(x, z - 1),
                        get(x - 1, z - 1)
                    ];
                    let src = a;
                    for (const cell of cells)
                        if (cell) src = preferred(cell, src);
                    const i = (z - src.tz) * V * N + (x - src.tx) * N;
                    for (const cell of cells)
                        if (cell && cell !== src)
                            copyPost(
                                cell,
                                (z - cell.tz) * V * N + (x - cell.tx) * N,
                                src,
                                i
                            );
                }
        }
        for (const slot of active.values())
            if (slot.dirty) {
                slot.position.needsUpdate = slot.normal.needsUpdate = true;
                slot.mesh.geometry.computeBoundingSphere();
                slot.dirty = false;
            }
    }

    /** @param {number} x */
    const column = (x) =>
        THREE.MathUtils.clamp(Math.floor((x - world.minX) / span), 0, cols - 1);
    /** @param {number} z */
    const row = (z) =>
        THREE.MathUtils.clamp(Math.floor((z - world.minZ) / span), 0, rows - 1);

    /** @param {{position:{x:number,y:number,z:number}}} camera @param {number} pixels
     * @param {{x:number,z:number}} [focus] @param {number} [dt] @param {{x:number,z:number}} [pilot] */
    function update(
        camera,
        pixels,
        focus = camera.position,
        dt = 1 / 60,
        pilot
    ) {
        if (disposed) return;
        const eye = camera.position;
        const cx = column(eye.x),
            cz = row(eye.z);
        const px = pilot ? column(pilot.x) : cx,
            pz = pilot ? row(pilot.z) : cz;
        const dual = px !== cx || pz !== cz;
        const east = eye.x >= world.minX + (cx + 0.5) * span ? 1 : -1;
        const south = eye.z >= world.minZ + (cz + 0.5) * span ? 1 : -1;
        // A held follow camera borrows extra slots only for non-overlap.
        // Keep the aircraft's meshes intact without submitting hidden draws.
        /** @param {number} x @param {number} z */
        const inView = (x, z) =>
            Math.abs(x - cx) <= radius && Math.abs(z - cz) <= radius;
        for (const [key, slot] of active) {
            slot.mesh.visible = inView(slot.tx, slot.tz);
            if (
                slot.mesh.visible ||
                (dual &&
                    Math.abs(slot.tx - px) <= radius &&
                    Math.abs(slot.tz - pz) <= radius)
            )
                continue;
            active.delete(key);
            slot.mesh.name = '';
            slot.revision = undefined;
            spare.push(slot);
        }
        let built = 0,
            changed = false;
        // Build visible tiles first. A moving aircraft can introduce a
        // new strip of hidden tiles within the same per-frame work budget.
        for (let pass = 0; pass <= Number(dual); pass++) {
            const visible = pass === 0;
            for (const { x, z } of order) {
                const tx = (visible ? cx : px) + x * east,
                    tz = (visible ? cz : pz) + z * south;
                if (!visible && inView(tx, tz)) continue;
                if (tx < 0 || tz < 0 || tx >= cols || tz >= rows) continue;
                const key = tx + tz * cols;
                let slot = active.get(key);
                const fresh = !slot;
                const data = page?.(tx, tz);
                const coast = (data?.mask?.length ?? 0) > 1;
                const replace =
                    fresh || (data && slot?.revision !== data.revision);
                if (
                    replace &&
                    built < maxBuilds &&
                    (data || !covered || covered(tx, tz))
                ) {
                    if (!slot) {
                        slot = spare.pop();
                        if (slot) reuses++;
                        else {
                            const lease =
                                budget?.geometry.reserve(slotBytes, 0, true) ??
                                null;
                            if (budget && !lease) {
                                // Under pressure give the active view a mesh
                                // back. The pinned height data remains available.
                                deferrals++;
                                if (!visible) continue;
                                for (const [id, hidden] of active) {
                                    if (hidden.mesh.visible) continue;
                                    active.delete(id);
                                    slot = hidden;
                                    reuses++;
                                    break;
                                }
                                if (!slot) continue;
                            } else {
                                slot = createSlot(material, lease);
                                group.add(slot.mesh);
                            }
                        }
                        active.set(key, slot);
                        slot.tx = tx;
                        slot.tz = tz;
                        slot.mesh.visible = visible;
                        place(slot, world, span);
                        options.bake?.(slot.mesh.geometry, tx, tz);
                    }
                    setSurface(
                        slot,
                        data?.values ?? fallback(tx, tz),
                        span,
                        coast
                    );
                    slot.revision = data?.revision;
                    slot.remaining = duration;
                    builds++;
                    built++;
                }
                if (!slot) continue;
                const mx = world.minX + (tx + 0.5) * span,
                    mz = world.minZ + (tz + 0.5) * span;
                const dx = Math.max(0, Math.abs(eye.x - mx) - span / 2),
                    dz = Math.max(0, Math.abs(eye.z - mz) - span / 2);
                const dy = eye.y - slot.target[Math.floor(count / 2) * 4];
                const projected =
                    (pixels * (span / N)) /
                    Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
                const contact =
                    Math.abs(focus.x - mx) <= span / 2 + 800 &&
                    Math.abs(focus.z - mz) <= span / 2 + 800;
                // A coarser triangle can bridge a narrow inlet and lift
                // the water texture up a cliff. Only mixed shore pages
                // need the original topology all the way to the horizon.
                const detailed =
                    contact ||
                    coast ||
                    (visible
                        ? projected > (slot.detailed && !fresh ? 7 : 9)
                        : !fresh && slot.detailed);
                if (slot.detailed !== detailed) {
                    slot.detailed = detailed;
                    slot.remaining = duration;
                }
                if (slot.remaining > 0) {
                    blend(slot, fresh || contact ? duration : Math.max(0, dt));
                    changed = true;
                }
            }
        }
        if (changed) stitch();
        // Reclaim the temporary extension as the two windows converge.
        while (spare.length && active.size + spare.length > capacity) {
            const slot = spare.pop();
            if (!slot) break;
            group.remove(slot.mesh);
            slot.mesh.geometry.dispose();
            slot.lease?.release();
        }
    }
    function stats() {
        let retained = 0,
            triangles = 0,
            fineCount = 0,
            fallbackCount = 0,
            blending = 0;
        for (const slot of active.values()) {
            if (!slot.mesh.visible) {
                retained++;
                continue;
            }
            triangles += slot.mesh.geometry.drawRange.count / 3;
            if (slot.detailed) fineCount++;
            if (slot.revision === undefined) fallbackCount++;
            if (slot.remaining > 0) blending++;
        }
        const allocated = active.size + spare.length;
        return {
            active: active.size - retained,
            retained,
            capacity: capacity + retained,
            allocated,
            bytes: allocated * slotBytes,
            triangles,
            fine: fineCount,
            fallback: fallbackCount,
            blending,
            builds,
            reuses,
            deferrals
        };
    }
    function dispose() {
        disposed = true;
        for (const slot of [...active.values(), ...spare]) {
            slot.mesh.geometry.dispose();
            slot.lease?.release();
        }
        active.clear();
        spare.length = 0;
        group.clear();
    }
    /** @param {number} x @param {number} z */
    const visible = (x, z) => !!get(x, z)?.mesh.visible;
    return { group, update, dispose, stats, visible };
}
