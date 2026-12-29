import { overviewNames, coastal } from '../map/gulfPlaces.js';
import { drawSensor, tint } from './airIcons.js';
/** @typedef {import('./types').Tactical} Tactical */
/** @typedef {import('./types').Report} Report */
/** @typedef {import('./types').Friendly} Friendly */
/** @typedef {CanvasRenderingContext2D} Context */
/** @typedef {{x:number,y:number,report:Report,ids:number[]}} Group */
/** @typedef {(point:number[])=>number[]} Project */
const own = '#ffda80',
    ink = '#09202a';
/** @param {number} id */
export const trackName = (id) => 'S' + String(id).padStart(2, '0');
/** Keep all IDs accessible when a tight formation occupies a single pixel.
 * Recompute groups from the projection so that zoom always separates tracks.
 * @param {Tactical} picture @param {Project} project */
export function groupReports(picture, project) {
    /** @type {Group[]} */
    const groups = [];
    for (const report of picture.tracks) {
        const [x, y] = project([report.x, report.z]);
        const group = groups.find((g) => Math.hypot(x - g.x, y - g.y) < 16);
        if (!group) groups.push({ x, y, report, ids: [report.id] });
        else {
            group.ids.push(report.id);
            if (
                report.id === picture.selected ||
                (group.report.id !== picture.selected &&
                    group.report.age > report.age)
            )
                Object.assign(group, { x, y, report });
        }
    }
    return groups;
}

/** @param {Group[]} groups @param {number} x @param {number} y
 * @param {number|null} selected @param {number} radius */
export function pickReport(groups, x, y, selected, radius) {
    let next = null;
    for (const g of groups) {
        const distance = Math.hypot(g.x - x, g.y - y);
        if (distance > radius) continue;
        radius = distance;
        next = g.ids[(g.ids.indexOf(selected ?? -1) + 1) % g.ids.length];
    }
    return next;
}

/** @param {Context} ctx @param {Tactical} picture @param {Project} project
 * @param {number} scale @param {boolean} coverage */
