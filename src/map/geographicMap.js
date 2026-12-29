import { drawMiniPlaces, drawMiniScale, placeMiniLabel } from './miniLabels.js';
/** @typedef {{position:{x:number,z:number},yawAngle:number,number:number,active?:boolean}} FormationContact */
/** @typedef {{position:{x:number,z:number},yawAngle:number,aircraft:'atlas',active?:boolean}} AtlasContact */
/** @typedef {FormationContact | AtlasContact} AirContact */
const ATLAS_COLOR = '#67efac';
import { mapPlaces } from './mapPlaces.js';
import { drawChartLabels } from './chartLabels.js';
import { drawRange, reserveRangeLabels } from '../range/map.js';
import { isJet } from '../aircraft/capabilities.js';
import {
    destinationProjection,
    getDestination,
    drawDestinationPin
} from './destination.js';
import { jetWaypoints } from '../flight/jetNavigation.js';
import { createGeographicCanvas } from './cartography.js';
import { CLOSE_DETAIL_WIDTH } from './detailMap.js';
import { drawPagedRadar } from './radarSurface.js';
import { formatHeading } from '../ui/hud.js';
/** @type {WeakMap<import('../scenery/geography.js').Geography, HTMLCanvasElement>} */
const canvases = new WeakMap();
/** @param {import('../scenery/geography.js').Geography} world */
export function mapImage(world) {
    const stream = world.data.buildingStream ?? world.data.city;
    if (stream) return stream.overview;
    let canvas = canvases.get(world);
    if (!canvas) {
        canvas = createGeographicCanvas(world, 2048, true);
        canvases.set(world, canvas);
    }
    return canvas;
}
/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} yaw @param {number} [size] @param {string} [color] */
export function drawAircraft(ctx, x, y, yaw, size = 1, color = '#ffd166') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 2 - yaw);
    ctx.scale(size, size);
    ctx.shadowColor = '#142524';
    ctx.shadowBlur = 5;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#fff7d5';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -15);
    for (const [a, b] of [
        [3, -4],
        [13, 5],
        [13, 8],
        [3, 4],
        [3, 11],
        [7, 14],
        [7, 16],
        [0, 13],
        [-7, 16],
        [-7, 14],
        [-3, 11],
        [-3, 4],
        [-13, 8],
        [-13, 5],
        [-3, -4]
    ])
        ctx.lineTo(a, b);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}
// Nose-up planform from the Airbus three-view. Widen the propeller bars
// slightly so all four can still be counted on the small radar canvas.
/** @type {Path2D | undefined} */
let atlasOutline;
/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y
 * @param {number} yaw @param {number} scale */
function drawAtlasContact(ctx, x, y, yaw, scale) {
    atlasOutline ??= new Path2D(
        'M 0 -22.5 Q 3 -21 3 -15 L 3 -9 L 21 -3 L 21 0 L 3 -1 ' +
            'Q 3 10 1.3 14.5 L 9 20 L 9.5 22.5 L 0 19 L -9.5 22.5 L -9 20 ' +
            'L -1.3 14.5 Q -3 10 -3 -1 L -21 0 L -21 -3 L -3 -9 L -3 -15 Q -3 -21 0 -22.5 Z'
    );
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 2 - yaw);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#10242d';
    ctx.fillStyle = ATLAS_COLOR;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.8;
    ctx.stroke(atlasOutline);
    ctx.fill(atlasOutline);
    for (const side of [-1, 1]) {
        for (const [span, nose] of [
            [7, -12],
            [13.5, -10]
        ]) {
            const hub = span * side;
            ctx.fillRect(hub - 1.2, nose, 2.4, 7);
            ctx.fillRect(hub - 2.8, nose - 0.6, 5.6, 1.6);
        }
    }
    ctx.restore();
}
// Optional, flight-local overlays share the actual pan, zoom and heading transforms.
/** @type {WeakMap<object,(ctx:CanvasRenderingContext2D,project:(p:number[])=>number[],miniSize:number)=>void>} */
export const flightMarkers = new WeakMap();

// An interactive full-map layer can reserve space before place labels are
// laid out, then paint its symbols last. The minimap never calls this hook.
/** @type {WeakMap<object,{
 * layout:(ctx:CanvasRenderingContext2D,project:(p:number[])=>number[],scale:number,width:number,height:number,boxes:number[][],playerPoint:number[])=>()=>void,
 * showPlace:(name:string,kind:string,zoom:number)=>boolean,
 * pick:(x:number,y:number)=>boolean
 * }>} */
export const overviewLayers = new WeakMap();

/** @type {WeakMap<object,{
 * draw:(ctx:CanvasRenderingContext2D,project:(p:number[])=>number[],size:number,yaw:number,boxes:number[][])=>void,
 * pick:(x:number,y:number)=>boolean
 * }>} */
