import { HORIZON, PACK } from './spatial.js';

export const DIRECTORY_VERSION = 1;
// Retain the existing map pyramids as a floor. Past 51.2 km add cells
// rather than losing local resolution as the extent increases.
/** @param {number} width */
export const mapColumns = (width) => Math.max(32, 4 * Math.ceil(width / 6400));
/** Limit the lookup fanout of a 2304 m ground patch on small maps.
 * @param {number} width */
export const groundColumns = (width) =>
    width < 5000
        ? 1
        : width < 10000
          ? 4
          : width < 20000
            ? 8
            : width < 40000
              ? 16
              : mapColumns(width);

/** @typedef {{key:string,bytes:number,box:number[],entries?:Record<string,number>}} Node */
/** @typedef {{version:number,mapWidth:number,flight?:Node[],map?:Node[],land?:Node[],labels?:Node[]}} Directory */
/** @typedef {(name:string,signal:AbortSignal,priority:import('./pageScheduler.js').Priority,bytes:number)=>Promise<any>} Reader */
/** @typedef {import('./geography.js').GeoFeature} Feature */
/** @param {number[]} a @param {number[]} b */
function intersects(a, b) {
    return a[0] <= b[2] && a[1] <= b[3] && a[2] >= b[0] && a[3] >= b[1];
}

/** Separate request and LRU limits prevent a distant map pan from
 * displacing a flight directory or its working set of ground polygons.
 * @param {Reader} read @param {number} limit @param {number} parallel
 * @param {import('./pageScheduler.js').Priority} priority */
function cache(read, limit, parallel, priority) {
    /** @type {Map<string,{value:any,bytes:number}>} */
    const pages = new Map();
    /** @type {Map<string,AbortController>} */
    const active = new Map();
    /** @type {Map<string,number>} */
    const retry = new Map();
    let used = 0,
        revision = 0,
        closed = false;
    /** @param {Node} node */
    function lookup(node) {
        const { key, bytes } = node;
        const old = pages.get(key);
        if (old) {
            pages.delete(key);
            pages.set(key, old);
            return old.value;
        }
        if (
            closed ||
            active.size >= parallel ||
            active.has(key) ||
            (retry.get(key) ?? 0) > performance.now()
        )
            return;
        if (
            !/^geo-(branch|sector|land|label)-\d+$/.test(key) ||
            !Number.isSafeInteger(bytes) ||
            bytes <= 0 ||
            bytes > limit
        )
            throw Error('Invalid scenery directory reference');
        const controller = new AbortController();
        active.set(key, controller);
        read(key, controller.signal, priority, bytes)
            .then((result) => {
                if (controller.signal.aborted) return;
                if (
                    result?.key !== key ||
                    result.version !== DIRECTORY_VERSION ||
                    (key.startsWith('geo-sector-')
                        ? !result.items || typeof result.items !== 'object'
                        : !Array.isArray(result.items))
                )
                    throw Error('Incompatible scenery directory page');
                while (pages.size && used + bytes > limit) {
                    const first = pages.entries().next();
                    if (first.done) break;
                    used -= first.value[1].bytes;
                    pages.delete(first.value[0]);
                }
                used += bytes;
                pages.set(key, { value: result.items, bytes });
                retry.delete(key);
                revision++;
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    retry.set(key, performance.now() + 2000);
                    if (retry.size > 64)
                        retry.delete(retry.keys().next().value ?? '');
                }
            })
            .finally(() => {
                if (active.get(key) === controller) active.delete(key);
            });
    }
    return {
        lookup,
        /** @param {Node} node */
        failed: (node) => retry.has(node.key),
        get revision() {
            return revision;
        },
        get bytes() {
            return used;
        },
        clear() {
            for (const controller of active.values()) controller.abort();
            pages.clear();
            active.clear();
            retry.clear();
            used = 0;
        },
        dispose() {
            closed = true;
            this.clear();
        }
    };
}

/** @param {Directory|undefined} directory @param {Set<string>} base
 * @param {Record<string,number>} sizes @param {Reader} read */
