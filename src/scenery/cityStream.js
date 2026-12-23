/** @typedef {{x:number,z:number,y?:number}} Position */
/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @typedef {Record<string, Feature[]>} Blocks */
/** @typedef {{trees?:Record<string,number[]>,[key:string]:any}} Streets */
/** @typedef {{edges:[number,string,string,string,number,number,number[][]][]}} Lanes */
/** @typedef {ReturnType<typeof createCityStream>} CityStream */
export const cityPath =
    import.meta.env.BASE_URL + import.meta.env.VITE_CITY_PATH;

// Some static hosts supply Content-Encoding as well as a .gz extension.
/** @param {string} url @param {AbortSignal} [signal] */
export async function unpack(url, signal) {
    const r = await fetch(url + '.gz', { signal });
    if (!r.ok || !r.body) throw Error('Missing scenery: ' + url);
    return /gzip/i.test(r.headers.get('Content-Encoding') || '')
        ? r
        : new Response(r.body.pipeThrough(new DecompressionStream('gzip')));
}

export async function tehranElevation() {
    return (await unpack(cityPath + 'tehran/elevation')).json();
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
        const col = Math.floor(x / 250),
            row = Math.floor(z / 250);
        let i = cells.get(col + ',' + row);
        if (i === undefined) return false;
        const end = i + (words[i - 2] & 65535) + (words[i - 1] << 16);
        const dx = col * 2500,
            dz = row * 2500;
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

/** @param {string} city @param {boolean} compact */
export async function loadCity(city, compact) {
    const url = cityPath + city + '/';
    async function image(size = 2048) {
        const img = new Image();
        img.src = url + size + '.webp';
        await img.decode();
        return img;
    }
    const [
        { region, life, manifest, counts, land },
        collision,
        surface,
        overview
    ] = await Promise.all([
        unpack(url + 'region').then((r) => r.json()),
        unpack(url + 'collision').then((r) => r.arrayBuffer()),
        image(compact ? 3072 : 4096),
        image()
    ]);
    let tint;
    if (land) {
        tint = new Image();
        tint.src = land;
        await tint.decode();
    }
    region.city = createCityStream(
        url,
        new Set(manifest),
        cityCollision(collision),
        surface,
        overview,
        counts,
        tint
    );
    life.trees = region.city.trees;
    return { region, life };
}

/** @param {string} url @param {Set<string>} available
 * @param {ReturnType<typeof cityCollision>} collision
 * @param {HTMLImageElement} surface @param {HTMLImageElement} overview
 * @param {{trees:number,buildings:number}} counts
 * @param {HTMLImageElement} [tint] */
export function createCityStream(
    url,
    available,
    collision,
    surface,
    overview,
    counts,
    tint
) {
    /** @typedef {{apply:(value:any)=>()=>void, drop?:()=>void,until:number,controller?:AbortController,ready?:any}} Task */
    /** @type {Map<string,Task>} */
    const tasks = new Map();
    /** @type {Map<string,number>} */
    const retry = new Map();
    /** @type {Map<string,(value:any)=>()=>void>} */
    const handlers = new Map();
    let closed = false,
        revision = 0,
        latency = 600,
        requests = 0,
        failures = 0;
    let lastX = Infinity,
        lastZ = Infinity,
        lastRange = 0,
        lastTraffic = false,
        next = 0;
    /** @type {Map<string,number>} */
    let wanted = new Map();
    /** @param {string} name @param {AbortSignal} signal */
    async function read(name, signal) {
        requests++;
        try {
            const r = await unpack(url + name, signal);
            const value = await r.json();
            retry.delete(name);
            return value;
        } catch {
            if (!signal.aborted) {
                failures++;
                retry.set(name, performance.now() + 2500);
            }
            return null;
        }
    }
    /** @param {Position} p @param {number} radius @param {string} layer @param {number} penalty */
    function include(p, radius, layer, penalty) {
        if (!handlers.has(layer)) return;
        for (
            let x = Math.floor((p.x - radius) / 2000);
            x <= Math.floor((p.x + radius) / 2000);
            x++
        )
            for (
                let z = Math.floor((p.z - radius) / 2000);
                z <= Math.floor((p.z + radius) / 2000);
                z++
            ) {
                const name = layer + x + ',' + z;
                if (!available.has(name)) continue;
                const d = Math.hypot(
                    Math.max(0, Math.abs(p.x - x * 2000 - 1000) - 1000),
                    Math.max(0, Math.abs(p.z - z * 2000 - 1000) - 1000)
                );
                if (d <= radius)
                    wanted.set(
                        name,
                        Math.min(wanted.get(name) ?? Infinity, d + penalty)
                    );
            }
    }
    /** @param {Position} p @param {number} range @param {boolean} traffic @param {Position} [velocity] @param {Position} [pilot] */
    function update(p, range, traffic, velocity, pilot) {
        if (closed) return;
        const now = performance.now();
        if (
            now >= next ||
            Math.hypot(p.x - lastX, p.z - lastZ) > 180 ||
            range !== lastRange ||
            traffic !== lastTraffic
        ) {
            next = now + 350;
            lastX = p.x;
            lastZ = p.z;
            lastRange = range;
            lastTraffic = traffic;
            wanted.clear();
            const reach = Math.sqrt(Math.max(0, range ** 2 - (p.y ?? 0) ** 2));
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
                include(ahead, 2600, 's', 750);
                if (traffic) include(ahead, 2100, 't', 1000);
            }
            if (pilot && Math.hypot(p.x - pilot.x, p.z - pilot.z) > 1800) {
                include(pilot, 1600, 'b', 1200);
                include(pilot, 1500, 's', 1200);
            }
            wanted = new Map([...wanted].sort((a, b) => a[1] - b[1]));
            for (const [name, task] of tasks) {
                if (wanted.has(name)) {
                    task.until = now + 2400;
                    continue;
                }
                if (
                    task.drop &&
                    task.until > now &&
                    tasks.size <= wanted.size + 14
                )
                    continue;
                task.controller?.abort();
                task.drop?.();
                tasks.delete(name);
                if (name.startsWith('s')) revision++;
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
                    if (name.startsWith('s')) revision++;
                }
                continue;
            }
            if (busy >= 4 || (retry.get(name) ?? 0) > now) continue;
            const controller = new AbortController();
            const apply = handlers.get(name[0]);
            if (!apply) continue;
            busy++;
            /** @type {Task} */
            const entry = { apply, controller, until: now + 2400 };
            tasks.set(name, entry);
            read(name, controller.signal).then((value) => {
                if (tasks.get(name) !== entry) return;
                if (!value) {
                    tasks.delete(name);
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
        trees: /** @type {Record<string,number[]>} */ ({}),
        collision,
        surface,
        overview,
        tint,
        counts,
        update,
        read,
        available,
        get revision() {
            return revision;
        },
        /** @param {string} key */ canRead(key) {
            return !closed && (retry.get(key) ?? 0) <= performance.now();
        },
        /** @param {string} layer @param {(value:any)=>()=>void} apply */
        register(layer, apply) {
            handlers.set(layer, apply);
            next = 0;
        },
        trafficReady() {
            for (const [name, priority] of wanted) {
                if (priority > 2200) break;
                if (
                    name.startsWith('t') &&
                    !tasks.get(name)?.drop &&
                    !retry.has(name)
                )
                    return false;
            }
            return true;
        },
        stats() {
            return {
                cityRequests: requests,
                cityPacks: tasks.size,
                cityFailures: failures,
                cityPending: [...wanted.keys()].filter(
                    (k) => !tasks.get(k)?.drop
                ).length
            };
        },
        dispose() {
            closed = true;
            for (const t of tasks.values()) {
                t.controller?.abort();
                t.drop?.();
            }
            tasks.clear();
            handlers.clear();
            wanted.clear();
        }
    };
}
