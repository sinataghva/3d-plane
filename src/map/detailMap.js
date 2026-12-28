import { roadPaint, roadWidth } from '../scenery/roadSurface.js';
import { parcelColor } from '../scenery/regionalLife.js';
import { parisCartography } from './parisCartography.js';
import {
    TEHRAN_SOIL,
    tehranGroundColor,
    paintRoadVerge
} from './tehranGroundStyle.js';
import { isStructuredBridge } from '../scenery/roadStructures.js';
import { structureSurfaceReady } from '../scenery/roadStructureStream.js';
import { paintCloseFeature, traceSea } from './closeMapStyle.js';
import {
    LAND_COLORS,
    TEMPERATE_SOIL,
    fieldColor,
    airfieldPaint
} from './cartography.js';
import { isSurfaceFeature, runwayStripe } from '../scenery/surfaceFeatures.js';
import poiData from '../../data/tehran/map-pois.json';

/** @typedef {import('../scenery/geography.js').GeoFeature} Feature */
/** @typedef {{minX:number,minZ:number,width:number,depth:number,data?:{airfield?:string,landscape?:string,city?:import('../scenery/cityStream.js').CityStream,buildingStream?:import('../scenery/cityStream.js').CityStream}}} Bounds */
/** @typedef {{name:string,point:number[],priority:number,icon?:string}} DetailLabel */
export const DETAIL_WIDTH = 4096;
export const FINE_DETAIL_WIDTH = 8192;
export const CLOSE_DETAIL_WIDTH = 16384;
export const TEHRAN_MAX_ZOOM = 16;
export const TILE_SIZE = 512;
export const CACHE_LIMIT = 24;
const ORDER = [
    'dry',
    'grass',
    'field',
    'urban',
    'forest',
    'airfield',
    'stripArea',
    'apron',
    'water',
    'building',
    'road',
    'rail',
    'waterway',
    'taxiway',
    'runway'
];
// End of the land-use pass, before paved areas, water and roads.
/** @param {CanvasRenderingContext2D} ctx @param {Bounds} world
 * @param {number} layer @param {number} scale @param {number} x @param {number} z */
export function paintLandTint(ctx, world, layer, scale, x, z) {
    const tint = world.data?.city?.tint;
    if (!tint || ORDER[layer] !== 'forest') return;
    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.drawImage(
        tint,
        (world.minX - x) * scale + 2,
        (world.minZ - z) * scale + 2,
        world.width * scale,
        world.depth * scale
    );
    ctx.restore();
}
const ROAD_RANK = [
    'motorway',
    'trunk',
    'primary',
    'secondary',
    'tertiary',
    'residential'
];
// Full-strength and fade-end distances in metres. The smaller Luxeuil
// tiles have a shorter reach, but must still cover the close window.
const TEHRAN = {
    maxZoom: TEHRAN_MAX_ZOOM,
    soil: TEHRAN_SOIL,
    closeWidth: CLOSE_DETAIL_WIDTH * 2,
    balanced: [1200, 2400],
    high: [1500, 3000]
};
const PARIS = { ...TEHRAN, soil: TEMPERATE_SOIL };
const LUXEUIL = {
    maxZoom: 8,
    soil: TEMPERATE_SOIL,
    closeWidth: CLOSE_DETAIL_WIDTH,
    balanced: [900, 1200],
    high: [1250, 1500]
};
export const TEMPERATE_PALETTE = { ...LUXEUIL };
const ARID_PALETTE = { ...TEMPERATE_PALETTE, soil: LAND_COLORS.dry };
/** @param {{data?:{airfield?:string,landscape?:string}}} world */
export function detailRegion(world) {
    const airport = world.data?.airfield;
    if (airport?.includes('LFPB')) return PARIS;
    if (airport?.includes('OIII')) return TEHRAN;
    if (airport?.includes('LFSX')) return LUXEUIL;
    if (world.data?.landscape === 'arid') return ARID_PALETTE;
    if (world.data?.landscape === 'temperate') return TEMPERATE_PALETTE;
    return undefined;
}
// Paged charts grow in 512 px columns as their geographic extent grows.
// At maximum zoom two columns span a nominal 1,024 px viewport. Keep
// the detail thresholds and the viewport limit on the same scale.
/** @param {number | undefined} mapWidth @param {number} [fallback]
 * @param {number[]} [regional] Additional column counts from the chart compiler. */
