const PARIS_OVERVIEW_TOWNS = new Set([
    'Paris',
    'Saint-Denis',
    'Vincennes',
    'Versailles',
    'Créteil',
    'Nanterre',
    'Boulogne-Billancourt'
]);
/** @typedef {{position:{x:number,z:number},yawAngle:number,number:number,active?:boolean}} FormationContact */
/** @typedef {{position:{x:number,z:number},yawAngle:number,aircraft:'atlas',active?:boolean}} AtlasContact */
/** @typedef {FormationContact | AtlasContact} AirContact */
const ATLAS_COLOR = '#67efac';
// Negative x anchors the right edge. Zero centres the caption on its marker.
const PLACE_OFFSETS = [
    [7, -10],
    [7, 18],
    [7, 34]
];
const TOUCH_PLACE_OFFSETS = [
    [7, -10],
    [7, 18],
    [-7, -10],
    [-7, 18],
    [7, 34]
];
const CONTACT_OFFSETS = [
    [20, -17],
    [20, 26],
    [-20, -17],
    [-20, 26],
    [0, -30],
    [0, 40]
];
import { drawRange, reserveRangeLabels } from '../range/map.js';
import { isJet } from '../aircraft/capabilities.js';
import { regionalLandmarks } from '../scenery/regionalLandmarks.js';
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
/** @type {WeakMap<import('../scenery/geography.js').Geography, import('../scenery/geography.js').GeoFeature|undefined>} */
const palaces = new WeakMap();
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

