import { schedulePage, pageStats } from './pageScheduler.js';
import { fetchPage } from './delivery.js';
import { openDirectory } from './featureDirectory.js';
import { openCollisionPages } from './collisionPages.js';
import { createMiniMapPages } from './miniMapPages.js';
import { loadGroundPages } from './groundPages.js';
import { skylineBlocks } from './buildingLod.js';
import { PACK, COLLISION, HORIZON } from './spatial.js';
/** @typedef {{x:number,z:number,y?:number}} Position */
/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {Record<string, Feature[]>} Blocks */
/** @typedef {{[key:string]:any}} Streets */
/** @typedef {{edges:[number,string,string,string,number,number,number[][],boolean?][]}} Lanes */
/** @typedef {ReturnType<typeof createCityStream>} CityStream */
export const cityPath =
    import.meta.env.BASE_URL + import.meta.env.VITE_CITY_PATH;

// Some static hosts supply Content-Encoding as well as a .gz extension.
/** @param {string} url @param {AbortSignal} [signal] */
export async function unpack(url, signal) {
    const r = await fetchPage(url + '.gz', signal);
    if (!r.ok || !r.body) throw Error('Missing scenery: ' + url);
    return /gzip/i.test(r.headers.get('Content-Encoding') || '')
        ? r
        : new Response(r.body.pipeThrough(new DecompressionStream('gzip')));
}

// The compiler records uncompressed sizes for directory and flight packs.
// Reject truncation and stop an incorrect response at the reserved size,
// before handing the result to the JSON or skyline decoder.
/** @param {Response} response @param {number} bytes */
async function readSized(response, bytes) {
    if (!response.body) throw Error('Missing scenery payload');
    const reader = response.body.getReader(),
        data = new Uint8Array(bytes);
    let offset = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > bytes) {
            await reader.cancel();
            throw Error('Oversized scenery payload');
        }
        data.set(value, offset);
        offset += value.length;
    }
    if (offset !== bytes) throw Error('Incomplete scenery payload');
    return data.buffer;
}

/** @param {Response} response @param {number} bytes */
async function readJson(response, bytes) {
    if (!bytes) return response.json();
    const raw = await readSized(response, bytes);
    return JSON.parse(new TextDecoder().decode(raw));
}

/** @param {ArrayBuffer} buffer */
export function cityCollision(buffer) {
    const words = new Int16Array(buffer);
    const view = new DataView(buffer);
    const cells = new Map();
    for (let i = 0; i < words.length; ) {
        const length = (words[i + 2] & 65535) + (words[i + 3] << 16);
        if (length < 0 || i + 4 + length > words.length)
            throw Error('Invalid city collision cell');
        cells.set(words[i] + ',' + words[i + 1], i + 4);
        i += 4 + length;
    }
    /** @param {number} x @param {number} z @param {number} y */
    return (x, z, y) => {
        const col = Math.floor(x / COLLISION),
            row = Math.floor(z / COLLISION);
        let i = cells.get(col + ',' + row);
        if (i === undefined) return false;
        const end = i + (words[i - 2] & 65535) + (words[i - 1] << 16);
        const dx = col * COLLISION * 10,
            dz = row * COLLISION * 10;
        while (i < end) {
            const height = view.getFloat64(i * 2, true);
            const rings = words[i + 4];
            i += 5;
            let hit = false;
            for (let r = 0; r < rings; r++) {
                const n = words[i++] * 2;
                if (y < height && (r === 0 || hit)) {
                    let inside = false;
                    for (let a = i, b = i + n - 2; a < i + n; b = a, a += 2) {
                        const ax = (words[a] + dx) / 10,
                            az = (words[a + 1] + dz) / 10,
                            bx = (words[b] + dx) / 10,
                            bz = (words[b + 1] + dz) / 10;
                        if (
                            az > z !== bz > z &&
                            x < ((bx - ax) * (z - az)) / (bz - az) + ax
                        )
                            inside = !inside;
                    }
                    hit = r === 0 ? inside : !inside;
                }
                i += n;
            }
            if (hit) return true;
        }
        return false;
    };
}