export function openDirectory(directory, base, sizes, read) {
    if (directory && directory.version !== DIRECTORY_VERSION)
        throw Error('Unsupported scenery directory');
    // A painted patch can intersect several moving windows. Preserve the
    // original order within a paint layer as neighbouring buckets change.
    /** @type {WeakMap<Feature, number>} */
    const sourceOrder = new WeakMap();
    const flight = cache(read, 512 * 1024, 4, 'flight');
    const ground = cache(read, 6 * 1024 * 1024, 4, 'detail');
    const browse = cache(read, 6 * 1024 * 1024, 2, 'map');

    /** A cold index is unknown until every intersecting branch has answered.
     * @param {Node[]|undefined} rows @param {number[]} box
     * @param {ReturnType<typeof cache>} store @param {(value:any)=>void} add
     * @returns {'pending'|'ready'|'failed'} */
    function visit(rows, box, store, add) {
        let waiting = false,
            failed = false;
        for (const row of rows ?? []) {
            if (!intersects(row.box, box)) continue;
            const data = row.entries ?? store.lookup(row);
            if (!data) {
                waiting = true;
                failed ||= store.failed(row);
                continue;
            }
            if (!row.entries && row.key.startsWith('geo-branch-')) {
                const state = visit(data, box, store, add);
                waiting ||= state !== 'ready';
                failed ||= state === 'failed';
            } else add(data);
        }
        return failed ? 'failed' : waiting ? 'pending' : 'ready';
    }
    /** @param {string} key */
    function packSize(key) {
        if (!directory?.flight)
            return base.has(key) ? (sizes[key] ?? 0) : undefined;
        const scale = ['h', 'a'].includes(key[0]) ? HORIZON : PACK;
        const [x, z] = key
            .slice(1)
            .split(',')
            .map((n) => Math.floor((+n * scale) / 12000));
        let size;
        visit(directory.flight, [x, z, x, z], flight, (entries) => {
            if (Object.hasOwn(entries, key)) size = entries[key];
        });
        return size;
    }
    return {
        mapWidth: directory?.mapWidth,
        get revision() {
            return flight.revision;
        },
        sourceOrder,
        packSize,
        /** @param {string} name @param {number[]} box @param {boolean} isGround */
        tile(name, box, isGround) {
            const store = isGround ? ground : browse;
            const x = Math.floor((box[0] + box[2]) / 24000);
            const z = Math.floor((box[1] + box[3]) / 24000);
            let present = base.has(name);
            const keys = visit(
                directory?.map,
                [x, z, x, z],
                store,
                (entries) => {
                    present ||= Object.hasOwn(entries, name);
                }
            );
            /** @type {[number,Feature][]} */
            const list = [];
            const polygons = visit(directory?.land, box, store, (rows) => {
                for (const row of rows)
                    if (intersects(row[2], box)) {
                        sourceOrder.set(row[1], row[0]);
                        list.push(row);
                    }
            });
            /** @type {{name:string,point:number[],priority:number}[]} */
            const labels = [];
            const places = isGround
                ? 'ready'
                : visit(directory?.labels, box, store, (rows) => {
                      for (const p of rows) {
                          const [x, z] = p.point;
                          if (
                              x >= box[0] &&
                              x < box[2] &&
                              z >= box[1] &&
                              z < box[3]
                          )
                              labels.push({
                                  point: p.point,
                                  name: p.name,
                                  priority: p.kind === 'city' ? 2 : 3
                              });
                      }
                  });
            const ready =
                keys === 'ready' && polygons === 'ready' && places === 'ready';
            return {
                present,
                ready,
                failed:
                    keys === 'failed' ||
                    polygons === 'failed' ||
                    places === 'failed',
                labels,
                land: ready
                    ? list.sort((a, b) => a[0] - b[0]).map((r) => r[1])
                    : []
            };
        },
        releaseMap: browse.clear,
        stats() {
            return {
                directoryBytes: flight.bytes,
                groundVectorBytes: ground.bytes,
                mapVectorBytes: browse.bytes
            };
        },
        dispose() {
            for (const store of [flight, ground, browse]) store.dispose();
        }
    };
}