/** @param {CanvasRenderingContext2D} ctx @param {number} width @param {number} height @param {import('../flight/physics.js').PlaneState} state @param {import('../scenery/geography.js').Geography} world @param {import('./mapViewport.js').MapView} [view] @param {ReturnType<typeof import('./detailMap.js').createDetailMap>} [detail] @param {AirContact[]} [contacts] @param {boolean} [touch] */
export function drawOverview(
    ctx,
    width,
    height,
    state,
    world,
    view,
    detail,
    contacts = [],
    touch = false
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
    /** @type {{name:string,point:number[],priority:number,icon?:string,color?:string}[]} */
    const labels = world.data.places
        .filter(
            (p) => !layer || layer.showPlace(p.name, p.kind, view?.zoom ?? 1)
        )
        .filter(
            (p) =>
                !world.data.airfield?.includes('LFPB') ||
                (view?.zoom ?? 1) > 1.5 ||
                PARIS_OVERVIEW_TOWNS.has(p.name)
        )
        .filter((p) =>
            [
                'city',
                'town',
                'village',
                ...((view?.zoom ?? 1) > 1.5 ? ['hamlet', 'suburb'] : [])
            ].includes(p.kind)
        )
        .map((p) => ({
            ...p,
            priority:
                parisOverview && p.name === 'Paris'
                    ? 0
                    : p.kind === 'city'
                      ? 2
                      : 3
        }));
    labels.unshift({
        name:
            world.data.airfieldLabel ||
            world.data.airfield ||
            'Saint-Cyr · LFPZ',
        point: [world.spawn.x, world.spawn.z],
        priority: 0
    });
    const landmarks = regionalLandmarks(world.data);
    for (const landmark of landmarks) {
        if (detail) {
            const [x, y] = project([landmark.x, landmark.z]);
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
        if (parisOverview && !['eiffel', 'sacre'].includes(landmark.id))
            continue;
        labels.push({
            name: landmark.name,
            point: [landmark.x, landmark.z],
            priority: 1
        });
    }
    if (world.data.airfield?.includes('LFPB')) {
        for (const [
            name,
            lat,
            lon
        ] of /** @type {[string,number,number][]} */ ([
            ['Charles de Gaulle · LFPG', 49.0097, 2.5479],
            ['Orly · LFPO', 48.7262, 2.3652]
        ]))
            labels.push({
                name,
                priority: 0,
                point: [
                    (lon - world.data.origin[1]) *
                        111320 *
                        Math.cos((world.data.origin[0] * Math.PI) / 180),
                    (world.data.origin[0] - lat) * 111320
                ]
            });
    }
    labels.push(...extraLabels);
    if (
        !detail &&
        world.data.airfield?.includes('OIII') &&
        !landmarks.some((l) => l.id === 'sarband')
    ) {
        const darband = world.data.places.find((p) => p.id === 5904296730);
        if (darband)
            labels.push({
                name: `Darband · ${darband.name}`,
                point: darband.point,
                priority: 2
            });
    }
    if (!palaces.has(world))
        palaces.set(
            world,
            world.data.features.find((f) => f.palace)
        );
    const palace = palaces.get(world);
    if (palace && !landmarks.some((l) => l.id === 'versailles'))
        labels.unshift({
            name: 'Château de Versailles',
            point: palace.points[0],
            priority: 1
        });
    if (
        isJet(state.aircraft) &&
        document.getElementById('guide-mode') instanceof HTMLSelectElement &&
        /** @type {HTMLSelectElement} */ (document.getElementById('guide-mode'))
            .value === 'circuit'
    ) {
        jetWaypoints(world).forEach((p, i) =>
            labels.push({
                name: `${i + 1} · ${p.name}`,
                point: [p.x, p.z],
                priority: 1
            })
        );
    }
    /** @type {number[][]} */ const boxes = detail
        ? [
              [0, height - 50, 260, height],
              [8, 4, 55, 36]
          ]
        : [];
    const placeFont = `${height < 400 ? 11 : 13}px system-ui`;
    ctx.font = placeFont;
    reserveRangeLabels(boxes, world, scale, project);
    const x = Math.max(world.minX, Math.min(world.maxX, state.position.x)),
        z = Math.max(world.minZ, Math.min(world.maxZ, state.position.z));
    const p = project([x, z]);
    // Keep the ruler clear of the departure and nearby contacts on short charts.
    const shortChart = layer && height < 400;
    const desired = (shortChart ? 44 : 100) / scale;
    const power = 10 ** Math.floor(Math.log10(desired));
    const meters =
        ([1, 2, 5, 10].find((n) => n * power >= desired) ?? 10) * power;
    const rulerWidth = meters * scale + 16;
    const rulerX = shortChart ? width - rulerWidth - 10 : 10;
    const rulerY = shortChart ? 6 : height - 44;
    const destination = getDestination();
    const formation = contacts.filter((c) => 'number' in c);
    /** @param {number[]} box */
    const overlaps = (box) =>
        boxes.some(
            (b) =>
                box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]
        );
    if (touch || layer) {
        // Keep the map furniture and aircraft clear before placing captions.
        boxes.push(
            [8, 4, 55, 36],
            [rulerX - 4, rulerY - 4, rulerX + rulerWidth + 4, rulerY + 44]
        );
        if (parisOverview) boxes.push([6, height - 93, 162, height - 44]);
        boxes.push([p[0] - 16, p[1] - 16, p[0] + 16, p[1] + 16]);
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
                    (paris ? 'Patrouille' : 'Golden Crown') +
                    ' · ' +
                    formation.length +
                    (formation.some((c) => c.active) ? ' · You lead' : ''),
                point: [groupX / formation.length, groupY / formation.length],
                priority: -1,
                color: '#69d2ff'
            });
    }
    const overlay = layer?.layout(ctx, project, scale, width, height, boxes, p);
    labels.sort((a, b) => a.priority - b.priority);
    const rich = detail?.metrics.style === 'rich';
    const styledLabels =
        Boolean(detail) || world.data.airfield?.includes('OIII');
    let streetCount = 0;
    const streetLimit = Math.max(
        6,
        Math.min(
            rich ? 44 : 32,
            Math.floor((width * height) / (rich ? 16000 : 22000))
        )
    );
    for (const label of labels) {
        const street = label.priority >= 6;
        if (street && streetCount >= streetLimit) continue;
        if (label.color) ctx.font = 'bold 11px system-ui';
        else if (styledLabels)
            ctx.font = `${label.priority < 2 ? '600 ' : ''}${height < 400 ? (street ? 10 : 12) : street ? 12 : 14}px system-ui`;
        else if (touch) ctx.font = placeFont;
        ctx.direction = /[\u0600-\u06ff]/.test(label.name) ? 'rtl' : 'ltr';
        const [x, y] = project(label.point),
            textWidth =
                ctx.measureText(label.name).width + (label.icon ? 16 : 0);
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const offsets = label.color
            ? CONTACT_OFFSETS
            : touch
              ? TOUCH_PLACE_OFFSETS
              : PLACE_OFFSETS;
        for (const [dx, dy] of offsets) {
            const leftEdge =
                x + dx - (dx < 0 ? textWidth : dx === 0 ? textWidth / 2 : 0);
            const tx = Math.max(4, Math.min(width - textWidth - 8, leftEdge));
            const ty = y + dy,
                box = [
                    tx - 4,
                    ty - (styledLabels && !street ? 15 : 13),
                    tx + textWidth + 4,
                    ty + 5
                ];
            if (
                ty < 15 ||
                ty > height - 10 ||
                (touch && box[2] > width) ||
                overlaps(box)
            )
                continue;
            ctx.fillStyle = styledLabels && street ? '#eee8dbeb' : '#10242de8';
            ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
            if (styledLabels) {
                ctx.strokeStyle = street ? '#817d7044' : '#dce8e544';
                ctx.lineWidth = 1;
                ctx.strokeRect(
                    box[0],
                    box[1],
                    box[2] - box[0],
                    box[3] - box[1]
                );
            }
            ctx.fillStyle =
                label.color ??
                (styledLabels && street
                    ? '#24383d'
                    : label.priority < 2
                      ? '#ffe3a0'
                      : label.icon
                        ? '#bfe8ff'
                        : '#fff');
            ctx.textAlign = 'left';
            ctx.direction = /[\u0600-\u06ff]/.test(label.name) ? 'rtl' : 'ltr';
            ctx.fillText(label.name, tx + (label.icon ? 16 : 0), ty);
            ctx.direction = 'ltr';
            if (label.icon) ctx.fillText(label.icon, tx, ty);
            if (
                !touch ||
                (!label.color && !overlaps([x - 3, y - 3, x + 3, y + 3]))
            ) {
                ctx.beginPath();
                ctx.arc(x, y, 2.5, 0, Math.PI * 2);
                ctx.fill();
            }
            boxes.push(
                street
                    ? [
                          box[0] - (rich ? 20 : 30),
                          box[1] - (rich ? 10 : 14),
                          box[2] + (rich ? 20 : 30),
                          box[3] + (rich ? 10 : 14)
                      ]
                    : box
            );
            if (street) streetCount++;
            break;
        }
    }
    ctx.direction = 'ltr';
    for (const contact of contacts) {
        const p = project([contact.position.x, contact.position.z]);
        if ('aircraft' in contact) {
            drawAtlasContact(ctx, p[0], p[1], contact.yawAngle, 0.62);
            if (touch) continue;
            ctx.textAlign = 'left';
            ctx.font = 'bold 11px system-ui';
            ctx.strokeStyle = '#10242d';
            ctx.lineWidth = 3;
            const label = contact.active ? 'A400M Atlas · You' : 'A400M Atlas';
            ctx.strokeText(label, p[0] + 13, p[1] + 14);
            ctx.fillStyle = ATLAS_COLOR;
            ctx.fillText(label, p[0] + 13, p[1] + 14);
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
        if (!touch && view && view.zoom >= 32) {
            ctx.fillStyle = '#fff';
            ctx.font = '11px system-ui';
            ctx.textAlign = 'left';
            ctx.fillText(
                (world.data.airfield?.includes('LFPB') ? 'Athos ' : 'F-5 ') +
                    contact.number,
                p[0] + 7,
                p[1] - 7
            );
        }
    }
    if (!layer)
        drawAircraft(ctx, p[0], p[1], state.yawAngle, height < 400 ? 0.75 : 1);
    if (!touch && formation.length && (!view || view.zoom < 32)) {
        const centre = formation.reduce(
            (sum, contact) => [
                sum[0] + contact.position.x,
                sum[1] + contact.position.z
            ],
            [0, 0]
        );
        const group = project([
            centre[0] / formation.length,
            centre[1] / formation.length
        ]);
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'left';
        const label = world.data.airfield?.includes('LFPB')
            ? 'Patrouille de France · ' +
              formation.length +
              ' Alpha Jets' +
              (formation.some((c) => c.active) ? ' · You lead' : '')
            : 'Golden Crown · ' + formation.length + ' F-5s';
        const tx = Math.max(
            8,
            Math.min(width - ctx.measureText(label).width - 8, group[0] + 18)
        );
        const ty = Math.max(18, Math.min(height - 50, group[1] - 20));
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#10242d';
        ctx.strokeText(label, tx, ty);
        ctx.fillStyle = '#69d2ff';
        ctx.fillText(label, tx, ty);
    }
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
/** @param {CanvasRenderingContext2D} ctx @param {number} size @param {import('../flight/physics.js').PlaneState} state @param {import('../scenery/geography.js').Geography} world @param {AirContact[]} [contacts] @param {import("../flight/physics.js").PlaneState} [primary] */
export function drawRadar(
    ctx,
    size,
    state,
    world,
    contacts = [],
    primary = state
) {
    const range = isJet(state.aircraft) ? 8000 : 1800;
    const scale = size / range;
    ctx.fillStyle = '#10242d';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(state.yawAngle - Math.PI / 2);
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
    const nearby = regionalLandmarks(world.data)
        .map((l) => ({
            ...l,
            distance: Math.hypot(l.x - state.position.x, l.z - state.position.z)
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2);
    for (const l of nearby) {
        const dx = (l.x - state.position.x) * scale,
            dz = (l.z - state.position.z) * scale,
            angle = state.yawAngle - Math.PI / 2;
        const x = size / 2 + dx * Math.cos(angle) - dz * Math.sin(angle),
            y = size / 2 + dx * Math.sin(angle) + dz * Math.cos(angle);
        if (
            Math.hypot(x - size / 2, y - size / 2) > size / 2 - 25 ||
            Math.hypot(x - size / 2, y - size / 2) < 22
        )
            continue;
        ctx.font = '10px system-ui';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#10242d';
        ctx.fillStyle = '#ffe3a0';
        const name = l.name.split(' · ')[0];
        ctx.strokeText(name, x, y - 6);
        ctx.fillText(name, x, y - 6);
    }
    const destination = getDestination();
    if (destination) {
        const dx = (destination.x - state.position.x) * scale,
            dz = (destination.z - state.position.z) * scale;
        const angle = state.yawAngle - Math.PI / 2;
        let x = dx * Math.cos(angle) - dz * Math.sin(angle),
            y = dx * Math.sin(angle) + dz * Math.cos(angle);
        const factor = Math.min(
            1,
            (size / 2 - 18) / Math.max(1, Math.hypot(x, y))
        );
        x *= factor;
        y *= factor;
        drawDestinationPin(ctx, size / 2 + x, size / 2 + y);
    }
    drawRange(
        ctx,
        world,
        scale,
        ([x, z]) => {
            const angle = state.yawAngle - Math.PI / 2,
                dx = (x - state.position.x) * scale,
                dz = (z - state.position.z) * scale;
            const f = Math.min(
                1,
                (size / 2 - 12) / Math.max(1, Math.hypot(dx, dz))
            );
            return [
                size / 2 + (dx * Math.cos(angle) - dz * Math.sin(angle)) * f,
                size / 2 + (dx * Math.sin(angle) + dz * Math.cos(angle)) * f
            ];
        },
        true
    );
    for (const contact of contacts) {
        const atlas = 'aircraft' in contact;
        const dx = (contact.position.x - state.position.x) * scale;
        const dz = (contact.position.z - state.position.z) * scale;
        const angle = state.yawAngle - Math.PI / 2;
        let x = dx * Math.cos(angle) - dz * Math.sin(angle);
        let y = dx * Math.sin(angle) + dz * Math.cos(angle);
        const factor = Math.min(
            1,
            (size / 2 - (atlas ? 13 : 9)) / Math.max(1, Math.hypot(x, y))
        );
        x *= factor;
        y *= factor;
        if (atlas) {
            drawAtlasContact(
                ctx,
                size / 2 + x,
                size / 2 + y,
                contact.yawAngle - angle,
                0.5
            );
            ctx.font = 'bold 10px system-ui';
            ctx.textAlign = 'left';
            const radius = size / 2 - 3;
            const labelY = Math.max(23, Math.min(size - 16, size / 2 + y + 10));
            // Keep the label away from the player marker and inside the circular bezel.
            const dy = Math.max(
                Math.abs(labelY - size / 2),
                Math.abs(labelY - 9 - size / 2)
            );
            const room = Math.sqrt(Math.max(0, radius * radius - dy * dy));
            const width = ctx.measureText('A400M').width;
            const offset = x < 0 ? x - 12 - width : x + 12;
            const labelX =
                size / 2 + Math.max(-room, Math.min(room - width, offset));
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#10242d';
            ctx.strokeText('A400M', labelX, labelY);
            ctx.fillStyle = ATLAS_COLOR;
            ctx.fillText('A400M', labelX, labelY);
        } else {
            drawAircraft(
                ctx,
                size / 2 + x,
                size / 2 + y,
                contact.yawAngle - angle,
                0.22,
                '#69d2ff'
            );
        }
    }
    const dx = (primary.position.x - state.position.x) * scale;
    const dz = (primary.position.z - state.position.z) * scale;
    const angle = state.yawAngle - Math.PI / 2;
    let x = dx * Math.cos(angle) - dz * Math.sin(angle);
    let y = dx * Math.sin(angle) + dz * Math.cos(angle);
    const factor = Math.min(1, (size / 2 - 12) / Math.max(1, Math.hypot(x, y)));
    x *= factor;
    y *= factor;
    flightMarkers.get(primary)?.(
        ctx,
        ([mx, mz]) => {
            const east = (mx - state.position.x) * scale,
                south = (mz - state.position.z) * scale;
            return [
                size / 2 + east * Math.cos(angle) - south * Math.sin(angle),
                size / 2 + east * Math.sin(angle) + south * Math.cos(angle)
            ];
        },
        size
    );
    drawAircraft(
        ctx,
        size / 2 + x,
        size / 2 + y,
        primary.yawAngle - angle,
        0.48
    );
}