/** @param {string} url @param {boolean} compact @param {import("./sceneryBudget.js").Budget} budget */
export async function loadCity(url, compact, budget, gpu = false) {
    /** @param {number} size */
    async function image(size) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = url + size + '.webp';
        await img.decode();
        return img;
    }
    // Keep one decoded overview. Scaling an <img> past half resolution
    // can trigger another synchronous WebP decode on the first zoom.
    /** @param {number} size */
    async function decoded(size) {
        if (typeof createImageBitmap !== 'function') return image(size);
        const response = await fetch(url + size + '.webp');
        if (!response.ok) throw Error('Unable to load ground surface');
        return createImageBitmap(await response.blob());
    }
    // Keep one canvas for terrain uploads, including after device recovery.
    async function ground() {
        const size = compact ? 3072 : 4096;
        const bitmap = await decoded(size);
        if (!('close' in bitmap)) return bitmap;
        try {
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d', { alpha: false });
            if (!ctx) return image(size);
            ctx.drawImage(bitmap, 0, 0);
            return canvas;
        } finally {
            bitmap.close();
        }
    }
    const payload = unpack(url + 'region').then((r) => r.json());
    const [
        { region, life, manifest, counts, land, packBytes, directory },
        { safety, collision },
        surface,
        overview
    ] = await Promise.all([
        payload,
        payload.then(async ({ collisionIndex, collisionBytes }) => {
            if (collisionIndex) {
                const safety = await openCollisionPages(
                    url,
                    collisionIndex,
                    cityCollision,
                    budget
                );
                return { safety, collision: safety.collision };
            }
            const raw = await (await unpack(url + 'collision')).arrayBuffer();
            if (raw.byteLength !== collisionBytes)
                throw Error('Incorrect collision index length');
            return { safety: undefined, collision: cityCollision(raw) };
        }),
        gpu ? loadGroundPages(url, budget) : ground(),
        decoded(2048)
    ]);
    let tint;
    if (land) {
        tint = new Image();
        tint.src = land;
        await tint.decode();
    }
    const available = new Set(/** @type {string[]} */ (manifest));
    const index = openDirectory(
        directory,
        available,
        packBytes,
        (name, signal, priority, bytes) =>
            schedulePage(priority, signal, async () =>
                readJson(await unpack(url + name, signal), bytes)
            )
    );
    const stream = createCityStream(
        url,
        available,
        collision,
        surface,
        overview,
        counts,
        tint,
        budget,
        packBytes,
        safety,
        index,
        region.radarColumns
    );
    region.buildingStream = stream;
    region.city = stream;
    return { region, life };
}

/** @param {string} url @param {Set<string>} available
 * @param {(x:number,z:number,y:number)=>boolean|undefined} collision
 * @param {HTMLImageElement | HTMLCanvasElement} surface @param {HTMLImageElement | ImageBitmap} overview
 * @param {{trees:number,buildings:number}} counts
 * @param {HTMLImageElement} [tint] @param {import('./sceneryBudget.js').Budget} [budget] @param {Record<string,number>} [packBytes] @param {Awaited<ReturnType<typeof openCollisionPages>>} [safety] @param {ReturnType<typeof openDirectory>} [index]
 * @param {number} [radarColumns] */