export const miniLayers = new WeakMap();

// The HUD and full map use the same circuit guide.
/** @param {import('../flight/physics.js').PlaneState} state */
function circuitEnabled(state) {
    if (!isJet(state.aircraft) || typeof document === 'undefined') return false;
    const mode = document.getElementById('guide-mode');
    return mode instanceof HTMLSelectElement && mode.value === 'circuit';
}

/** @param {CanvasRenderingContext2D} ctx @param {number} width @param {number} height @param {import('../flight/physics.js').PlaneState} state @param {import('../scenery/geography.js').Geography} world @param {import('./mapViewport.js').MapView} [view] @param {ReturnType<typeof import('./detailMap.js').createDetailMap>} [detail] @param {AirContact[]} [contacts] @param {boolean} [touch] @param {import("./chartLabels.js").LabelMotion} [motion] */
export function drawOverview(
    ctx,
    width,
    height,
    state,
    world,
    view,
    detail,
    contacts = [],
    touch = false,
    motion
) {
    const { scale, w, h, left, top } = destinationProjection(
        width,
        height,
        world,
        view
    );
    ctx.fillStyle = '#10242d';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(mapImage(world), left, top, w, h);
    const extraLabels =
        detail?.draw(
            ctx,
            width,
            height,
            { left, top, scale },
            view?.zoom ?? 1
        ) ?? [];
    const layer = overviewLayers.get(state);
    const parisOverview =
        world.data.airfield?.includes('LFPB') && (view?.zoom ?? 1) <= 1.5;
    /** @param {number[]} p */
    const project = (p) => [
        left + (p[0] - world.minX) * scale,
        top + (p[1] - world.minZ) * scale
    ];
    const zoom = view?.zoom ?? 1;
    /** @type {import('./chartLabels.js').ChartLabel[]} */
    const labels = [...extraLabels];
    // Cull before measuring, allocating or sorting per-frame labels. The
    // priority order and landmark projections are shared with the minimap.
    for (const { point, name, kind, rank } of mapPlaces(world)) {
        const x = left + (point[0] - world.minX) * scale;
        const y = top + (point[1] - world.minZ) * scale;
        if (x < 0 || x > width || y < 0 || y > height) continue;
        if (rank > 5 && zoom < 1.6) continue;
        if (layer && kind !== 'airport' && !layer.showPlace(name, kind, zoom))
            continue;
        if (detail && kind === 'landmark') {
            ctx.fillStyle = '#ffe3a0';
            ctx.strokeStyle = '#65492a';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, y - 5);
            ctx.lineTo(x + 5, y);
            ctx.lineTo(x, y + 5);
            ctx.lineTo(x - 5, y);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        labels.push({ name, kind, point, priority: rank });
    }
    if (circuitEnabled(state)) {
        jetWaypoints(world).forEach((p, i) =>
            labels.push({
                name: `${i + 1} · ${p.name}`,
                point: [p.x, p.z],
                priority: -1
            })
        );
    }
    /** @type {number[][]} */ const boxes = [];
    reserveRangeLabels(boxes, world, scale, project);
    const x = Math.max(world.minX, Math.min(world.maxX, state.position.x)),
        z = Math.max(world.minZ, Math.min(world.maxZ, state.position.z));
    const p = project([x, z]);
    // Keep the ruler clear of the departure and nearby contacts on short charts.
    const shortChart = layer && height < 400;
    const desired = (height < 400 || width < 560 ? 44 : 100) / scale;
    const power = 10 ** Math.floor(Math.log10(desired));
    const meters =
        ([1, 2, 5, 10].find((n) => n * power >= desired) ?? 10) * power;
    const rulerWidth = meters * scale + 16;
    const rulerX = shortChart ? width - rulerWidth - 10 : 10;
    const rulerY = shortChart ? 6 : height - 44;
    const destination = getDestination();
    const formation = contacts.filter((c) => 'number' in c);
    {
        // Keep the map furniture and aircraft clear before placing captions.
        boxes.push(
            [8, 4, 55, 36],
            [rulerX - 4, rulerY - 4, rulerX + rulerWidth + 4, rulerY + 44]
        );
        if (parisOverview) boxes.push([6, height - 93, 162, height - 44]);
        if (!layer) boxes.push([p[0] - 16, p[1] - 16, p[0] + 16, p[1] + 16]);
        if (destination) {
            const [dx, dy] = project([destination.x, destination.z]);
            boxes.push([dx - 10, dy - 22, dx + 10, dy + 3]);
        }
        const paris = world.data.airfield?.includes('LFPB');
        const individual = (view?.zoom ?? 1) >= 32;
        let groupX = 0,
            groupY = 0;
        for (const contact of contacts) {
            const [cx, cy] = project([contact.position.x, contact.position.z]);
            const atlas = 'aircraft' in contact;
            const r = atlas ? 13 : contact.active ? 10 : 7;
            boxes.push([cx - r, cy - r, cx + r, cy + r]);
            if (atlas || individual)
                labels.push({
                    name: atlas
                        ? 'A400M Atlas' + (contact.active ? ' · You' : '')
                        : (paris ? 'Athos ' : 'F-5 ') + contact.number,
                    point: [contact.position.x, contact.position.z],
                    priority: -1,
                    color: atlas ? ATLAS_COLOR : '#69d2ff'
                });
            else {
                groupX += contact.position.x;
                groupY += contact.position.z;
            }
        }
        if (formation.length && !individual)
            labels.push({
                name:
                    (paris
                        ? touch
                            ? 'Patrouille'
                            : 'Patrouille de France'
                        : 'Golden Crown') +
                    ' · ' +
                    formation.length +
                    (touch ? '' : paris ? ' Alpha Jets' : ' F-5s') +
                    (formation.some((c) => c.active) ? ' · You lead' : ''),
                point: [groupX / formation.length, groupY / formation.length],
                priority: -1,
                color: '#69d2ff'
            });
    }
    const overlay = layer?.layout(ctx, project, scale, width, height, boxes, p);
    drawChartLabels(ctx, labels, boxes, project, {
        motion,
        width,
        height,
        zoom,
        gulf: Boolean(layer),
        rich: detail?.metrics.style === 'rich'
    });
    for (const contact of contacts) {
        const p = project([contact.position.x, contact.position.z]);
        if ('aircraft' in contact) {
            drawAtlasContact(ctx, p[0], p[1], contact.yawAngle, 0.62);
            continue;
        }
        drawAircraft(
            ctx,
            p[0],
            p[1],
            contact.yawAngle,
            contact.active ? 0.64 : 0.38,
            contact.active ? '#ffffff' : '#69d2ff'
        );
    }
    if (!layer)
        drawAircraft(ctx, p[0], p[1], state.yawAngle, height < 400 ? 0.75 : 1);
    ctx.fillStyle = '#edf5f1';
    ctx.font = '12px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText('N ↑', 16, 24);
    if (parisOverview) {
        ctx.save();
        ctx.fillStyle = '#10242deb';
        ctx.fillRect(10, height - 89, 148, 42);
        ctx.font = '11px system-ui';
        for (const [i, label] of [
            'Périphérique',
            'Playable boundary'
        ].entries()) {
            const y = height - 76 + i * 17;
            ctx.beginPath();
            ctx.setLineDash(i ? [4, 3] : []);
            ctx.strokeStyle = i ? '#e5f4ed' : '#ffd982';
            ctx.lineWidth = 2;
            ctx.moveTo(17, y);
            ctx.lineTo(36, y);
            ctx.stroke();
            ctx.fillStyle = '#edf5f1';
            ctx.fillText(label, 42, y + 4);
        }
        ctx.restore();
    }

    ctx.fillStyle = '#10242ddd';
    ctx.fillRect(rulerX, rulerY, rulerWidth, 36);
    ctx.fillStyle = '#edf5f1';
    ctx.fillRect(rulerX + 8, rulerY + 29, meters * scale, 2);
    ctx.fillText(
        meters >= 1000 ? `${meters / 1000} km` : `${meters} m`,
        rulerX + 8,
        rulerY + 20
    );
    if (destination) {
        const p = project([destination.x, destination.z]);
        drawDestinationPin(ctx, p[0], p[1]);
    }
    drawRange(ctx, world, scale, project);
    flightMarkers.get(state)?.(ctx, project, 0);
    overlay?.();
    const pilot = contacts.find((c) => c.active) ?? state;
    const outside =
        pilot.position.x < world.minX ||
        pilot.position.x > world.maxX ||
        pilot.position.z < world.minZ ||
        pilot.position.z > world.maxZ;
    const east = (pilot.position.x - world.spawn.x) / 1000,
        north = (world.spawn.z - pilot.position.z) / 1000;
    return `Heading ${formatHeading(pilot.yawAngle)}° · ${Math.abs(east).toFixed(1)} km ${east < 0 ? 'W' : 'E'} / ${Math.abs(north).toFixed(1)} km ${north < 0 ? 'S' : 'N'} of airfield${formation.length ? (world.data.airfield?.includes('LFPB') ? ' · Blue: Patrouille Alpha Jets · Gold: Rafale' : ' · Blue: Golden Crown F-5s · Gold: F-4') : ''}${contacts.length > formation.length ? ' · Green: A400M Atlas' : ''}${outside ? ' · Outside detailed area' : ''}`;
}
/** @param {CanvasRenderingContext2D} ctx @param {number} size @param {import('../flight/physics.js').PlaneState} state @param {import('../scenery/geography.js').Geography} world @param {AirContact[]} [contacts] @param {import("../flight/physics.js").PlaneState} [primary] @param {number} [range] */
export function drawRadar(
    ctx,
    size,
    state,
    world,
    contacts = [],
    primary = state,
    range = isJet(state.aircraft) ? 8000 : 1800
) {
    const center = size / 2,
        radius = center - 1;
    const scale = (2 * radius) / range;
    const angle = state.yawAngle - Math.PI / 2;
    const cos = Math.cos(angle),
        sin = Math.sin(angle);
    /** @param {number[]} point @param {number} [inset] */
    function project([x, z], inset = 0) {
        const dx = (x - state.position.x) * scale,
            dz = (z - state.position.z) * scale;
        const f = inset
            ? Math.min(1, (radius - inset) / Math.max(1, Math.hypot(dx, dz)))
            : 1;
        return [
            center + (dx * cos - dz * sin) * f,
            center + (dx * sin + dz * cos) * f
        ];
    }

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#10242d';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(angle);
    const stream = world.data.buildingStream ?? world.data.city;
    if (stream && (stream.index?.mapWidth ?? 0) > CLOSE_DETAIL_WIDTH)
        drawPagedRadar(ctx, world, stream, state.position, scale, range);
    else
        ctx.drawImage(
            mapImage(world),
            (world.minX - state.position.x) * scale,
            (world.minZ - state.position.z) * scale,
            world.width * scale,
            world.depth * scale
        );
    ctx.restore();

    const compact = size < 130;
    const boxes = [
        [0, size - 19, compact ? 34 : 49, size],
        [size - (compact ? 47 : 60), size - 14, size, size]
    ];
    /** @param {number} x @param {number} y @param {number} r */
    const reserve = (x, y, r) => boxes.push([x - r, y - r, x + r, y + r]);
    const northX = center + sin * (radius - 10),
        northY = center - cos * (radius - 10);
    drawRange(
        ctx,
        world,
        scale,
        (p) => {
            const pt = project(p, 10);
            reserve(pt[0], pt[1], 6);
            return pt;
        },
        true
    );
    const destination = getDestination();
    if (destination) {
        const f = compact ? 0.6 : 0.8;
        const [x, y] = project([destination.x, destination.z], 21 * f);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(f, f);
        drawDestinationPin(ctx, 0, 0);
        ctx.restore();
        boxes.push([x - 9 * f, y - 21 * f, x + 9 * f, y + 2]);
    }
    const tactical = miniLayers.get(primary);
    if (tactical) tactical.draw(ctx, project, size, state.yawAngle, boxes);
    else {
        const [px, py] = project([primary.position.x, primary.position.z], 10);
        reserve(px, py, 9);
        let atlasPoint;
        for (const contact of contacts) {
            const atlas = 'aircraft' in contact;
            const [x, y] = project(
                [contact.position.x, contact.position.z],
                atlas ? 12 : 6
            );
            reserve(x, y, atlas ? 10 : 5);
            if (atlas) {
                drawAtlasContact(
                    ctx,
                    x,
                    y,
                    contact.yawAngle - angle,
                    compact ? 0.36 : 0.5
                );
                atlasPoint = [x, y];
            } else
                drawAircraft(
                    ctx,
                    x,
                    y,
                    contact.yawAngle - angle,
                    0.22,
                    '#69d2ff'
                );
        }
        flightMarkers.get(primary)?.(ctx, project, size);
        drawAircraft(ctx, px, py, primary.yawAngle - angle, 0.48);
        if (atlasPoint)
            placeMiniLabel(
                ctx,
                size,
                boxes,
                atlasPoint[0],
                atlasPoint[1],
                'A400M',
                ATLAS_COLOR,
                11,
                compact ? 9 : 10
            );
    }
    if (circuitEnabled(state)) {
        jetWaypoints(world).forEach((point, i) => {
            const [x, y] = project([point.x, point.z]);
            if (Math.hypot(x - center, y - center) < radius - 9)
                placeMiniLabel(
                    ctx,
                    size,
                    boxes,
                    x,
                    y,
                    String(i + 1),
                    '#ffdf95',
                    0,
                    11
                );
        });
    }
    placeMiniLabel(ctx, size, boxes, northX, northY, 'N', '#f6ffff', 0, 10);
    drawMiniPlaces(ctx, size, boxes, world, project);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(142,202,230,.3)';
    ctx.beginPath();
    ctx.arc(center, center, radius + 0.5, 0, Math.PI * 2);
    ctx.stroke();
    drawMiniScale(ctx, size, range);
    ctx.restore();
}
