import { mapPlaces } from './mapPlaces.js';

const ink = '#0b202c';
/** @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} x @param {number} y @param {string} color */
function caption(ctx, text, x, y, color) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
}

/** All positions are CSS pixels on the heading-up dial.
 * @param {CanvasRenderingContext2D} ctx @param {number} size @param {number[][]} boxes
 * @param {number} x @param {number} y @param {string} text @param {string} color
 * @param {number} gap @param {number} fontSize */
export function placeMiniLabel(
    ctx,
    size,
    boxes,
    x,
    y,
    text,
    color,
    gap,
    fontSize
) {
    ctx.font = 'bold ' + fontSize + 'px system-ui';
    const w = ctx.measureText(text).width / 2 + 2,
        h = fontSize / 2 + 2,
        c = size / 2;
    const dx = w + gap,
        dy = h + gap;
    // North stays on its true bearing or yields to a higher-priority symbol.
    for (const [a, b] of gap === 0
        ? [[0, 0]]
        : [
              [dx, 0],
              [-dx, 0],
              [0, dy],
              [0, -dy],
              [dx, dy],
              [-dx, dy],
              [dx, -dy],
              [-dx, -dy]
          ]) {
        const u = Math.round(x + a),
            v = Math.round(y + b);
        if (Math.hypot(Math.abs(u - c) + w, Math.abs(v - c) + h) > c - 1)
            continue;
        if (
            boxes.some(
                ([l, t, r, d]) =>
                    u + w > l && u - w < r && v + h > t && v - h < d
            )
        )
            continue;
        boxes.push([u - w, v - h, u + w, v + h]);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        caption(ctx, text, u, v, color);
        return true;
    }
    return false;
}

/** @param {CanvasRenderingContext2D} ctx @param {number} size @param {number[][]} boxes
 * @param {import('../scenery/geography.js').Geography} world
 * @param {(p:number[])=>number[]} project */
export function drawMiniPlaces(ctx, size, boxes, world, project) {
    const compact = size < 130,
        c = size / 2;
    const used = new Set();
    let attempts = 0;
    for (const p of mapPlaces(world)) {
        const [x, y] = project(p.point);
        if (
            Math.abs(x - c) > c ||
            Math.abs(y - c) > c ||
            Math.hypot(x - c, y - c) > c - 5
        )
            continue;
        if (
            boxes.some(
                ([l, t, r, b]) =>
                    x + 3 > l && x - 3 < r && y + 3 > t && y - 3 < b
            )
        )
            continue;
        const name = p.name.split(' · ')[0];
        if (used.has(name)) continue;
        const color =
            p.kind === 'port'
                ? '#9cf4ff'
                : p.kind === 'landmark' || p.kind === 'airport'
                  ? '#ffd983'
                  : '#f0fcff';
        if (
            placeMiniLabel(
                ctx,
                size,
                boxes,
                x,
                y,
                name,
                color,
                3,
                compact ? 9 : 11
            )
        ) {
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fill();
            boxes.push([x - 4, y - 4, x + 4, y + 4]);
            used.add(name);
            if (used.size >= (compact ? 1 : 3)) break;
        }
        if (++attempts >= 16) break;
    }
}

/** @param {number} meters */
function distance(meters) {
    return meters < 1000
        ? Math.round(meters) + ' m'
        : Number((meters / 1000).toFixed(1)) + ' km';
}

/** The bar covers one quarter of the displayed diameter, including during zoom.
 * @param {CanvasRenderingContext2D} ctx @param {number} size @param {number} range */
export function drawMiniScale(ctx, size, range) {
    const compact = size < 130,
        x = 2,
        y = size - 2;
    const step = range < 4000 ? 1 : 100;
    const bar = Math.round(range / 4 / step) * step;
    const length = ((size - 2) * bar) / range;
    ctx.font =
        'bold ' + (compact ? 10 : 12) + 'px ui-monospace,Menlo,monospace';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    caption(ctx, distance(bar), x, y - 4, 'white');
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y);
    ctx.lineTo(x + length, y);
    ctx.lineTo(x + length, y - 4);
    ctx.stroke();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'right';
    caption(ctx, 'R ' + distance(range / 2), size - x, y, 'white');
}