export function createCityStream(
    url,
    available,
    collision,
    surface,
    overview,
    counts,
    tint,
    budget,
    packBytes = {},
    safety,
    index,
    radarColumns
) {
    const minimap = radarColumns
        ? createMiniMapPages(url, radarColumns, budget)
        : undefined;
    /** @typedef {{apply:(value:any)=>()=>void, lease?:import("./sceneryBudget.js").Lease,drop?:()=>void,until:number,controller?:AbortController,ready?:any}} Task */
    /** @type {Map<string,Task>} */
    const tasks = new Map();
    /** @type {Map<string,number>} */
    const retry = new Map();
    /** @type {Map<string,(value:any)=>()=>void>} */
    const handlers = new Map();
    const deferred = new Set();
    /** @param {string} name @param {Task} task */
    function remove(name, task) {
        task.controller?.abort();
        task.drop?.();
        task.lease?.release();
        tasks.delete(name);
    }
    let closed = false,
        latency = 600,
        requests = 0,
        failures = 0;
    let revision = 0,
        lastX = Infinity,
        lastZ = Infinity,
        previewX = Infinity,
        previewZ = Infinity,
        lastRange = 0,
        lastTraffic = false,
        next = 0;
    /** @type {Map<string,number>} */
    let wanted = new Map();
    /** @param {string} name @param {AbortSignal} signal */
    async function read(name, signal, size = 0) {
        requests++;
        try {
            const priority = name.startsWith('m')
                ? 'map'
                : name.startsWith('r') || name.startsWith('t')
                  ? 'detail'
                  : 'flight';
            const value = await schedulePage(priority, signal, async () => {
                const r = await unpack(url + name, signal);
                return name.startsWith('h')
                    ? skylineBlocks(
                          size
                              ? await readSized(r, size)
                              : await r.arrayBuffer()
                      )
                    : readJson(r, size);
            });
            retry.delete(name);
            return value;
        } catch {
            if (!signal.aborted) {
                failures++;
                retry.set(name, performance.now() + 2500);
                if (retry.size > 128)
                    retry.delete(retry.keys().next().value ?? '');
            }
            return null;
        }
    }
    /** @param {Position} p @param {number} radius @param {string} layer @param {number} penalty */
    function include(p, radius, layer, penalty) {
        if (!handlers.has(layer)) return;
        const span = layer === 'h' || layer === 'a' ? HORIZON : PACK;
        for (
            let x = Math.floor((p.x - radius) / span);
            x <= Math.floor((p.x + radius) / span);
            x++
        )
            for (
                let z = Math.floor((p.z - radius) / span);
                z <= Math.floor((p.z + radius) / span);
                z++
            ) {
                const name = layer + x + ',' + z;
                if (
                    index
                        ? index.packSize(name) === undefined
                        : !available.has(name)
                )
                    continue;
                const d = Math.hypot(
                    Math.max(0, Math.abs(p.x - x * span - span / 2) - span / 2),
                    Math.max(0, Math.abs(p.z - z * span - span / 2) - span / 2)
                );
                if (d <= radius)
                    wanted.set(
                        name,
                        Math.min(wanted.get(name) ?? Infinity, d + penalty)
                    );
            }
    }
    /** @param {Position} p @param {number} range @param {boolean} traffic
     * @param {Position} [velocity] @param {Position} [pilot] @param {Position|null} [followPreview] */
    function update(p, range, traffic, velocity, pilot, followPreview) {
        if (closed) return;
        const now = performance.now();
        if (
            revision !== (index?.revision ?? 0) ||
            now >= next ||
            Math.hypot(p.x - lastX, p.z - lastZ) > 180 ||
            (followPreview
                ? Math.hypot(
                      followPreview.x - previewX,
                      followPreview.z - previewZ
                  ) >
                  PACK / 3
                : previewX !== Infinity) ||
            range !== lastRange ||
            traffic !== lastTraffic
        ) {
            revision = index?.revision ?? 0;
            next = now + 350;
            const relocated = Math.hypot(p.x - lastX, p.z - lastZ) > PACK;
            lastX = p.x;
            lastZ = p.z;
            previewX = followPreview?.x ?? Infinity;
            previewZ = followPreview?.z ?? Infinity;
            lastRange = range;
            lastTraffic = traffic;
            wanted.clear();
            deferred.clear();
            const reach = Math.sqrt(Math.max(0, range ** 2 - (p.y ?? 0) ** 2));
            // Skyline pages are cheap and must arrive before the full footprint
            // retires. Do not fetch a layer if the backend has no consumer.
            const horizon = Math.sqrt(
                Math.max(0, (range + 6300) ** 2 - (p.y ?? 0) ** 2)
            );
            if (horizon) include(p, horizon, 'h', 300);
            include(p, range + 2300, 'a', 150);
            include(p, reach + 1100, 'b', 0);
            include(p, 3100, 's', 0);
            if (traffic) include(p, 2600, 't', 500);
            if (velocity) {
                const lead = Math.min(
                    3 + latency / 1000,
                    3800 / Math.max(1, Math.hypot(velocity.x, velocity.z))
                );
                const ahead = {
                    x: p.x + velocity.x * lead,
                    z: p.z + velocity.z * lead
                };
                include(ahead, reach + 500, 'b', 750);
                if (horizon) include(ahead, horizon, 'h', 1400);
                include(ahead, 2600, 's', 750);
                if (traffic) include(ahead, 2100, 't', 1000);
            }
            if (pilot && Math.hypot(p.x - pilot.x, p.z - pilot.z) > 1800) {
                include(pilot, 1600, 'b', 1200);
                include(pilot, 1500, 's', 1200);
            }
            if (followPreview) {
                // One optional window behind the active view's near pages.
                // Leave the reserved quarter of the pool for pilot coverage.
                include(followPreview, PACK, 'b', 2500);
                include(followPreview, PACK, 's', 2500);
                include(followPreview, PACK, 'h', 2700);
            }
            wanted = new Map([...wanted].sort((a, b) => a[1] - b[1]));
            for (const [name, task] of tasks) {
                if (wanted.has(name)) {
                    task.until = now + 2400;
                    continue;
                }
                if (
                    !relocated &&
                    task.drop &&
                    task.until > now &&
                    tasks.size <= wanted.size + 14
                )
                    continue;
                remove(name, task);
            }
        }
        let busy = 0;
        for (const t of tasks.values()) if (!t.drop) busy++;
        const deadline = now + 1;
        for (const name of wanted.keys()) {
            const task = tasks.get(name);
            if (task) {
                if (task.ready && performance.now() < deadline) {
                    task.drop = task.apply(task.ready);
                    task.ready = undefined;
                    task.lease?.ready();
                }
                continue;
            }
            if (busy >= 4 || (retry.get(name) ?? 0) > now) continue;
            const apply = handlers.get(name[0]);
            if (!apply) continue;
            if (deferred.has(name)) continue;
            // Decoded numeric arrays plus one transient JSON copy. Retire
            // grace-period pages first when a close request needs room.
            const size = index?.packSize(name) ?? packBytes[name] ?? 0,
                near = (wanted.get(name) ?? Infinity) <= 2200;
            const resident = (name.startsWith('h') ? 2 : 3) * size;
            let lease = budget?.reserve(resident, size, near);
            if (budget && !lease && near) {
                for (const [key, old] of tasks) {
                    if (wanted.has(key)) continue;
                    remove(key, old);
                    lease = budget.reserve(resident, size, true);
                    if (lease) break;
                }
            }
            if (budget && !lease) {
                deferred.add(name);
                continue;
            }
            const controller = new AbortController();
            busy++;
            /** @type {Task} */
            const entry = { apply, lease, controller, until: now + 2400 };
            tasks.set(name, entry);
            read(name, controller.signal, size).then((value) => {
                if (tasks.get(name) !== entry) return;
                if (!value) {
                    remove(name, entry);
                    return;
                }
                latency =
                    0.8 * latency +
                    0.2 * Math.min(3000, performance.now() - now);
                entry.ready = value;
                entry.controller = undefined;
            });
        }
    }
    return {
        url,
        budget,
        safety,
        minimap,
        collision,
        surface,
        overview,
        tint,
        counts,
        update,
        read,
        available,
        index,
        /** @param {string} key */ canRead(key) {
            return !closed && (retry.get(key) ?? 0) <= performance.now();
        },
        /** @param {string} layer @param {(value:any)=>()=>void} apply */
        register(layer, apply) {
            handlers.set(layer, apply);
            next = 0;
        },
        laneIndex:
            /** @type {ReturnType<typeof import('./groundLanes.js').groundLaneIndex>|undefined} */ (
                undefined
            ),
        /** @param {Feature[]} features */
        groundRoads(features) {
            return handlers.get('r')?.(features);
        },
        trafficReady() {
            for (const [name, priority] of wanted) {
                if (priority > 2200) break;
                if (
                    name.startsWith('t') &&
                    !tasks.get(name)?.drop &&
                    !deferred.has(name) &&
                    !retry.has(name)
                )
                    return false;
            }
            return true;
        },
        stats() {
            return {
                ...safety?.stats(),
                ...index?.stats(),
                ...pageStats(),
                cityRequests: requests,
                cityPacks: tasks.size,
                cityFailures: failures,
                cityPending: [...wanted.keys()].filter(
                    (k) => !deferred.has(k) && !tasks.get(k)?.drop
                ).length
            };
        },
        dispose() {
            closed = true;
            minimap?.dispose();
            if (overview && 'close' in overview) overview.close();
            safety?.dispose();
            index?.dispose();
            for (const [name, task] of tasks) remove(name, task);
            deferred.clear();
            retry.clear();
            handlers.clear();
            wanted.clear();
        }
    };
}