export function mapZoomSettings(mapWidth, fallback = 4, regional = []) {
    const finest = Math.max(CLOSE_DETAIL_WIDTH, mapWidth ?? 0);
    const scale = finest / CLOSE_DETAIL_WIDTH;
    const resolutions = [
        ...regional.map((n) => n * TILE_SIZE),
        finest / 4,
        finest / 2,
        finest
    ];
    return {
        resolutions,
        scale,
        maxZoom: mapWidth ? Math.max(4, mapWidth / (2 * TILE_SIZE)) : fallback,
        /** @param {number} zoom */
        level(zoom) {
            const local = detailLevel(zoom / scale);
            if (local) return regional.length + local;
            return regional.filter((n) => zoom > n / 2 + 1e-8).length;
        }
    };
}

/** @param {number} zoom */
export const detailLevel = (zoom) =>
    zoom > 12 + 1e-8 ? 3 : zoom > 8 + 1e-8 ? 2 : zoom > 4 + 1e-8 ? 1 : 0;
/** @param {number} zoom */
export const visiblePois = (zoom) =>
    detailLevel(zoom)
        ? poiData.pois.filter((p) => zoom + 1e-8 >= p.minZoom)
        : [];

// A large lake can intersect hundreds of thousands of finest-level tiles.
// Index resident features by their own extent, with at most four references
// each. Recreate local layers in the original paint order only on demand.
function sparseOwners() {
    /** @typedef {{feature:Feature, layer:number, order:number, a:number,b:number,c:number,d:number}} Row */
    /** @type {Map<number,Map<string,Row[]>>} */
    const scales = new Map();
    let serial = 0;
    return {
        /** @param {Feature} feature @param {number} layer
         * @param {number} a @param {number} b @param {number} c @param {number} d */
        insert(feature, layer, a, b, c, d) {
            const size =
                2 ** Math.ceil(Math.log2(Math.max(1, c - a + 1, d - b + 1)));
            let grid = scales.get(size);
            if (!grid) scales.set(size, (grid = new Map()));
            const row = { feature, layer, order: serial++, a, b, c, d };
            for (let y = Math.floor(b / size); y <= Math.floor(d / size); y++)
                for (
                    let x = Math.floor(a / size);
                    x <= Math.floor(c / size);
                    x++
                ) {
                    const key = x + ',' + y;
                    let group = grid.get(key);
                    if (!group) grid.set(key, (group = []));
                    group.push(row);
                }
        },
        /** @param {number} x @param {number} y @param {Feature[][]} layers */
        seed(x, y, layers) {
            const found = [];
            for (const [size, grid] of scales) {
                const key = Math.floor(x / size) + ',' + Math.floor(y / size);
                for (const row of grid.get(key) ?? [])
                    if (x >= row.a && x <= row.c && y >= row.b && y <= row.d)
                        found.push(row);
            }
            for (const row of found.sort((a, b) => a.order - b.order))
                layers[row.layer].push(row.feature);
        }
    };
}

/** Fixed spatial grid referencing existing features; no geometry clone.
 * @param {Bounds} world @param {number} [resolution] @param {boolean} [localStreets] */
