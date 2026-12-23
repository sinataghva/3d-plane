import { createRunwayLights } from '../rendering/runwayLights.js';
import {
    ROAD_BLEND_START,
    roadKind,
    roadWidth,
    LOCAL_ROAD_ALBEDO,
    CITY_ROAD_ALBEDO
} from './roadSurface.js';
import { roadReach } from './projectedDetail.js';
import { createParisStreetStream } from './parisStreetStream.js';
import { azadiLayout } from './azadiLayout.js';
import { indexRibbon, ribbonStrips } from './groundRibbons.js';
export { roadRibbon } from './groundRibbons.js';
import { isStructuredBridge } from './roadStructures.js';
import {
    distanceToLine,
    pavedAirfieldSurface,
    pavedAirfieldDefault
} from './surfaceFeatures.js';
import {
    indexScenerySurfaces,
    createBallastTexture,
    clipRectangle
} from './scenerySurfaces.js';
import {
    isSurfaceFeature,
    bridgeProfile,
    surfaceElevation
} from './surfaceFeatures.js';
import * as THREE from 'three';
import { createWaterEffects } from '../effects/waterEffects.js';

export const GROUND_DETAIL_PRESETS = {
    low: { radius: 0, tiles: 0, fine: false },
    balanced: { radius: 1050, tiles: 26, fine: false },
    high: { radius: 1950, tiles: 58, fine: true }
};
// Tehran keeps a small road-only foreground on Low; no fine ground atlas,
// surface decoration or bump maps are needed to read the local street network.
export const TEHRAN_LOW_ROADS = { radius: 1100, tiles: 12, fine: false };
const TILE = 500;
const CACHE_LIMIT = 80;
/** @typedef {'road'|'path'|'asphalt'|'grass'|'taxiPaint'|'paint'|'wear'|`number${string}`|'ballast'|'rail'|'water'|'bank'} SurfaceKind */
/** @typedef {{ax:number,az:number,bx:number,bz:number,width:number,kind:SurfaceKind,bridge?:number[],corners?:number[][],wear?:number[]}} Strip */
/** @typedef {{x:number,z:number,y:number,strips:Strip[],junctions?:{x:number,z:number,radius:number}[],ribbons?:import('./groundRibbons.js').RibbonTile[],patches?:import('./scenerySurfaces.js').SurfacePatch[],priority:number}} Tile */
/** Interpolate the same triangles as the rendered terrain mesh. */
/** @param {{width:number,depth:number,terrainSegments?:number,minX:number,minZ:number,height:(x:number,z:number)=>number,terrainHeight?:(x:number,z:number)=>number}} world */
export function createRenderedHeight(world) {
    const segments = world.terrainSegments ?? 256,
        stride = segments + 1;
    const stepX = world.width / segments,
        stepZ = world.depth / segments;
    const heights = new Float32Array(stride * stride);
    for (let z = 0; z <= segments; z++)
        for (let x = 0; x <= segments; x++)
            heights[z * stride + x] = (world.terrainHeight ?? world.height)(
                world.minX + x * stepX,
                world.minZ + z * stepZ
            );
    /** @param {number} x @param {number} z */
    return (x, z) => {
        const gx = THREE.MathUtils.clamp(
                (x - world.minX) / stepX,
                0,
                segments - 1e-6
            ),
            gz = THREE.MathUtils.clamp(
                (z - world.minZ) / stepZ,
                0,
                segments - 1e-6
            );
        const ix = Math.floor(gx),
            iz = Math.floor(gz),
            fx = gx - ix,
            fz = gz - iz,
            i = iz * stride + ix;
        return fx + fz <= 1
            ? heights[i] +
                  fx * (heights[i + 1] - heights[i]) +
                  fz * (heights[i + stride] - heights[i])
            : heights[i + stride + 1] +
                  (1 - fx) * (heights[i + stride] - heights[i + stride + 1]) +
                  (1 - fz) * (heights[i + 1] - heights[i + stride + 1]);
    };
}
/** @param {number} distance @param {number} radius */
export function detailOpacity(distance, radius) {
    if (radius <= 0) return 0;
    return 1 - THREE.MathUtils.smoothstep(distance, radius * 0.6, radius);
}
/** Clip a ribbon to the terrain mesh's existing triangle grid.
 * @param {number[][]} corners
 * @param {{width:number,depth:number,terrainSegments?:number,minX:number,minZ:number}} world
 * @returns {number[][]} */