export function drawZones(ctx, picture, project, scale, coverage) {
    ctx.save();
    // Clip the illustrative footprints to the chart, including its margins.
    ctx.beginPath();
    for (const sector of picture.sectors) {
        sector.points.forEach((point, i) => {
            const [x, y] = project(point);
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
        });
        ctx.closePath();
    }
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = '#e7ffff68';
    ctx.stroke();
    ctx.setLineDash([]);
    if (picture.sectors.length) ctx.clip();
    const zone = picture.sectors.find((s) => s.pilot === 'P6');
    if (zone) {
        ctx.beginPath();
        zone.points.forEach((point, i) => {
            const [x, y] = project(point);
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = own + '23';
        ctx.fill();
        ctx.strokeStyle = own;
        ctx.lineWidth = 1.6;
        ctx.stroke();
    }
    if (coverage)
        for (const sensor of picture.sensors) {
            const [x, y] = project([sensor.x, sensor.z]),
                r = sensor.range * scale;
            const color = tint(sensor);
            ctx.beginPath();
            const jet = sensor.kind === 'fighter';
            if (jet) {
                const half = (70 * Math.PI) / 180;
                ctx.moveTo(x, y);
                ctx.arc(x, y, r, -sensor.yaw - half, -sensor.yaw + half);
                ctx.closePath();
            } else ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.setLineDash(jet ? [] : [6, 4]);
            ctx.strokeStyle = color + 'df';
            ctx.lineWidth = sensor.id === 'P6' ? 2 : 1;
            ctx.stroke();
            ctx.fillStyle = color + '15';
            ctx.fill();
        }
    ctx.restore();
}

const headingLength = 18,
    selectedLength = 26;

/** @param {Context} ctx @param {Group} group @param {Tactical} picture
 * @param {number} [heading] map heading in radians @param {number} [size] */
export function drawTrack(
    ctx,
    { report: t, x, y },
    picture,
    heading = 0,
    size = 1
) {
    const chosen = t.id === picture.selected;
    const colour = t.age ? '#bac5cd' : t.engaged ? '#ffdb6c' : '#ff8372';
    ctx.save();
    ctx.translate(x, y);
    if (size !== 1) ctx.scale(size, size);
    ctx.globalAlpha = t.age ? Math.max(0, 1 - t.age / 10) : 1;
    if (chosen) {
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = own;
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    // Keep the diamond upright and rotate just its arrow on heading-up maps.
    if (!t.age) {
        const tip = chosen ? selectedLength : headingLength;
        const wing = chosen ? 5 : 3;
        ctx.save();
        ctx.rotate((t.heading * Math.PI) / 180 - heading);
        ctx.beginPath();
        ctx.moveTo(0, chosen ? -12 : -6);
        ctx.lineTo(0, -tip);
        ctx.moveTo(-wing, -tip + wing + 1);
        ctx.lineTo(0, -tip);
        ctx.lineTo(wing, -tip + wing + 1);
        ctx.strokeStyle = ink;
        ctx.lineWidth = chosen ? 4.5 : 3.5;
        ctx.stroke();
        ctx.strokeStyle = colour;
        ctx.lineWidth = chosen ? 2.5 : 1.6;
        ctx.stroke();
        ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fillStyle =
        (t.local || t.visual) && !t.age && !t.engaged ? colour : ink;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
}

/** @param {Tactical} picture @param {()=>void} refresh */
export function createChart(picture, refresh) {
    /** @type {Group[]} */
    let groups = [];
    let coverage = false;
    const finger = matchMedia('(pointer:coarse)');
    /** @type {Map<string,number>} */
    let sides = new Map();
    return {
        /** @param {string} name @param {string} kind @param {number} zoom */
        showPlace(name, kind, zoom) {
            return (
                zoom >= 2 ||
                (zoom >= 1.5 && kind === 'city') ||
                kind === 'port' ||
                overviewNames.has(name) ||
                coastal.includes(name)
            );
        },
        /** @param {boolean} enabled */
        showCoverage(enabled) {
            coverage = enabled;
        },
        /** @param {number} x @param {number} y */
        pick(x, y) {
            const next = pickReport(
                groups,
                x,
                y,
                picture.selected,
                finger.matches ? 20 : 13
            );
            if (next === null) return false;
            picture.selected = next;
            return true;
        },
        /** @param {Context} ctx @param {Project} project @param {number} scale
         * @param {number} width @param {number} height @param {number[][]} boxes @param {number[]} [playerPoint] */
        layout(ctx, project, scale, width, height, boxes, playerPoint) {
            refresh();
            drawZones(ctx, picture, project, scale, coverage);
            const size = Math.min(1, Math.max(0.72, scale * 1100));
            const sensors = picture.sensors.map((sensor) => {
                const [x, y] =
                    sensor.id === 'P6' && playerPoint
                        ? playerPoint
                        : project([sensor.x, sensor.z]);
                const r = Math.ceil(
                    size *
                        (sensor.kind === 'ground'
                            ? 9
                            : sensor.id === 'P6'
                              ? 17
                              : 14)
                );
                boxes.push([x - r, y - r, x + r, y + r]);
                return { sensor, x, y };
            });
            groups = groupReports(picture, project);
            for (const { x, y, report } of groups) {
                boxes.push([x - 10, y - 10, x + 10, y + 10]);
                if (report.age) continue;
                const angle = (report.heading * Math.PI) / 180;
                const reach =
                    report.id === picture.selected
                        ? selectedLength
                        : headingLength;
                const dx = Math.sin(angle) * reach;
                const dy = -Math.cos(angle) * reach;
                boxes.push([
                    x + Math.min(0, dx) - 5,
                    y + Math.min(0, dy) - 5,
                    x + Math.max(0, dx) + 5,
                    y + Math.max(0, dy) + 5
                ]);
            }
            /** @type {Array<[number,number,string,string]>} */
            const labels = [];
            // Hold the side of each live symbol during a pinch, but never
            // fade or retain an old report once its sensor data changes.
            const previous = sides;
            sides = new Map();
            /** @param {number} x @param {number} y @param {string} text @param {string} color */
            function reserve(x, y, text, color, gap = 12, id = text) {
                if (x < 0 || x > width || y < 0 || y > height) return;
                const w = text.length * 7 + 6;
                const options = [
                    [x + gap, y],
                    [x - gap - w, y],
                    [x - w / 2, y - gap - 8],
                    [x - w / 2, y + gap + 8]
                ];
                const order = [0, 1, 2, 3];
                const first = previous.get(id);
                if (first) order.unshift(...order.splice(first, 1));
                for (const side of order) {
                    const [tx, ty] = options[side];
                    if (tx < 1 || tx + w >= width || ty < 9 || ty > height - 9)
                        continue;
                    if (
                        boxes.some(
                            ([l, t, r, b]) =>
                                tx < r && tx + w > l && ty + 8 > t && ty - 8 < b
                        )
                    )
                        continue;
                    boxes.push([tx, ty - 8, tx + w, ty + 8]);
                    labels.push([tx + 3, ty, text, color]);
                    if (finger.matches) sides.set(id, side);
                    return;
                }
                if (text === 'P6') {
                    const tx = x + gap + w < width ? x + gap : x - gap - w;
                    const ty = Math.max(9, Math.min(height - 9, y));
                    boxes.push([tx, ty - 8, tx + w, ty + 8]);
                    labels.push([tx + 3, ty, text, color]);
                }
            }
            const player = sensors.find((p) => p.sensor.id === 'P6');
            if (player) reserve(player.x, player.y, 'P6', own, 19);
            const chosen = groups.find((g) => g.report.id === picture.selected);
            if (chosen)
                reserve(chosen.x, chosen.y, trackName(chosen.report.id), own);
            for (const g of groups)
                if (g !== chosen && g.ids.length > 1)
                    reserve(
                        g.x,
                        g.y,
                        '×' + g.ids.length,
                        '#fff',
                        12,
                        'group-' + g.report.id
                    );
            for (const { sensor, x, y } of sensors)
                if (sensor.id !== 'P6')
                    reserve(
                        x,
                        y,
                        sensor.id,
                        tint(sensor),
                        sensor.kind === 'ground' ? 11 : 16
                    );
            return () => {
                ctx.save();
                ctx.lineJoin = 'round';
                for (const { sensor, x, y } of sensors)
                    if (sensor.id !== 'P6') drawSensor(ctx, sensor, x, y, size);
                if (player)
                    drawSensor(ctx, player.sensor, player.x, player.y, size);
                for (const g of groups)
                    if (g !== chosen) drawTrack(ctx, g, picture);
                if (chosen) drawTrack(ctx, chosen, picture);
                ctx.font = 'bold 11px monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.lineWidth = 3.5;
                ctx.strokeStyle = ink;
                for (const [x, y, text, color] of labels) {
                    ctx.strokeText(text, x, y);
                    ctx.fillStyle = color;
                    ctx.fillText(text, x, y);
                }
                ctx.restore();
            };
        }
    };
}