export function createDetailIndex(
    world,
    resolution = DETAIL_WIDTH,
    localStreets = false,
    ground = false
) {
    const span = world.width / (resolution / TILE_SIZE);
    const columns = resolution / TILE_SIZE,
        rows = Math.ceil(world.depth / span);
    // Never allocate country-sized arrays of empty geometry and label lists.
    /** @type {Feature[][][]} */
    const buckets = [];
    /** @type {DetailLabel[][]} */
    const streets = [];
    /** @param {number} id */
    function cellLayers(id) {
        streets[id] ??= [];
        if (!buckets[id]) {
            buckets[id] = ORDER.map(() => []);
            owners?.seed(id % columns, Math.floor(id / columns), buckets[id]);
        }
        return buckets[id];
    }
    const sparse = columns * rows > 2048;
    const city = world.data?.buildingStream ?? world.data?.city;
    const arid = detailRegion(world) === ARID_PALETTE;
    // The offline compiler reads buckets directly. Only defer population
    // for the live, streaming map and flight consumers that call ensure().
    const owners = sparse && city ? sparseOwners() : undefined;
    if (!sparse) for (let i = 0; i < columns * rows; i++) cellLayers(i);
    /** @param {number} x @param {number} z */
    const cell = (x, z) => [
        Math.floor((x - world.minX) / span),
        Math.floor((z - world.minZ) / span)
    ];
    // Local geometry is held only while painting. Keep the much cheaper
    // finished canvas and street labels in the existing map cache.
    /** @type {Map<number,{lengths:number[],cost:number,dropRoads?:()=>void}>} */
    const loaded = new Map();
    // Three ground scales often share the same roads. Keep recent inputs
    // under both a count limit and a conservative decoded size estimate.
    // Always allow the 4 × 4 neighborhood needed by one coarse tile.
    let roadBytes = 0;
    /** @type {Map<number,number>} */
    const permanentLabels = new Map();
    /** @type {Map<number,AbortController>} */
    const loading = new Map();
    /** @type {Set<number>} */
    const failed = new Set();
    /** Drop sparse empty placeholders retained for degraded ground painting.
     * @param {number} id */
    function forgetFailure(id) {
        failed.delete(id);
        if (!sparse) return;
        if (owners || buckets[id]?.every((list) => list.length === 0))
            delete buckets[id];
        if (!streets[id]?.length) delete streets[id];
    }
    /** @param {number} id */
    function evict(id) {
        const entry = loaded.get(id);
        if (!entry) return;
        buckets[id].forEach((list, k) => (list.length = entry.lengths[k]));
        if (owners || (sparse && entry.lengths.every((n) => n === 0)))
            delete buckets[id];
        entry.dropRoads?.();
        roadBytes -= entry.cost;
        if (ground && sparse) delete streets[id];
        loaded.delete(id);
    }
    function releaseLocal() {
        for (const controller of loading.values()) controller.abort();
        loading.clear();
        for (const id of loaded.keys()) evict(id);
        for (const [id, n] of permanentLabels)
            if (streets[id]) {
                streets[id].length = n;
                if (sparse && !n) delete streets[id];
            }
        permanentLabels.clear();
        for (const id of failed) forgetFailure(id);
    }
    return {
        releaseLocal,
        /** @param {number[]} visible */
        cancelOutside(visible) {
            for (const [id, controller] of loading) {
                if (visible.includes(id)) continue;
                controller.abort();
                loading.delete(id);
            }
        },
        sourceOrder: city?.index?.sourceOrder ?? new WeakMap(),
        /** @param {number} id */
        failed(id) {
            return failed.has(id);
        },
        /** @param {number} id */
        ensure(id) {
            if (!city) {
                cellLayers(id);
                return true;
            }
            const name = (ground ? 'r' : 'm') + columns + '-' + id;
            const cached = loaded.get(id);
            if (cached) {
                loaded.delete(id);
                loaded.set(id, cached);
                return true;
            }
            if (loading.has(id) || loading.size >= 2 || !city.canRead(name))
                return false;
            const x = world.minX + (id % columns) * span;
            const z = world.minZ + Math.floor(id / columns) * span;
            const local = city.index?.tile(
                name,
                [x, z, x + span, z + span],
                ground
            );
            const fail = () => {
                const first = failed.keys().next();
                if (failed.size >= 64 && !first.done)
                    forgetFailure(first.value);
                failed.add(id);
                cellLayers(id);
            };
            if (local && !local.ready) {
                if (local.failed) fail();
                return false;
            }
            const apply = (/** @type {Feature[]} */ features) => {
                failed.delete(id);
                const lengths = cellLayers(id).map((list) => list.length);
                if (!ground) {
                    const labels =
                        permanentLabels.get(id) ?? streets[id].length;
                    permanentLabels.delete(id);
                    permanentLabels.set(id, labels);
                    streets[id].length = labels;
                    if (local?.labels.length) streets[id].push(...local.labels);
                }
                for (const f of local?.land ?? []) this.add(f, id);
                let cost = 0;
                for (const f of features) {
                    this.add(f, id);
                    if (ground) cost += 256 + 64 * f.points.length;
                }
                roadBytes += cost;
                const dropRoads =
                    ground && city.laneIndex && features.length
                        ? city.groundRoads(features)
                        : undefined;
                loaded.set(id, { lengths, cost, dropRoads });
                while (
                    loaded.size > (ground ? 64 : 6) ||
                    (loaded.size > 16 && roadBytes > 16 * 1024 * 1024)
                ) {
                    const next = loaded.keys().next();
                    if (next.done) break;
                    evict(next.value);
                }
                // Labels may outlive their feature page but never a long pan.
                while (permanentLabels.size > 2 * CACHE_LIMIT) {
                    const oldest = permanentLabels.entries().next();
                    if (oldest.done) break;
                    const [key, n] = oldest.value;
                    if (loaded.has(key)) evict(key);
                    if (sparse && !n) delete streets[key];
                    else streets[key].length = n;
                    permanentLabels.delete(key);
                }
            };
            if (!(local?.present ?? city.available.has(name))) {
                apply([]);
                return true;
            }
            const controller = new AbortController();
            loading.set(id, controller);
            city.read(name, controller.signal).then(
                (/** @type {Feature[]|null} */ features) => {
                    if (controller.signal.aborted) return;
                    loading.delete(id);
                    if (features) apply(features);
                    else fail();
                }
            );
            return false;
        },
        span,
        columns,
        rows,
        buckets,
        streets,
        /** @param {Feature} f @param {number} [target] */
        add(f, target) {
            // Buffered strip polygons can arrive after the resident airport.
            // Keep them below tagged pavement on both chart and terrain, or
            // their missing surface tags paint sand over the asphalt as the
            // close-up runway meshes fade out.
            const area =
                arid &&
                !f.line &&
                (f.kind === 'runway' || f.kind === 'taxiway');
            const order = ORDER.indexOf(
                area ? (f.aeroway === 'apron' ? 'apron' : 'stripArea') : f.kind
            );
            if (
                order < 0 ||
                !f.points.length ||
                (!isSurfaceFeature(f) &&
                    !(f.kind === 'road' && f.tunnel === 'yes'))
            )
                return;
            let minX = Infinity,
                minZ = Infinity,
                maxX = -Infinity,
                maxZ = -Infinity;
            for (const [x, z] of f.points) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minZ = Math.min(minZ, z);
                maxZ = Math.max(maxZ, z);
            }
            const margin = Math.max(30, f.width || 0);
            const [a, b] = cell(minX - margin, minZ - margin),
                [c, d] = cell(maxX + margin, maxZ + margin);
            if (target !== undefined) {
                const x = target % columns,
                    y = Math.floor(target / columns);
                if (x >= a && x <= c && y >= b && y <= d)
                    cellLayers(target)[order].push(f);
            } else if (owners) {
                owners.insert(f, order, a, b, c, d);
            } else {
                for (let y = Math.max(0, b); y <= Math.min(rows - 1, d); y++)
                    for (
                        let x = Math.max(0, a);
                        x <= Math.min(columns - 1, c);
                        x++
                    )
                        cellLayers(y * columns + x)[order].push(f);
            }
            if (ground) return;
            const rank = ROAD_RANK.indexOf(f.class || '');
            if (
                f.kind !== 'road' ||
                !f.name ||
                rank < 0 ||
                rank > (localStreets ? 5 : 4)
            )
                return;
            let length = 0;
            for (let i = 1; i < f.points.length; i++)
                length += Math.hypot(
                    f.points[i][0] - f.points[i - 1][0],
                    f.points[i][1] - f.points[i - 1][1]
                );
            if (length < (localStreets ? 80 : 160)) return;
            let point = f.points[Math.floor(f.points.length / 2)];
            if (localStreets) {
                let remaining = length / 2;
                for (let i = 1; i < f.points.length; i++) {
                    const a = f.points[i - 1],
                        b = f.points[i];
                    const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
                    if (remaining <= segment && segment > 0) {
                        point = [
                            a[0] + ((b[0] - a[0]) * remaining) / segment,
                            a[1] + ((b[1] - a[1]) * remaining) / segment
                        ];
                        break;
                    }
                    remaining -= segment;
                }
            }
            const [x, y] = cell(point[0], point[1]);
            if (
                (target === undefined || target === y * columns + x) &&
                x >= 0 &&
                y >= 0 &&
                x < columns &&
                y < rows
            )
                (streets[y * columns + x] ??= []).push({
                    name: f.name,
                    point,
                    priority: 6 + rank
                });
        },
        /** @param {number[]} box */
        tiles(box, limit = Infinity) {
            const [a, b] = cell(box[0], box[1]),
                [c, d] = cell(box[2], box[3]);
            const ids = [];
            const [mx, mz] = cell((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
            const cx = Math.max(0, Math.min(columns - 1, mx));
            const cz = Math.max(0, Math.min(rows - 1, mz));
            for (
                let y = Math.max(0, b, cz - limit);
                y <= Math.min(rows - 1, d, cz + limit);
                y++
            )
                for (
                    let x = Math.max(0, a, cx - limit);
                    x <= Math.min(columns - 1, c, cx + limit);
                    x++
                )
                    ids.push(y * columns + x);
            return ids;
        }
    };
}

/** Label-free surface painter. Ground style matches the existing terrain palette.
 * @param {CanvasRenderingContext2D} ctx @param {Feature} f @param {number} scale @param {number} minX @param {number} minZ @param {ReturnType<typeof detailRegion>} [ground]
 * @param {ReturnType<typeof detailRegion>} [palette] The navigation map shares material decisions but keeps its labels and road symbols. */
export function paintFeature(
    ctx,
    f,
    scale,
    minX,
    minZ,
    ground,
    palette = ground
) {
    const dry = palette === TEHRAN || palette === ARID_PALETTE;
    const paved =
        palette === TEHRAN || palette === LUXEUIL || palette === PARIS;
    const strip = f.kind === 'runway' || f.kind === 'taxiway';
    const aridChart = !ground && palette === ARID_PALETTE;
    // Chart symbols stay legible even when a clipped footprint carries no
    // material tag. Leave physical ground materials intact.
    const stripColor =
        aridChart && strip
            ? f.aeroway === 'apron'
                ? '#979d9c'
                : f.kind === 'runway'
                  ? '#475b67'
                  : '#78878b'
            : undefined;
    if (ground && (f.kind === 'building' || !isSurfaceFeature(f))) return;
    ctx.beginPath();
    for (const ring of [f.points, ...f.holes]) {
        if (f.waterType === 'sea') {
            traceSea(ctx, ring, scale, minX, minZ);
            continue;
        }
        if (ground && f.line && isStructuredBridge(f)) {
            for (let i = 1; i < ring.length; i++) {
                const a = ring[i - 1],
                    b = ring[i],
                    n = Math.max(
                        1,
                        Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 100)
                    );
                for (let j = 0; j < n; j++) {
                    const t = (j + 0.5) / n;
                    if (
                        structureSurfaceReady(
                            f,
                            a[0] + (b[0] - a[0]) * t,
                            a[1] + (b[1] - a[1]) * t
                        )
                    )
                        continue;
                    ctx.moveTo(
                        (a[0] + ((b[0] - a[0]) * j) / n - minX) * scale + 2,
                        (a[1] + ((b[1] - a[1]) * j) / n - minZ) * scale + 2
                    );
                    ctx.lineTo(
                        (a[0] + ((b[0] - a[0]) * (j + 1)) / n - minX) * scale +
                            2,
                        (a[1] + ((b[1] - a[1]) * (j + 1)) / n - minZ) * scale +
                            2
                    );
                }
            }
            continue;
        }
        ring.forEach(([x, z], i) =>
            i
                ? ctx.lineTo((x - minX) * scale + 2, (z - minZ) * scale + 2)
                : ctx.moveTo((x - minX) * scale + 2, (z - minZ) * scale + 2)
        );
        if (!f.line) ctx.closePath();
    }
    if (!f.line) {
        ctx.fillStyle =
            LAND_COLORS[/** @type {keyof typeof LAND_COLORS} */ (f.kind)] ||
            '#899e67';
        if (aridChart && f.kind === 'airfield') ctx.fillStyle = '#c2af90';
        else if (stripColor) ctx.fillStyle = stripColor;
        else if (strip || f.kind === 'airfield')
            ctx.fillStyle = airfieldPaint(f, paved, dry);
        if (
            (ground === LUXEUIL || ground === TEMPERATE_PALETTE) &&
            f.kind === 'field'
        )
            ctx.fillStyle = fieldColor(f.id);
        if (ground === TEHRAN)
            ctx.fillStyle = tehranGroundColor(f, ctx.fillStyle);
        ctx.fillStyle = parcelColor(f, dry, ctx.fillStyle);
        ctx.fill('evenodd');
        return;
    }
    // Match the distant terrain and the square ends of the runway mesh.
    ctx.lineCap =
        (ground || aridChart) && f.kind === 'runway' && f.aeroway !== 'helipad'
            ? 'butt'
            : 'round';
    ctx.lineJoin = 'round';
    const major = ['motorway', 'trunk', 'primary'].includes(f.class || '');
    ctx.lineWidth = Math.max(
        f.kind === 'road' ? (major ? 1.25 : 0.55) : 0.7,
        (f.kind === 'road' ? roadWidth(f) : f.width || 4) * scale
    );
    if (ground) {
        ctx.lineWidth = Math.max(
            0.6,
            (f.kind === 'road' ? roadWidth(f) : f.width || 4) * scale
        );
    }
    if (strip) ctx.strokeStyle = stripColor ?? airfieldPaint(f, paved, dry);
    else if (f.kind === 'waterway') ctx.strokeStyle = LAND_COLORS.water;
    else if (f.kind === 'rail') ctx.strokeStyle = '#756e63';
    else if (!ground) ctx.strokeStyle = major ? '#f0d9a5' : '#e5ddc9';
    else if (f.kind === 'road' && ground !== PARIS)
        ctx.strokeStyle = roadPaint(f, dry);
    else ctx.strokeStyle = '#c3baa4';
    if (f.tunnel === 'yes') {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#8b8981';
    }
    if (ground === TEHRAN) paintRoadVerge(ctx, f, scale);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!ground && f.aeroway === 'helipad') {
        const a = f.points[0],
            b = f.points.at(-1) || a;
        ctx.save();
        ctx.fillStyle = '#f4f3d5';
        ctx.font = `bold ${Math.max(5, 18 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
            'H',
            ((a[0] + b[0]) / 2 - minX) * scale + 2,
            ((a[1] + b[1]) / 2 - minZ) * scale + 2
        );
        ctx.restore();
    }
    if (runwayStripe(f, scale, !ground, paved)) {
        ctx.strokeStyle = '#f4f3d5';
        ctx.lineWidth = ground ? Math.max(0.8, scale * 1.5) : 0.6;
        ctx.setLineDash([15 * scale, 15 * scale]);
        ctx.stroke();
        ctx.setLineDash([]);
    }
}

/** Incremental, on-demand local tile generation. Work only advances while the
 * detailed map is visible; abandoned partial tiles are discarded on panning.
 * @param {Bounds & {data:{airfield?:string,mapLevels?:number[],features:Feature[]}}} world @param {'classic'|'rich'} [style] */
export function createDetailMap(world, style = 'classic') {
    const region = detailRegion(world);
    const paris = parisCartography(world);
    // Lazily build each level's index on first use; all share source geometry.
    const directory = (world.data.buildingStream ?? world.data.city)?.index;
    const settings = mapZoomSettings(
        directory?.mapWidth,
        region?.maxZoom,
        world.data.mapLevels
    );
    const { resolutions } = settings;
    /** @type {(ReturnType<typeof createDetailIndex>|undefined)[]} */
    const indexes = [];
    const cursors = resolutions.map(() => 0);
    const richPasses = ORDER.flatMap((kind, layer) =>
        kind === 'road'
            ? [
                  { layer, pass: 'casing' },
                  { layer, pass: 'surface' },
                  { layer, pass: 'symbols' }
              ]
            : [{ layer, pass: 'surface' }]
    );
    const KEY_STRIDE = 2 ** 40;
    /** @type {Map<number,HTMLCanvasElement>} */ const cache = new Map();
    let revision = 0,
        lastWork = -Infinity;
    /** @type {{id:number,canvas:HTMLCanvasElement,ctx:CanvasRenderingContext2D,layer:number,item:number}|null} */
    let pending = null;
    /** @type {number[]|undefined} */
    let previousBox;
    let labelKey = '';
    /** @type {DetailLabel[]} */ let labelCache = [];
    const metrics = {
        ready: false,
        tiles: 0,
        pending: 0,
        generated: 0,
        maxWorkMs: 0,
        revision: 0,
        labels: 0,
        level: 0,
        resolution: 0,
        backingBytes: 0,
        style: 'classic'
    };
    function release() {
        for (const grid of indexes) grid?.releaseLocal();
        previousBox = undefined;
        directory?.releaseMap();
        paris?.dispose();
        for (const tile of cache.values()) tile.width = tile.height = 0;
        cache.clear();
        if (pending) pending.canvas.width = pending.canvas.height = 0;
        pending = null;
        labelKey = '';
        labelCache = [];
        revision++;
        metrics.tiles = metrics.pending = 0;
        metrics.backingBytes = 0;
        metrics.level = metrics.resolution = 0;
    }
    return {
        metrics,
        release,
        /** @param {CanvasRenderingContext2D} ctx @param {number} width @param {number} height @param {{left:number,top:number,scale:number}} projection @param {number} zoom */
        draw(ctx, width, height, projection, zoom) {
            const level = Math.max(1, settings.level(zoom));
            zoom /= settings.scale;
            const rich = level === resolutions.length && style === 'rich';
            const resolution = resolutions[level - 1];
            const index = (indexes[level - 1] ||= createDetailIndex(
                world,
                resolution,
                rich
            ));
            const base = (level - 1) * KEY_STRIDE;
            const passes = rich
                ? richPasses
                : ORDER.map((_, layer) => ({ layer, pass: 'surface' }));
            metrics.ready = cursors[level - 1] === world.data.features.length;
            metrics.style = rich ? 'rich' : 'classic';
            if (
                world.data.mapLevels &&
                metrics.level &&
                metrics.level !== level
            ) {
                // Keep rendered tiles underneath, but drop the previous
                // scale's decoded geometry and in-flight requests.
                indexes[metrics.level - 1]?.releaseLocal();
            }
            metrics.level = level;
            metrics.resolution = resolution;
            const { left, top, scale } = projection;
            const box = [
                world.minX - left / scale,
                world.minZ - top / scale,
                world.minX + (width - left) / scale,
                world.minZ + (height - top) / scale
            ];
            // A jump to a disjoint window must not leave the two map slots
            // occupied by directory and raster requests from the old view.
            if (
                previousBox &&
                (box[0] > previousBox[2] ||
                    box[1] > previousBox[3] ||
                    box[2] < previousBox[0] ||
                    box[3] < previousBox[1])
            ) {
                directory?.releaseMap();
                paris?.dispose();
            }
            previousBox = box;
            const centerX = (box[0] + box[2]) / 2,
                centerZ = (box[1] + box[3]) / 2;
            const distance = (/** @type {number} */ id) =>
                Math.hypot(
                    world.minX +
                        (((id - base) % index.columns) + 0.5) * index.span -
                        centerX,
                    world.minZ +
                        (Math.floor((id - base) / index.columns) + 0.5) *
                            index.span -
                        centerZ
                );
            // Hard memory bound even for extreme aspect ratios. Peripheral
            // cells retain the overview if more than 24 tiles are visible.
            const ids = index
                .tiles(box, CACHE_LIMIT)
                .map((id) => id + base)
                .sort((a, b) => distance(a) - distance(b))
                .slice(0, CACHE_LIMIT);
            const visible = ids.map((id) => id - base);
            for (const grid of indexes)
                grid?.cancelOutside(grid === index ? visible : []);
            if (pending && !ids.includes(pending.id)) {
                pending.canvas.width = pending.canvas.height = 0;
                pending = null;
            }
            const start = performance.now();
            // Multiple input events in one frame must not multiply the budget.
            if (start - lastWork >= 12) {
                lastWork = start;
                while (
                    cursors[level - 1] < world.data.features.length &&
                    performance.now() - start < 3
                ) {
                    const feature = world.data.features[cursors[level - 1]++];
                    index.add(feature);
                }
                if (cursors[level - 1] === world.data.features.length) {
                    metrics.ready = true;
                    const missing = ids
                        .filter((id) => !cache.has(id) && id !== pending?.id)
                        .sort((a, b) => distance(a) - distance(b));
                    while (
                        performance.now() - start < 3 &&
                        (pending || missing.length)
                    ) {
                        if (!pending) {
                            const id = missing.shift();
                            if (id === undefined || !index.ensure(id - base))
                                break;
                            // Include the in-progress canvas in the total memory cap.
                            while (cache.size >= CACHE_LIMIT) {
                                const oldest = [...cache.keys()].find(
                                    (key) => !ids.includes(key)
                                );
                                if (oldest === undefined) break;
                                const tile = cache.get(oldest);
                                if (tile) tile.width = tile.height = 0;
                                cache.delete(oldest);
                            }
                            const canvas = document.createElement('canvas');
                            canvas.width = canvas.height = TILE_SIZE + 4;
                            const context = canvas.getContext('2d');
                            if (!context) break;
                            context.fillStyle = region?.soil ?? TEMPERATE_SOIL;
                            context.fillRect(0, 0, canvas.width, canvas.height);
                            pending = {
                                id,
                                canvas,
                                ctx: context,
                                layer: 0,
                                item: 0
                            };
                        }
                        const localId = pending.id - base;
                        const layers = index.buckets[localId];
                        const pass = passes[pending.layer];
                        if (
                            paris &&
                            pending.layer === 0 &&
                            pending.item === 0
                        ) {
                            const x =
                                world.minX +
                                (localId % index.columns) * index.span;
                            const z =
                                world.minZ +
                                Math.floor(localId / index.columns) *
                                    index.span;
                            if (
                                !paris.draw(
                                    pending.ctx,
                                    resolution,
                                    x,
                                    z,
                                    2 ** (level + 2)
                                )
                            )
                                break;
                            pending.layer = passes.findIndex(
                                (p) => ORDER[p.layer] === 'road'
                            );
                            continue;
                        }
                        const f = layers[pass.layer]?.[pending.item++];
                        if (f) {
                            const minX =
                                world.minX +
                                (localId % index.columns) * index.span;
                            const minZ =
                                world.minZ +
                                Math.floor(localId / index.columns) *
                                    index.span;
                            if (
                                !rich ||
                                (f.kind !== 'road' && pass.pass === 'surface')
                            )
                                paintFeature(
                                    pending.ctx,
                                    f,
                                    resolution / world.width,
                                    minX,
                                    minZ,
                                    undefined,
                                    region
                                );
                            if (rich)
                                paintCloseFeature(
                                    pending.ctx,
                                    f,
                                    resolution / world.width,
                                    minX,
                                    minZ,
                                    /** @type {'surface'|'casing'|'symbols'} */ (
                                        pass.pass
                                    )
                                );
                        } else {
                            pending.layer++;
                            pending.item = 0;
                        }
                        if (pending.layer === passes.length) {
                            cache.set(pending.id, pending.canvas);
                            pending = null;
                            revision++;
                            metrics.generated++;
                            while (cache.size > CACHE_LIMIT) {
                                const oldest = [...cache.keys()].find(
                                    (id) => !ids.includes(id)
                                );
                                if (oldest === undefined) break;
                                const tile = cache.get(oldest);
                                if (tile) tile.width = tile.height = 0;
                                cache.delete(oldest);
                            }
                        }
                    }
                }
                metrics.maxWorkMs = Math.max(
                    metrics.maxWorkMs,
                    performance.now() - start
                );
            }
            ctx.save();
            ctx.beginPath();
            ctx.rect(left, top, world.width * scale, world.depth * scale);
            ctx.clip();
            // Cached coarser tiles remain underneath while finer tiles are prepared.
            const drawIds = [
                ...indexes.slice(0, level - 1).flatMap((grid, i) =>
                    grid
                        ? grid
                              .tiles(box, CACHE_LIMIT)
                              .map((id) => id + i * KEY_STRIDE)
                              .filter((id) => cache.has(id))
                        : []
                ),
                ...ids
            ];
            for (const id of drawIds) {
                const tile = cache.get(id);
                if (!tile) continue;
                cache.delete(id);
                cache.set(id, tile);
                const grid = indexes[Math.floor(id / KEY_STRIDE)];
                if (!grid) continue;
                const local = id % KEY_STRIDE;
                const x = left + (local % grid.columns) * grid.span * scale,
                    y =
                        top +
                        Math.floor(local / grid.columns) * grid.span * scale;
                ctx.drawImage(
                    tile,
                    2,
                    2,
                    TILE_SIZE,
                    TILE_SIZE,
                    x,
                    y,
                    grid.span * scale,
                    grid.span * scale
                );
            }
            ctx.restore();
            metrics.tiles = cache.size;
            metrics.backingBytes =
                (cache.size + (pending ? 1 : 0)) * (TILE_SIZE + 4) ** 2 * 4;
            metrics.pending = ids.filter((id) => !cache.has(id)).length;
            metrics.revision = revision;
            const key = `${box.map((n) => Math.round(n)).join(',')}:${zoom}:${metrics.ready}:${revision}`;
            if (key !== labelKey) {
                labelKey = key;
                const names = new Set();
                const streets = metrics.ready
                    ? ids
                          .flatMap((id) => index.streets[id - base] ?? [])
                          .filter(
                              (s) =>
                                  s.point[0] >= box[0] &&
                                  s.point[0] <= box[2] &&
                                  s.point[1] >= box[1] &&
                                  s.point[1] <= box[3]
                          )
                          .sort((a, b) => a.priority - b.priority)
                    : [];
                labelCache = [
                    ...(region === TEHRAN ? visiblePois(zoom) : []).map(
                        (p) => ({
                            name: p.name,
                            point: p.point,
                            priority:
                                p.minZoom > 8
                                    ? 2.6 + (p.minZoom - 8) * 0.05
                                    : 2.5,
                            icon: '◆'
                        })
                    ),
                    ...streets
                        .filter((s) => {
                            if (names.has(s.name)) return false;
                            names.add(s.name);
                            return true;
                        })
                        .slice(0, 200)
                ];
            }
            metrics.labels = labelCache.length;
            return labelCache;
        }
    };
}
