import { placeMiniLabel } from '../map/miniLabels.js';
import { drawSensor, tint } from './airIcons.js';
import { drawTrack, drawZones, pickReport, trackName } from './linkChart.js';
import { markers } from './markers.js';

/** @typedef {import('./types').Tactical} Tactical */
/** @typedef {import('./types').Report} Report */
/** @typedef {import('./linkChart.js').Group} Group */
/** @typedef {(point:number[])=>number[]} Project */
const player = /** @type {const} */ ({
    id: 'P6',
    kind: 'fighter',
    yaw: Math.PI / 2
});

/** @param {Report} t */
function status(t) {
    return t.age
        ? 'lost'
        : t.engaged
          ? 'engaged'
          : t.local || t.visual
            ? 'local'
            : 'shared';
}

/** @param {number} x @param {number} y @param {number} center */
function visible(x, y, center) {
    return (x - center) ** 2 + (y - center) ** 2 <= (center - 1) ** 2;
}

// Keep the four symbol types distinct. A selected member changes the heading
// arrow and label but never moves the group away from the pilot's finger.
/** @param {Group[]} groups @param {Tactical} picture @param {Project} project
 * @param {number} center @param {number} separation */
function collect(groups, picture, project, center, separation) {
    groups.length = 0;
    for (const report of picture.tracks) {
        const [x, y] = project([report.x, report.z]);
        if (!visible(x, y, center)) continue;
        const g = groups.find(
            (g) =>
                status(g.report) === status(report) &&
                (x - g.x) ** 2 + (y - g.y) ** 2 < separation ** 2
        );
        if (!g) {
            groups.push({ x, y, report, ids: [report.id] });
            continue;
        }
        g.ids.push(report.id);
        g.x += (x - g.x) / g.ids.length;
        g.y += (y - g.y) / g.ids.length;
        if (
            report.id === picture.selected ||
            (g.report.id !== picture.selected && report.age < g.report.age)
        )
            g.report = report;
    }
}

/** @param {Tactical} picture */
export function createMiniChart(picture) {
    /** @type {Group[]} */
    const groups = [];
    const impacts = markers(picture.state);
    let touchRadius = 0;
    return {
        reset() {
            groups.length = 0;
        },
        /** @param {number} x @param {number} y */
        pick(x, y) {
            const next = pickReport(
                groups,
                x,
                y,
                picture.selected,
                touchRadius
            );
            if (next === null || !picture.tracks.some((t) => t.id === next))
                return false;
            picture.selected = next;
            return true;
        },
        /** @param {CanvasRenderingContext2D} ctx @param {Project} project
         * @param {number} size @param {number} yaw @param {number[][]} boxes */
        draw(ctx, project, size, yaw, boxes) {
            const center = size / 2,
                factor = Math.max(0.7, Math.min(1.15, center / 86));
            const font = Math.max(9, Math.round(10.5 * factor));
            const heading = Math.PI / 2 - yaw;
            touchRadius = size < 150 ? 13 : 10;
            ctx.save();
            drawZones(ctx, picture, project, 0, false);
            impacts(ctx, project, size, boxes);
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            /** @param {number} x @param {number} y @param {number} r */
            function reserve(x, y, r) {
                boxes.push([x - r, y - r, x + r, y + r]);
            }
            /** @type {{x:number,y:number,id:string,color:string}[]} */
            const labels = [];
            for (const sensor of picture.sensors) {
                if (sensor.id === player.id) continue;
                const [x, y] = project([sensor.x, sensor.z]);
                if (!visible(x, y, center)) continue;
                const scale =
                    sensor.kind === 'fighter'
                        ? 0.5
                        : sensor.kind === 'ground'
                          ? 0.8
                          : 0.57;
                drawSensor(
                    ctx,
                    {
                        id: sensor.id,
                        kind: sensor.kind,
                        yaw: sensor.yaw + heading
                    },
                    x,
                    y,
                    scale * factor
                );
                reserve(x, y, 8 * factor);
                labels.push({ x, y, id: sensor.id, color: tint(sensor) });
            }
            collect(groups, picture, project, center, 13 * factor);
            const chosen = groups.find((g) => g.report.id === picture.selected);
            /** @param {Group} g */
            function drawGroup(g) {
                const { x, y, report } = g;
                const angle = (report.heading * Math.PI) / 180 - heading;
                const scale = factor * 0.62;
                reserve(x, y, (g === chosen ? 8 : 5) * factor);
                if (!report.age) {
                    const d = (g === chosen ? 26 : 18) * scale * 0.7;
                    reserve(
                        x + Math.sin(angle) * d,
                        y - Math.cos(angle) * d,
                        4.4 * factor
                    );
                }
                drawTrack(ctx, g, picture, heading, scale);
            }
            for (const g of groups) if (g !== chosen) drawGroup(g);
            drawSensor(ctx, player, center, center, 0.62 * factor);
            reserve(center, center, 10 * factor);
            if (chosen) drawGroup(chosen);

            /** @param {{x:number,y:number}} p @param {string} text @param {string} color @param {number} gap */
            function label(p, text, color, gap) {
                placeMiniLabel(
                    ctx,
                    size,
                    boxes,
                    p.x,
                    p.y,
                    text,
                    color,
                    gap * factor + 0.5,
                    font
                );
            }
            // Counts, then the selected ID, take priority over callsigns.
            for (const g of groups)
                if (g.ids.length > 1)
                    label(g, '×' + g.ids.length, '#fff', g === chosen ? 8 : 6);
            if (chosen)
                label(chosen, trackName(chosen.report.id), tint(player), 8);
            label({ x: center, y: center }, player.id, tint(player), 11);
            for (const l of labels) label(l, l.id, l.color, 8);
            ctx.restore();
        }
    };
}