export function clipToTerrain(corners, world) {
    const segments = world.terrainSegments ?? 256;
    const sx = world.width / segments,
        sz = world.depth / segments;
    const xs = corners.map((p) => p[0]),
        zs = corners.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor((Math.min(...xs) - world.minX) / sx)),
        x1 = Math.min(
            segments - 1,
            Math.floor((Math.max(...xs) - world.minX) / sx)
        );
    const z0 = Math.max(0, Math.floor((Math.min(...zs) - world.minZ) / sz)),
        z1 = Math.min(
            segments - 1,
            Math.floor((Math.max(...zs) - world.minZ) / sz)
        );
    const result = [];
    for (let iz = z0; iz <= z1; iz++)
        for (let ix = x0; ix <= x1; ix++) {
            const x = world.minX + ix * sx,
                z = world.minZ + iz * sz;
            for (const tri of [
                [
                    [x, z],
                    [x + sx, z],
                    [x, z + sz]
                ],
                [
                    [x + sx, z + sz],
                    [x, z + sz],
                    [x + sx, z]
                ]
            ]) {
                let poly = corners;
                for (let edge = 0; edge < 3 && poly.length; edge++) {
                    const a = tri[edge],
                        b = tri[(edge + 1) % 3];
                    const output = [];
                    for (let i = 0; i < poly.length; i++) {
                        const p = poly[i],
                            q = poly[(i + 1) % poly.length];
                        const dp =
                            (b[0] - a[0]) * (p[1] - a[1]) -
                            (b[1] - a[1]) * (p[0] - a[0]);
                        const dq =
                            (b[0] - a[0]) * (q[1] - a[1]) -
                            (b[1] - a[1]) * (q[0] - a[0]);
                        if (dp >= -1e-8) output.push(p);
                        if (dp >= 0 !== dq >= 0) {
                            const t = dp / (dp - dq);
                            output.push([
                                p[0] + (q[0] - p[0]) * t,
                                p[1] + (q[1] - p[1]) * t
                            ]);
                        }
                    }
                    poly = output;
                }
                for (let i = 1; i < poly.length - 1; i++)
                    result.push(poly[0], poly[i], poly[i + 1]);
            }
        }
    return result;
}
/** Fill endpoint joins, including branches meeting an interior node or roundabout. Interior bends already share
 * mitered ribbon vertices. Keep separate elevation layers and bridges isolated.
 * @param {import('./geography.js').GeoFeature[]} features */
export function roadJunctions(features) {
    /** @type {Map<string,{point:number[],radius:number,count:number,endpoint:boolean}>} */
    const ends = new Map();
    for (const f of features) {
        if (
            f.kind !== 'road' ||
            !f.line ||
            f.points.length < 2 ||
            !isSurfaceFeature(f) ||
            isStructuredBridge(f) ||
            (f.bridge && f.bridge !== 'no') ||
            ['footway', 'path', 'steps', 'cycleway'].includes(f.class || '')
        )
            continue;
        const a = f.points[0],
            b = f.points[f.points.length - 1];
        const closed = Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
        const visited = new Set();
        for (const [i, point] of f.points.entries()) {
            const key = `${point[0].toFixed(1)},${point[1].toFixed(1)},${f.layer || '0'}`;
            if (visited.has(key)) continue;
            visited.add(key);
            const end = ends.get(key) || {
                point,
                radius: 0,
                count: 0,
                endpoint: false
            };
            end.radius = Math.max(end.radius, roadWidth(f) / 2);
            end.count++;
            end.endpoint ||= !closed && (i === 0 || i === f.points.length - 1);
            ends.set(key, end);
        }
    }
    return [...ends.values()]
        .filter((e) => e.count > 1 && e.endpoint)
        .map(({ point: [x, z], radius }) => ({ x, z, radius }));
}
/** @param {{x:number,z:number,radius:number}} junction */
function junctionPoints({ x, z, radius }) {
    return Array.from({ length: 16 }, (_, i) => {
        const angle = (i * Math.PI) / 8;
        return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
    });
}
/** @param {import('./geography.js').GeoFeature[]} features */
export function roadJunctionPatches(features) {
    return roadJunctions(features).map(junctionPoints);
}
/** @param {number} size @param {boolean} grass */
function noiseTexture(size, grass) {
    const data = new Uint8Array(size * size * 4);
    let seed = 23917;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const noise = seed / 4294967296 - 0.5;
            // Seamless, irregular low-frequency variation without a checkerboard.
            const u = (x * 2 * Math.PI) / size,
                phase = (y * 2 * Math.PI) / size;
            const patch =
                Math.sin(2 * u + phase + Math.sin(3 * phase)) * 0.38 +
                Math.sin(3 * phase - u + Math.sin(2 * u + phase)) * 0.34 +
                Math.cos(5 * u - 4 * phase + Math.cos(3 * u)) * 0.28;
            const v = grass
                ? 216 + noise * 37 + patch * 7
                : 174 + noise * 53 + patch * 6;
            const i = (y * size + x) * 4;
            data[i] = v;
            data[i + 1] = v;
            data[i + 2] = v;
            data[i + 3] = 255;
        }
    const texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}
/** @param {string} number */
function numberTexture(number) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Runway marking canvas unavailable');
    ctx.fillStyle = '#eee9cf';
    ctx.font = 'bold 220px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(number, 128, 256, 230);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}
// Surface, wear and paint all sample one continuous distance field. The
// WebGPU flight nodes use roadBlend. WebGL measures the same distance in
// view space, so neither backend depends on the center of the owning tile.
/** @param {THREE.MeshStandardMaterial} material @param {{range:{value:number}}} blend */
function airfieldFade(material, blend) {
    material.userData.roadBlend = blend;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.airfieldRange = blend.range;
        shader.fragmentShader =
            'uniform float airfieldRange;\n' +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                'diffuseColor.a *= 1.0 - smoothstep(airfieldRange * ' +
                    ROAD_BLEND_START +
                    ', airfieldRange, length(vViewPosition));\n#include <opaque_fragment>'
            );
    };
    material.customProgramCacheKey = () => 'airfield-distance-fade';
}

