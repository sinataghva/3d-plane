import { elevationAt } from '../scenery/heightPages.js';
import {
    DRY_ROAD_PAINT,
    roadWidth,
    roadPaint
} from '../scenery/roadSurface.js';
import { parcelColor } from '../scenery/regionalLife.js';
import {
    TEHRAN_SOIL,
    tehranGroundColor,
    paintRoadVerge
} from './tehranGroundStyle.js';
import {
    isSurfaceFeature,
    pavedAirfieldSurface,
    pavedAirfieldDefault
} from '../scenery/surfaceFeatures.js';
import { regionalLandmarks } from '../scenery/regionalLandmarks.js';
/** @typedef {import('../scenery/geography.js').Geography} Geography */
export const TEMPERATE_SOIL = '#859467';
export const LAND_COLORS = {
    dry: '#b6a482',
    forest: '#345d3f',
    field: '#aaa773',
    grass: '#7d9b61',
    urban: '#aaa79a',
    airfield: '#899e67',
    water: '#4b8d9b',
    taxiway: '#a2ac79',
    building: '#ddd1b5'
};
// Reuse the same parcel colour at every terrain resolution. Keep navigation
// map strokes separate so the map remains legible at small scales.
const fields = [
    '#9d9b6c',
    '#b2a778',
    '#8c9863',
    '#a19e70',
    '#b8a47a',
    '#989663'
];
/** @param {string} id */
export function fieldColor(id) {
    let hash = 0;
    for (const c of id) hash = (Math.imul(31, hash) + c.charCodeAt(0)) >>> 0;
    return fields[hash % fields.length];
}
/** @param {import('../scenery/geography.js').GeoFeature} f */
export function frenchRoadColor(f) {
    return roadPaint(f);
}
/** Shared geographic surface for the 3D terrain and overview map.
 * @param {Geography} world @param {number} size @param {boolean} [map] @param {HTMLCanvasElement} [reliefCanvas] @param {CanvasImageSource} [landTint]
 */
export function createGeographicCanvas(
    world,
    size = 2048,
    map = false,
    reliefCanvas,
    landTint
) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = Math.round((size * world.depth) / world.width);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Map drawing unavailable');
    const sx = canvas.width / world.width,
        sy = canvas.height / world.depth;
    const frenchGround =
        !map && !world.data.fabric && world.data.landscape !== 'arid';
    const tehranGround = !map && world.data.airfield?.includes('OIII');
    ctx.fillStyle = tehranGround
        ? TEHRAN_SOIL
        : world.data.landscape === 'arid'
          ? '#b6a482'
          : TEMPERATE_SOIL;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    /** @param {number[][]} points */
    const path = (points) => {
        points.forEach(([x, z], i) => {
            const px = (x - world.minX) * sx,
                py = (z - world.minZ) * sy;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
    };
    const order = [
        'dry',
        ...(world.data.airfield?.includes('LFPB')
            ? ['urban', 'field', 'grass']
            : ['grass', 'field', 'urban']),
        'forest',
        'airfield',
        'water',
        'road',
        'rail',
        'waterway',
        'taxiway',
        'runway',
        'building'
    ];
    for (const kind of order) {
        if (kind === 'airfield' && tehranGround && landTint) {
            ctx.save();
            ctx.globalAlpha = 0.68;
            ctx.drawImage(landTint, 0, 0, canvas.width, canvas.height);
            ctx.restore();
        }
        if (kind === 'road' && world.data.fabric)
            ctx.drawImage(world.data.fabric, 0, 0, canvas.width, canvas.height);
        if (kind === 'building' && !map) continue;
        for (const f of world.data.features.filter((f) => f.kind === kind)) {
            if (!isSurfaceFeature(f)) continue;
            ctx.beginPath();
            path(f.points);
            for (const h of f.holes) {
                ctx.closePath();
                path(h);
                ctx.closePath();
            }
            if (f.line) {
                // Ground ribbons stop at the thresholds. A round cap would
                // expose a half-disc of baked asphalt beyond each end.
                ctx.lineCap =
                    !map && kind === 'runway' && f.aeroway !== 'helipad'
                        ? 'butt'
                        : 'round';
                ctx.lineJoin = 'round';
                ctx.lineWidth = Math.max(
                    map ? 1 : 0.6,
                    (kind === 'road' ? roadWidth(f) : f.width || 4) * sx
                );
                ctx.strokeStyle =
                    kind === 'runway'
                        ? pavedAirfieldSurface(
                              f,
                              pavedAirfieldDefault(world.data)
                          )
                            ? '#647078'
                            : '#bfd098'
                        : kind === 'waterway'
                          ? '#4b8d9b'
                          : kind === 'taxiway'
                            ? pavedAirfieldDefault(world.data) &&
                              pavedAirfieldSurface(
                                  f,
                                  pavedAirfieldDefault(world.data)
                              )
                                ? '#647078'
                                : '#a2ac79'
                            : kind === 'rail'
                              ? '#756e63'
                              : kind === 'road' &&
                                  !map &&
                                  world.data.airfield?.includes('OIII')
                                ? DRY_ROAD_PAINT
                                : '#c3baa4';
                if (frenchGround && kind === 'road')
                    ctx.strokeStyle = frenchRoadColor(f);
                if (frenchGround && kind === 'road' && (f.width || 0) >= 4) {
                    ctx.save();
                    ctx.lineWidth += 1.8 * sx;
                    ctx.strokeStyle = '#979375';
                    ctx.stroke();
                    ctx.restore();
                }
                if (tehranGround) paintRoadVerge(ctx, f, sx);
                ctx.stroke();
                if (map && f.aeroway === 'helipad') {
                    const a = f.points[0],
                        b = f.points.at(-1) || a;
                    ctx.save();
                    ctx.fillStyle = '#f4f3d5';
                    ctx.font = `bold ${Math.max(5, 18 * sx)}px sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(
                        'H',
                        ((a[0] + b[0]) / 2 - world.minX) * sx,
                        ((a[1] + b[1]) / 2 - world.minZ) * sy
                    );
                    ctx.restore();
                }
                if (kind === 'runway' && f.aeroway !== 'helipad') {
                    ctx.strokeStyle = '#f4f3d5';
                    ctx.lineWidth = Math.max(0.8, sx * 1.5);
                    ctx.setLineDash([15 * sx, 15 * sx]);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }
            } else {
                ctx.closePath();
                ctx.fillStyle =
                    LAND_COLORS[
                        /** @type {keyof typeof LAND_COLORS} */ (kind)
                    ] || '#879469';
                if (tehranGround)
                    ctx.fillStyle = tehranGroundColor(f, ctx.fillStyle);
                if (frenchGround && kind === 'field')
                    ctx.fillStyle = fieldColor(f.id);
                if (f.palace) ctx.fillStyle = '#edc979';
                ctx.fillStyle = parcelColor(f, !!tehranGround, ctx.fillStyle);
                ctx.fill('evenodd');
            }
        }
    }
    const relief = reliefCanvas || createReliefCanvas(world);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(relief, 0, 0, canvas.width, canvas.height);
    if (map && world.data.airfield?.includes('LFPB')) {
        // Draw the two surveyed carriageways together, including tunnel sections.
        ctx.save();
        ctx.beginPath();
        for (const road of world.data.features)
            if (road.name === 'Boulevard périphérique') path(road.points);
        ctx.lineJoin = ctx.lineCap = 'round';
        for (const [width, color] of /** @type {[number,string][]} */ ([
            [6, '#514637'],
            [3.4, '#ffd982']
        ])) {
            ctx.lineWidth = width;
            ctx.strokeStyle = color;
            ctx.stroke();
        }
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#294954';
        ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
        ctx.strokeStyle = '#e5f4ed';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([17, 10]);
        ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
        ctx.restore();
    }
    if (map)
        for (const landmark of regionalLandmarks(world.data)) {
            const x = (landmark.x - world.minX) * sx,
                y = (landmark.z - world.minZ) * sy;
            ctx.fillStyle = '#ffe3a0';
            ctx.strokeStyle = '#65492a';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, y - 4);
            ctx.lineTo(x + 4, y);
            ctx.lineTo(x, y + 4);
            ctx.lineTo(x - 4, y);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
    return canvas;
}

/** Shared relief shading, stretched identically on overview and ground tiles.
 * @param {Geography} world */
export function createReliefCanvas(world) {
    const n = world.dem.size;
    const relief = document.createElement('canvas');
    relief.width = relief.height = n - 1;
    const shading = relief.getContext('2d');
    if (!shading) return relief;
    for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
            const h = elevationAt(world.dem, j * n + i),
                east = elevationAt(world.dem, j * n + i + 1),
                south = elevationAt(world.dem, (j + 1) * n + i);
            const shade = Math.max(
                -0.16,
                Math.min(0.16, (east - h + south - h) * 0.014)
            );
            shading.fillStyle =
                shade > 0
                    ? `rgba(10,24,18,${shade})`
                    : `rgba(255,255,230,${-shade})`;
            shading.fillRect(i, j, 1, 1);
        }
    return relief;
}