/** @param {import('./geography.js').Geography} world */
export function createGroundDetail(world) {
    const group = new THREE.Group();
    group.name = 'nearby-ground-detail';
    const regional =
        !world.data.supplementalStreets &&
        !world.data.centralSeine &&
        world.data.landscape !== 'arid';
    const streets =
        world.data.supplementalStreets || world.data.centralSeine
            ? createParisStreetStream(world)
            : null;
    if (streets) group.add(streets.group);
    const height = createRenderedHeight(world);
    /** @type {Map<string,Tile>} */ const index = new Map();
    /** @param {number} ax @param {number} az @param {number} bx @param {number} bz @param {number} width @param {SurfaceKind} kind @param {number[]} [bridge] @param {number[][]} [corners] */
    function add(ax, az, bx, bz, width, kind, bridge, corners) {
        const n = kind.startsWith('number')
            ? 1
            : Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 20));
        for (let i = 0; i < n; i++) {
            const x1 = THREE.MathUtils.lerp(ax, bx, i / n),
                z1 = THREE.MathUtils.lerp(az, bz, i / n),
                x2 = THREE.MathUtils.lerp(ax, bx, (i + 1) / n),
                z2 = THREE.MathUtils.lerp(az, bz, (i + 1) / n);
            const x = Math.floor((x1 + x2) / 2 / TILE),
                z = Math.floor((z1 + z2) / 2 / TILE),
                key = `${x},${z}`;
            let tile = index.get(key);
            if (!tile) {
                tile = {
                    x: (x + 0.5) * TILE,
                    z: (z + 0.5) * TILE,
                    y: height((x + 0.5) * TILE, (z + 0.5) * TILE),
                    strips: [],
                    priority: kind === 'path' ? 2 : kind === 'road' ? 1 : 0
                };
                index.set(key, tile);
            }
            tile.priority = Math.min(
                tile.priority,
                kind === 'path' ? 2 : kind === 'road' ? 1 : 0
            );
            tile.strips.push({
                wear: kind === 'wear' ? [i / n, 1 / n] : undefined,
                ax: x1,
                az: z1,
                bx: x2,
                bz: z2,
                width,
                kind,
                bridge,
                corners: corners
                    ? [
                          corners[0].map((v, j) =>
                              THREE.MathUtils.lerp(v, corners[1][j], i / n)
                          ),
                          corners[0].map((v, j) =>
                              THREE.MathUtils.lerp(
                                  v,
                                  corners[1][j],
                                  (i + 1) / n
                              )
                          ),
                          corners[3].map((v, j) =>
                              THREE.MathUtils.lerp(
                                  v,
                                  corners[2][j],
                                  (i + 1) / n
                              )
                          ),
                          corners[3].map((v, j) =>
                              THREE.MathUtils.lerp(v, corners[2][j], i / n)
                          )
                      ]
                    : undefined
            });
        }
    }
    // Query only nearby indexed ribbons when a fixture batch is built.
    // The margin includes half a ribbon segment on either side of a tile.
    const runwayLights = createRunwayLights(height, (lane, x, z) => {
        for (
            let i = Math.floor((x - 65) / TILE);
            i <= Math.floor((x + 65) / TILE);
            i++
        )
            for (
                let j = Math.floor((z - 65) / TILE);
                j <= Math.floor((z + 65) / TILE);
                j++
            )
                for (const { ribbon } of index.get(i + ',' + j)?.ribbons ??
                    []) {
                    if (
                        ribbon.points === lane.points ||
                        ribbon.kind === 'taxiPaint'
                    )
                        continue;
                    if (
                        distanceToLine(x, z, ribbon.points) <
                        ribbon.width / 2 + 1.4
                    )
                        return false;
                }
        return true;
    });
    const azadi = azadiLayout(world);
    const azadiPaths = new Set(azadi?.paths || []);
    const azadiWater = new Set(azadi?.fountains || []);
    const defaultPaved = pavedAirfieldDefault(world.data);
    /** @type {Set<string>} */
    const numbers = new Set();
    for (const f of world.data.features) {
        if (
            !isSurfaceFeature(f) ||
            isStructuredBridge(f) ||
            world.quays?.replaced.has(f.id) ||
            azadiPaths.has(f) ||
            !f.line ||
            !['road', 'runway', 'taxiway'].includes(f.kind)
        )
            continue;
        const kind =
            f.kind === 'road'
                ? roadKind(f, world)
                : pavedAirfieldSurface(f, defaultPaved)
                  ? 'asphalt'
                  : 'grass';
        if (!kind) continue;
        const width = f.kind === 'road' ? roadWidth(f) : f.width || 20;
        const bridge = bridgeProfile(f, height);
        /** @param {number} ribbonWidth @param {SurfaceKind} ribbonKind */
        const addRibbon = (ribbonWidth, ribbonKind) =>
            indexRibbon(
                {
                    points: f.points,
                    width: ribbonWidth,
                    kind: ribbonKind,
                    bridge: ribbonKind === 'taxiPaint' ? undefined : bridge
                },
                TILE,
                (x, z, ribbon) => {
                    const key = x + ',' + z;
                    let tile = index.get(key);
                    const priority =
                        ribbonKind === 'path'
                            ? 2
                            : ribbonKind === 'road'
                              ? 1
                              : 0;
                    if (!tile) {
                        tile = {
                            x: (x + 0.5) * TILE,
                            z: (z + 0.5) * TILE,
                            y: height((x + 0.5) * TILE, (z + 0.5) * TILE),
                            strips: [],
                            priority
                        };
                        index.set(key, tile);
                    }
                    tile.priority = Math.min(tile.priority, priority);
                    (tile.ribbons ??= []).push(ribbon);
                }
            );
        addRibbon(width, kind);
        if (f.kind === 'taxiway' && kind === 'asphalt')
            addRibbon(0.25, 'taxiPaint');
        if (f.kind !== 'runway') continue;
        const a = f.points[0],
            b = f.points[f.points.length - 1],
            length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dx = (b[0] - a[0]) / length,
            dz = (b[1] - a[1]) / length;
        /** @param {number} from @param {number} to @param {number} offset @param {number} w @param {SurfaceKind} kind */
        const line = (from, to, offset, w, kind) =>
            add(
                a[0] + dx * from - dz * offset,
                a[1] + dz * from + dx * offset,
                a[0] + dx * to - dz * offset,
                a[1] + dz * to + dx * offset,
                w,
                kind
            );
        if (f.aeroway === 'helipad') {
            // Helicopter landing strip: outline, H marks and landing circle.
            // No fixed-wing threshold bars, tyre streaks or dashed centreline.
            line(20, length - 20, -width * 0.4, 0.5, 'paint');
            line(20, length - 20, width * 0.4, 0.5, 'paint');
            for (const t of [85, length - 85]) {
                line(t - 6, t + 6, -4, 1.2, 'paint');
                line(t - 6, t + 6, 4, 1.2, 'paint');
                add(
                    a[0] + dx * t + dz * 4,
                    a[1] + dz * t - dx * 4,
                    a[0] + dx * t - dz * 4,
                    a[1] + dz * t + dx * 4,
                    1.2,
                    'paint'
                );
            }
            const cx = (a[0] + b[0]) / 2,
                cz = (a[1] + b[1]) / 2;
            for (let i = 0; i < 48; i++) {
                const u = (i * Math.PI) / 24,
                    v = ((i + 1) * Math.PI) / 24;
                add(
                    cx + Math.cos(u) * 10,
                    cz + Math.sin(u) * 10,
                    cx + Math.cos(v) * 10,
                    cz + Math.sin(v) * 10,
                    0.5,
                    'paint'
                );
            }
            continue;
        }
        runwayLights.register({
            points: f.points,
            width,
            paved: kind === 'asphalt'
        });
        if (kind === 'asphalt') {
            for (let t = 160; t < length - 160; t += 60)
                line(t, Math.min(t + 30, length - 160), 0, 0.9, 'paint');
            line(15, length - 15, -width * 0.46, 0.45, 'paint');
            line(15, length - 15, width * 0.46, 0.45, 'paint');
            for (const side of [-1, 1])
                for (let i = 1; i <= 4; i++) {
                    line(30, 65, side * i * width * 0.08, 1.5, 'paint');
                    line(
                        length - 65,
                        length - 30,
                        side * i * width * 0.08,
                        1.5,
                        'paint'
                    );
                }
            // Leave room for the threshold, numbers and a clear midsection.
            if (length > 430) {
                const first = Math.min(150, length * 0.19),
                    limit = Math.min(795, length * 0.46);
                const span = Math.min(width * 0.65, 19);
                line(first, limit, 0, span, 'wear');
                line(length - first, length - limit, 0, span, 'wear');
            }
            const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
            const ref = f.ref?.split('/');
            const forward = String(Math.round(bearing / 10) || 36).padStart(
                2,
                '0'
            );
            const reverse = String(
                (Math.round(bearing / 10) + 18) % 36 || 36
            ).padStart(2, '0');
            const pair = ref?.length === 2 ? ref : [forward, reverse];
            const difference = (/** @type {string} */ label) =>
                Math.abs(
                    ((parseInt(label, 10) * 10 - bearing + 540) % 360) - 180
                );
            if (difference(pair[1]) < difference(pair[0])) pair.reverse();
            numbers.add(pair[0]);
            numbers.add(pair[1]);
            line(95, 120, 0, 14, `number${pair[0]}`);
            line(length - 95, length - 120, 0, 14, `number${pair[1]}`);
        } else {
            // Grass strips have sparse boundary indicators, not paved-runway stripes.
            for (let t = 0; t < length; t += 120)
                for (const side of [-1, 1])
                    line(t, t + 4, side * width * 0.47, 1.5, 'paint');
        }
    }
    /** @param {number} x @param {number} z @param {import('./scenerySurfaces.js').SurfacePatch} patch */
    const addPatch = (x, z, patch) => {
        const key = `${x},${z}`;
        let tile = index.get(key);
        if (!tile) {
            tile = {
                x: (x + 0.5) * TILE,
                z: (z + 0.5) * TILE,
                y: height((x + 0.5) * TILE, (z + 0.5) * TILE),
                strips: [],
                priority: patch.kind === 'road' ? 1 : 2
            };
            index.set(key, tile);
        }
        if (patch.kind === 'asphalt' || patch.kind === 'grass')
            tile.priority = 0;
        (tile.patches ??= []).push(patch);
    };
    for (const junction of world.data.city
        ? []
        : roadJunctions(world.data.features)) {
        if (world.versailles?.local(junction.x, junction.z)) continue;
        const points = junctionPoints(junction);
        const xs = points.map((p) => p[0]),
            zs = points.map((p) => p[1]);
        for (
            let x = Math.floor(Math.min(...xs) / TILE);
            x <= Math.floor(Math.max(...xs) / TILE);
            x++
        )
            for (
                let z = Math.floor(Math.min(...zs) / TILE);
                z <= Math.floor(Math.max(...zs) / TILE);
                z++
            ) {
                const clipped = clipRectangle(
                    points,
                    x * TILE,
                    z * TILE,
                    (x + 1) * TILE,
                    (z + 1) * TILE
                );
                if (clipped.length >= 3) {
                    const key = x + ',' + z;
                    let tile = index.get(key);
                    if (!tile) {
                        tile = {
                            x: (x + 0.5) * TILE,
                            z: (z + 0.5) * TILE,
                            y: height((x + 0.5) * TILE, (z + 0.5) * TILE),
                            strips: [],
                            priority: 1
                        };
                        index.set(key, tile);
                    }
                    (tile.junctions ??= []).push(junction);
                }
            }
    }
    indexScenerySurfaces(
        {
            ...world,
            data: {
                ...world.data,
                features: world.data.features.filter((f) => !azadiWater.has(f))
            }
        },
        TILE,
        addPatch
    );
    const waterEffects = createWaterEffects();
    const ballast = createBallastTexture();
    const grain = noiseTexture(512, false),
        grass = noiseTexture(512, true),
        coarse = noiseTexture(128, false);
    const numberMaps = new Map(
        [...numbers].map((label) => [label, numberTexture(label)])
    );
    /** @type {THREE.CanvasTexture|undefined} */
    let rubber;
    const textures = [ballast, grain, grass, coarse, ...numberMaps.values()];
    /** @typedef {{group:THREE.Group,materials:THREE.MeshStandardMaterial[],alpha:number,airfieldAlpha?:number,last:number}} CachedTile */
    /** @type {Map<string,CachedTile>} */ const cache = new Map();
    const roadBlend = { range: { value: 0 } };
    let reach = 0;
    let scan = 0,
        clock = 0,
        lastQuality = '',
        disposed = false;
    /** @type {{key:string,distance:number}[]} */ let wanted = [];
    /** @param {CachedTile} tile */
    function disposeTile(tile) {
        group.remove(tile.group);
        tile.group.traverse((o) => {
            if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
        tile.materials.forEach((m) => m.dispose());
    }
    // Each 500 m cell has a single street pack owner. Keep its permanent
    // runway, bridge and water surfaces intact while local ribbons change.
    const city = world.data.city;
    // When a pack arrives late, add just its ribbons to the existing tile.
    // Water, runway paint and permanent roads retain their current coverage.
    /** @type {Map<string,Tile>} */
    const dirty = new Map();
    city?.register(
        's',
        (/** @type {import('./cityStream.js').Streets} */ pack) => {
            /** @type {Map<string,Tile|undefined>} */
            const original = new Map();
            for (const [key, cell] of Object.entries(pack)) {
                const base = index.get(key);
                original.set(key, base);
                const [x, z] = key
                    .split(',')
                    .map((i) => (Number(i) + 0.5) * TILE);
                const ribbons = [...(base?.ribbons || [])];
                for (const [ribbon, spans] of cell.ribbons || [])
                    ribbons.push({ ribbon, spans: new Uint32Array(spans) });
                index.set(key, {
                    ...base,
                    x,
                    z,
                    y: base?.y ?? height(x, z),
                    priority: Math.min(
                        base?.priority ?? 2,
                        cell.junctions ||
                            ribbons.some((r) => r.ribbon.kind === 'road')
                            ? 1
                            : 2
                    ),
                    strips: base?.strips ?? [],
                    ribbons,
                    junctions: cell.junctions
                });
                if (cache.has(key))
                    dirty.set(key, {
                        x,
                        z,
                        y: base?.y ?? height(x, z),
                        priority: 1,
                        strips: [],
                        ribbons: ribbons.slice(base?.ribbons?.length ?? 0),
                        junctions: cell.junctions
                    });
            }
            scan = 0;
            return () => {
                for (const [key, base] of original) {
                    if (base) index.set(key, base);
                    else index.delete(key);
                    const old = cache.get(key);
                    if (old) {
                        disposeTile(old);
                        cache.delete(key);
                    }
                    dirty.delete(key);
                }
                scan = 0;
            };
        }
    );
    /** @param {Tile} tile */
    function build(tile) {
        const root = new THREE.Group();
        let hasAirfield = false;
        const materials = [];
        /** @type {Map<SurfaceKind,{p:number[],uv:number[],water:number[]}>} */ const buckets =
            new Map();
        for (const strip of (function* () {
            yield* ribbonStrips(tile.ribbons || []);
            yield* tile.strips;
        })()) {
            let bucket = buckets.get(strip.kind);
            if (!bucket) {
                bucket = { p: [], uv: [], water: [] };
                buckets.set(strip.kind, bucket);
            }
            const dx = strip.bx - strip.ax,
                dz = strip.bz - strip.az,
                len = Math.hypot(dx, dz);
            if (len < 0.01) continue;
            const nx = ((-dz / len) * strip.width) / 2,
                nz = ((dx / len) * strip.width) / 2;
            const corners = strip.corners || [
                [strip.ax + nx, strip.az + nz],
                [strip.bx + nx, strip.bz + nz],
                [strip.bx - nx, strip.bz - nz],
                [strip.ax - nx, strip.az - nz]
            ];
            const overlay =
                strip.kind.startsWith('number') ||
                ['taxiPaint', 'paint', 'wear'].includes(strip.kind);
            // Split every surface at the base terrain's triangle boundaries.
            // Corner-only height sampling lets long/wide strips cut through hills.
            const triangles = clipToTerrain(corners, world);
            for (const [x, z] of triangles) {
                bucket.p.push(
                    x,
                    surfaceElevation(strip.bridge, x, z, height(x, z)) +
                        (overlay ? 0.08 : strip.kind === 'path' ? 0.025 : 0.04),
                    z
                );
                if (strip.wear) {
                    // Retain one UV span across all clipped strips, in landing direction.
                    const [from, step] = strip.wear;
                    bucket.uv.push(
                        0.5 +
                            ((x - strip.ax) * (-dz / len) +
                                (z - strip.az) * (dx / len)) /
                                strip.width,
                        1 -
                            (from +
                                (step *
                                    ((x - strip.ax) * dx +
                                        (z - strip.az) * dz)) /
                                    (len * len))
                    );
                } else if (strip.kind.startsWith('number')) {
                    bucket.uv.push(
                        0.5 -
                            ((x - strip.ax) * (-dz / len) +
                                (z - strip.az) * (dx / len)) /
                                strip.width,
                        ((x - strip.ax) * dx + (z - strip.az) * dz) /
                            (len * len)
                    );
                } else bucket.uv.push(x / 4, z / 4);
            }
        }
        /** @returns {Generator<import('./scenerySurfaces.js').SurfacePatch>} */
        function* patches() {
            for (const junction of tile.junctions || []) {
                const points = clipRectangle(
                    junctionPoints(junction),
                    tile.x - TILE / 2,
                    tile.z - TILE / 2,
                    tile.x + TILE / 2,
                    tile.z + TILE / 2
                );
                if (points.length >= 3)
                    yield { points, kind: 'road', offset: 0.04 };
            }
            yield* tile.patches || [];
        }
        for (const patch of patches()) {
            let bucket = buckets.get(patch.kind);
            if (!bucket) {
                bucket = { p: [], uv: [], water: [] };
                buckets.set(patch.kind, bucket);
            }
            const triangles = clipToTerrain(patch.points, world);
            for (let i = 0; i < triangles.length; i += 3) {
                const tri = triangles.slice(i, i + 3);
                if (
                    (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) -
                        (tri[1][1] - tri[0][1]) * (tri[2][0] - tri[0][0]) >
                    0
                )
                    tri.reverse();
                for (const [x, z] of tri) {
                    const y = surfaceElevation(
                        patch.bridge,
                        x,
                        z,
                        height(x, z)
                    );
                    bucket.p.push(x, y + (patch.offset ?? 0.035), z);
                    if (patch.kind === 'water')
                        bucket.water.push(patch.waterCharacter ?? 0.55);
                    if (
                        patch.kind === 'ballast' &&
                        patch.origin &&
                        patch.direction
                    ) {
                        const [dx, dz] = patch.direction,
                            rx = x - patch.origin[0],
                            rz = z - patch.origin[1];
                        bucket.uv.push(
                            0.5 + (-rx * dz + rz * dx) / 3.4,
                            (rx * dx + rz * dz) / 0.75
                        );
                    } else bucket.uv.push(x / 4, z / 4);
                }
            }
        }
        for (const [kind, b] of buckets) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute(
                'position',
                new THREE.Float32BufferAttribute(b.p, 3)
            );
            geometry.setAttribute(
                'uv',
                new THREE.Float32BufferAttribute(b.uv, 2)
            );
            if (kind === 'water') {
                geometry.setAttribute(
                    'waterCharacter',
                    new THREE.Float32BufferAttribute(b.water, 1)
                );
                // Follow the terrain at shorelines without reflecting each
                // DEM triangle. The water shader adds the local ripples.
                const normals = new Float32Array(b.p.length);
                for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
                geometry.setAttribute(
                    'normal',
                    new THREE.BufferAttribute(normals, 3)
                );
            } else geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
            const paint =
                    kind === 'taxiPaint' ||
                    kind === 'paint' ||
                    kind.startsWith('number'),
                wear = kind === 'wear';
            const material = new THREE.MeshStandardMaterial({
                color:
                    kind === 'path'
                        ? 0xbdb59f
                        : kind === 'taxiPaint'
                          ? 0xe9c650
                          : kind === 'water'
                            ? streets || regional
                                ? 0x526966
                                : 0x4b8d9b
                            : kind === 'bank'
                              ? 0x797a58
                              : kind === 'rail'
                                ? 0xaab0b4
                                : kind === 'ballast'
                                  ? 0xb8b2a7
                                  : paint
                                    ? 0xf0edce
                                    : wear
                                      ? 0x16171b
                                      : kind === 'grass'
                                        ? 0x94ab70
                                        : kind === 'road'
                                          ? regional
                                              ? LOCAL_ROAD_ALBEDO
                                              : CITY_ROAD_ALBEDO
                                          : 0x939ca3,
                roughness: kind === 'rail' ? 0.45 : 1,
                metalness: kind === 'rail' ? 0.35 : 0,
                transparent: true,
                opacity: 0,
                depthWrite: false,
                side: THREE.FrontSide,
                polygonOffset: true,
                // Water already follows the terrain triangles with a height offset.
                // A slope-scaled depth bias can pull it in front of low bridge decks.
                polygonOffsetFactor:
                    kind === 'water' || kind === 'bank'
                        ? 0
                        : wear
                          ? -2.5
                          : paint
                            ? -3
                            : -2,
                polygonOffsetUnits: -2
            });
            if (kind === 'road' && world.data.airfield?.includes('OIII')) {
                // Road overlays can sit centimetres below a structure approach.
                // Offset only their shadow lookup to avoid striped contact shadows;
                // actual surface depth and the rest of the scene's bias stay intact.
                material.onBeforeCompile = (shader) => {
                    shader.vertexShader = shader.vertexShader.replace(
                        '#include <shadowmap_vertex>',
                        THREE.ShaderChunk.shadowmap_vertex.replace(
                            'directionalLightShadows[ i ].shadowNormalBias',
                            'max(0.5, directionalLightShadows[ i ].shadowNormalBias)'
                        )
                    );
                };
                material.customProgramCacheKey = () => 'road-contact-shadow-v1';
            }
            if (kind === 'water') waterEffects.attach(material);
            if (kind === 'road') material.userData.roadBlend = roadBlend;
            if (kind === 'asphalt' || paint || wear) {
                hasAirfield = true;
                airfieldFade(material, roadBlend);
            }
            material.userData.kind = kind;
            material.userData.maximum = wear ? 0.79 : 1;
            if (wear) material.map = rubber ??= rubberTexture();
            if (kind.startsWith('number'))
                material.map = numberMaps.get(kind.slice(6)) || null;
            materials.push(material);
            const mesh = new THREE.Mesh(geometry, material);
            mesh.receiveShadow = true;
            // Composite terrain overlays before transparent airborne effects
            // (afterburner, canopy, etc.), while retaining surface/paint order.
            mesh.renderOrder =
                kind === 'bank'
                    ? -4
                    : kind === 'water'
                      ? -3
                      : paint
                        ? -0.5
                        : kind === 'rail' || wear
                          ? -1
                          : -2;
            root.add(mesh);
        }
        group.add(root);
        return {
            group: root,
            materials,
            alpha: 0,
            airfieldAlpha: hasAirfield ? 0 : undefined,
            last: clock
        };
    }
    return {
        group,
        waterEffects,
        runwayLights,
        /** @param {{x:number,y:number,z:number}} position @param {string} quality @param {number} delta @param {number} [animationDelta] @param {number} [scale] @param {{x:number,z:number}} [velocity] */
        update(
            position,
            quality,
            delta,
            animationDelta = 0,
            scale = 1,
            velocity
        ) {
            if (disposed) return;
            waterEffects.update(animationDelta, quality);
            streets?.update(position, quality, delta, scale);
            clock += delta;
            scan -= delta;
            const lowRoads =
                quality === 'low' &&
                (Boolean(streets) ||
                    world.data.landscape === 'arid' ||
                    !!world.data.city);
            const settings = lowRoads
                ? TEHRAN_LOW_ROADS
                : (GROUND_DETAIL_PRESETS[
                      /** @type {keyof typeof GROUND_DETAIL_PRESETS} */ (
                          quality
                      )
                  ] ?? GROUND_DETAIL_PRESETS.high);
            if (scan <= 0 || quality !== lastQuality) {
                wanted = [];
                // Reject distant cells before the velocity projection and
                // distance calculation. Include the maximum lead and cache margin.
                const scanReach =
                    (settings.radius * 1.15 + 300) * scale + TILE / 2;
                if (settings.radius)
                    for (const [key, tile] of index) {
                        if (
                            Math.abs(position.x - tile.x) > scanReach ||
                            Math.abs(position.z - tile.z) > scanReach
                        )
                            continue;
                        if (
                            lowRoads &&
                            !tile.strips.some((s) => s.kind === 'road') &&
                            !tile.ribbons?.some(
                                (s) => s.ribbon.kind === 'road'
                            ) &&
                            !tile.junctions?.length &&
                            !tile.patches?.some((p) => p.kind === 'road')
                        )
                            continue;
                        const dx = Math.max(
                                0,
                                Math.abs(position.x - tile.x) - TILE / 2
                            ),
                            dz = Math.max(
                                0,
                                Math.abs(position.z - tile.z) - TILE / 2
                            ),
                            dy = Math.max(
                                0,
                                Math.abs(position.y - tile.y) - 60
                            );
                        // Pull the next tiles forward in the queue, preserving the cap.
                        const ahead = velocity
                            ? Math.min(
                                  300,
                                  Math.max(
                                      0,
                                      ((tile.x - position.x) * velocity.x +
                                          (tile.z - position.z) * velocity.z) /
                                          Math.max(
                                              1,
                                              Math.hypot(
                                                  tile.x - position.x,
                                                  tile.z - position.z
                                              )
                                          )
                                  )
                              )
                            : 0;
                        const distance = Math.max(
                            0,
                            Math.hypot(dx, dz, dy) / scale - ahead
                        );
                        if (
                            distance < settings.radius ||
                            (cache.has(key) &&
                                distance < settings.radius * 1.15)
                        )
                            wanted.push({ key, distance });
                    }
                wanted.sort(
                    (a, b) =>
                        a.distance +
                        (index.get(a.key)?.priority || 0) * 80 -
                        (b.distance + (index.get(b.key)?.priority || 0) * 80)
                );
                // Priority includes velocity and surface type. Bound the visible
                // road layer by the nearest skipped tile, regardless of its rank.
                reach = roadReach(settings.radius, scale);
                for (let i = settings.tiles; i < wanted.length; i++)
                    reach = Math.min(
                        reach,
                        roadReach(
                            settings.radius,
                            scale,
                            wanted[i].distance * scale
                        )
                    );
                wanted = wanted.slice(0, settings.tiles);
                // Rescan before a fast follow camera travels half a tile.
                scan = velocity
                    ? Math.min(
                          0.25,
                          180 / Math.max(1, Math.hypot(velocity.x, velocity.z))
                      )
                    : 0.25;
            }
            roadBlend.range.value =
                lastQuality === quality
                    ? THREE.MathUtils.damp(
                          roadBlend.range.value,
                          reach,
                          6,
                          delta
                      )
                    : reach;
            const distances = new Map(wanted.map((t) => [t.key, t.distance]));
            let built = 0;
            const buildStart = performance.now();
            for (const { key } of wanted)
                if (
                    (!cache.has(key) || dirty.has(key)) &&
                    built < 2 &&
                    (built === 0 || performance.now() - buildStart < 4)
                ) {
                    if (!cache.has(key) && cache.size >= CACHE_LIMIT) {
                        const candidate = [...cache]
                            .filter(([k]) => !distances.has(k))
                            .sort((a, b) => a[1].last - b[1].last)[0];
                        if (!candidate) continue;
                        disposeTile(candidate[1]);
                        cache.delete(candidate[0]);
                    }
                    const previous = cache.get(key);
                    const extra = dirty.get(key);
                    if (previous && extra) {
                        const layer = build(extra);
                        for (const m of layer.materials)
                            m.userData.roadArrival = clock;
                        previous.group.add(layer.group);
                        previous.materials.push(...layer.materials);
                    } else {
                        cache.set(
                            key,
                            build(/** @type {Tile} */ (index.get(key)))
                        );
                    }
                    dirty.delete(key);
                    built++;
                }
            for (const [key, tile] of cache) {
                const distance = distances.get(key),
                    target =
                        distance === undefined
                            ? 0
                            : detailOpacity(distance, settings.radius);
                tile.alpha = THREE.MathUtils.lerp(
                    tile.alpha,
                    target,
                    1 - Math.exp(-delta * 6)
                );
                // Loading and eviction can fade in time. Using the tile's
                // distance-based alpha as well would reintroduce 500 m seams.
                if (tile.airfieldAlpha !== undefined)
                    tile.airfieldAlpha = THREE.MathUtils.damp(
                        tile.airfieldAlpha,
                        target > 0 ? 1 : 0,
                        6,
                        delta
                    );
                tile.group.visible =
                    tile.alpha > 0.005 || (tile.airfieldAlpha ?? 0) > 0.005;
                if (distance !== undefined) tile.last = clock;
                for (const material of tile.materials) {
                    const kind = material.userData.kind;
                    material.visible = !lowRoads || kind === 'road';
                    if (kind === 'ballast') {
                        const map = settings.fine ? ballast : coarse;
                        if (material.map !== map) {
                            material.map = map;
                            material.needsUpdate = true;
                        }
                    } else if (
                        !kind.startsWith('number') &&
                        ![
                            'water',
                            'bank',
                            'rail',
                            'taxiPaint',
                            'paint',
                            'wear'
                        ].includes(kind)
                    ) {
                        const map =
                            kind === 'grass'
                                ? grass
                                : settings.fine
                                  ? grain
                                  : coarse;
                        // An active WebGPU material retains the texture binding.
                        // Removing it while the old pass is observed can break a live downgrade.
                        const bump =
                            settings.fine || material.bumpMap ? map : null;
                        material.bumpScale = settings.fine
                            ? kind === 'grass'
                                ? 0.006
                                : 0.008
                            : 0;
                        if (material.map !== map || material.bumpMap !== bump) {
                            material.map = map;
                            material.bumpMap = bump;
                            material.needsUpdate = true;
                        }
                    }
                    const arrival = material.userData.roadArrival;
                    const airfield =
                        material.userData.roadBlend && kind !== 'road';
                    material.opacity =
                        (airfield ? (tile.airfieldAlpha ?? 0) : tile.alpha) *
                        material.userData.maximum *
                        (arrival === undefined
                            ? 1
                            : THREE.MathUtils.smoothstep(
                                  clock - arrival,
                                  0,
                                  0.55
                              ));
                    // The opaque terrain already owns the runway depth. At a
                    // grazing angle, biased pavement depth can hide the paint
                    // drawn immediately afterwards. Keep testing the terrain,
                    // aircraft and structures, but never write asphalt depth.
                    material.depthWrite = !airfield && material.opacity > 0.995;
                }
            }
            lastQuality = quality;
            const unused = [...cache]
                .filter(([key, t]) => !distances.has(key) && !t.group.visible)
                .sort((a, b) => a[1].last - b[1].last);
            for (const [key, tile] of unused)
                if (cache.size > CACHE_LIMIT || clock - tile.last > 15) {
                    disposeTile(tile);
                    cache.delete(key);
                }
        },
        stats() {
            return {
                waterAnimationTime: waterEffects.uniforms.waterTime.value,
                ...(streets && {
                    parisStreetTiles: streets.group.children.length
                }),
                groundDetailTiles: cache.size,
                groundDetailVisible: [...cache.values()].filter(
                    (t) => t.group.visible
                ).length,
                groundDetailGeometries: [...cache.values()].reduce(
                    (n, t) => n + t.group.children.length,
                    0
                )
            };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const tile of cache.values()) disposeTile(tile);
            cache.clear();
            textures.forEach((t) => t.dispose());
            rubber?.dispose();
            waterEffects.dispose();
            runwayLights.dispose();
            streets?.dispose();
            index.clear();
        }
    };
}

// Shared paired tracks, generated once on entry to a paved touchdown zone.
function rubberTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 1024;
    const g = c.getContext('2d');
    if (!g) throw new Error('No runway texture context');
    let seed = 8734;
    const rand = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 330; i++) {
        const y = 20 + rand() ** 1.25 * 600,
            end = Math.min(1017, y + rand() ** 1.3 * 390 + 32);
        const center = 128 + (rand() + rand() - 1) * 49,
            space = 26 + rand() * 39,
            drift = (rand() - 0.5) * 8;
        for (const sign of [-1, 1]) {
            const x = center + sign * space;
            if (x < 8 || x > 248) continue;
            const a = g.createLinearGradient(0, y, 0, end);
            const density = (0.025 + 0.14 * rand() ** 2) * (1 - y / 930);
            for (const [t, f] of [
                [0, 0],
                [0.045, 0.95],
                [0.22, 1],
                [0.51, 0.61],
                [1, 0]
            ])
                a.addColorStop(t, 'rgba(255,255,255,' + density * f + ')');
            g.fillStyle = a;
            g.save();
            g.translate(x, 0);
            g.transform(
                1,
                0,
                drift / (end - y),
                1,
                (-drift * y) / (end - y),
                0
            );
            const w = 2 + rand() * 4;
            g.fillRect(0, y, w, end - y);
            g.fillRect(w + 1, y, w * 0.55, end - y);
            g.restore();
        }
    }
    const m = new THREE.CanvasTexture(c);
    m.anisotropy = 4;
    m.name = 'Touchdown deposits';
    return m;
}
