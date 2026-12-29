/** @typedef {{name:string,point:number[],kind?:string,priority:number,icon?:string,color?:string}} ChartLabel */

// Limit geographic detail even when many short names would technically fit.
// At fit, compact screens carry 12 regional names or 18 on the wider Gulf chart.
/** @param {number} width @param {number} height @param {number} zoom @param {boolean} gulf */
export function labelBudget(width, height, zoom, gulf) {
    const compact = width < 560 || height <= 410;
    const base = gulf ? (compact ? 18 : 26) : compact ? 12 : 21;
    const area = Math.min(1, (width * height) / 150000);
    return Math.max(
        4,
        Math.floor(base * area * Math.min(1.7, Math.sqrt(zoom)))
    );
}

// Negative offsets end at the anchor, zero centres the caption.
const names = [
    [7, -8],
    [-7, -8],
    [7, 17],
    [-7, 17],
    [0, -14],
    [0, 24]
];
const callsigns = [
    [20, -17],
    [20, 26],
    [-20, -17],
    [-20, 26],
    [0, -30],
    [0, 40]
];
/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y */
function drawAnchor(ctx, x, y) {
    ctx.beginPath();
    ctx.arc(x, y - 3.7, 1.35, 0, Math.PI * 2);
    ctx.moveTo(x, y - 2.5);
    ctx.lineTo(x, y + 4);
    ctx.moveTo(x - 3, y - 1);
    ctx.lineTo(x + 3, y - 1);
    ctx.moveTo(x - 4, y);
    ctx.quadraticCurveTo(x, y + 8, x + 4, y);
    ctx.strokeStyle = '#07212e';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.strokeStyle = '#a2f4ff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
}

/** Place captions in priority order, leaving room around the markers and text.
 * @param {CanvasRenderingContext2D} ctx
 * @param {ChartLabel[]} labels
 * @param {number[][]} boxes
 * @param {(p:number[])=>number[]} project
 * @param {{width:number,height:number,zoom:number,gulf:boolean,rich:boolean}} options */
export function drawChartLabels(
    ctx,
    labels,
    boxes,
    project,
    { width, height, zoom, gulf, rich }
) {
    const compact = width < 560 || height <= 410;
    const limit = labelBudget(width, height, zoom, gulf);
    const streetLimit = Math.max(
        6,
        Math.min(
            rich ? 44 : 32,
            Math.floor((width * height) / (rich ? 16000 : 22000))
        )
    );
    let streetCount = 0,
        placeCount = 0;
    const used = new Set();
    /** @param {number[]} box @param {number} pad */
    const overlaps = (box, pad = 0) =>
        boxes.some(
            (b) =>
                box[0] < b[2] + pad &&
                box[2] > b[0] - pad &&
                box[1] < b[3] + pad &&
                box[3] > b[1] - pad
        );
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    labels.sort((a, b) => a.priority - b.priority);
    for (const label of labels) {
        const { name, kind, color, icon, priority } = label;
        const flight = priority < 0;
        const street = !kind && priority >= 6;
        if (!flight && (used.has(name) || placeCount >= limit)) continue;
        if (street && streetCount >= streetLimit) continue;
        const [x, y] = project(label.point);
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const port = kind === 'port';
        const gold = kind === 'airport' || kind === 'landmark' || flight;
        const r = port ? 5 : 3;
        const point = [x - r, y - r, x + r, y + r];
        if ((priority > 1 || port) && overlaps(point, 1)) continue;
        const size = color ? 11 : (compact ? 11 : 13) - (street ? 1 : 0);
        const boxHeight = size + 6;
        ctx.font = (street ? '' : '600 ') + size + 'px system-ui';
        ctx.direction = /[\u0600-\u06ff]/.test(name) ? 'rtl' : 'ltr';
        const length = Math.ceil(ctx.measureText(name).width) + (icon ? 16 : 0);
        if (length + 8 > width) continue;
        for (const [dx, dy] of color ? callsigns : names) {
            const left = x + dx - (dx < 0 ? length : dx === 0 ? length / 2 : 0);
            const tx = Math.round(
                Math.max(4, Math.min(width - length - 4, left))
            );
            const ty = Math.round(y + dy);
            const box = [tx - 4, ty + 5 - boxHeight, tx + length + 4, ty + 5];
            const gap = flight ? 0 : compact ? 3 : 6;
            if (box[1] < 1 || box[3] > height - 1 || overlaps(box, gap))
                continue;
            if (
                !color &&
                box[0] < x + r &&
                box[2] > x - r &&
                box[1] < y + r &&
                box[3] > y - r
            )
                continue;
            ctx.fillStyle = street
                ? '#eee8dbeb'
                : port
                  ? '#063447ed'
                  : '#10242deb';
            ctx.beginPath();
            ctx.roundRect(box[0], box[1], length + 8, boxHeight, 2);
            ctx.fill();
            ctx.fillStyle =
                color ??
                (street
                    ? '#24383d'
                    : gold
                      ? '#ffe3a0'
                      : port
                        ? '#a2f4ff'
                        : icon
                          ? '#bfe8ff'
                          : '#fff');
            ctx.fillText(name, tx + (icon ? 16 : 0), ty);
            if (icon) ctx.fillText(icon, tx, ty);
            if (port) drawAnchor(ctx, x, y);
            else if (!color && !overlaps(point)) {
                ctx.beginPath();
                ctx.arc(x, y, 2.4, 0, Math.PI * 2);
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = '#11283499';
                ctx.stroke();
            }
            if (!color) boxes.push(point);
            if (street) {
                const px = rich ? 20 : 30,
                    py = rich ? 10 : 14;
                boxes.push([
                    box[0] - px,
                    box[1] - py,
                    box[2] + px,
                    box[3] + py
                ]);
                streetCount++;
            } else boxes.push(box);
            if (!flight) {
                used.add(name);
                placeCount++;
            }
            break;
        }
    }
    ctx.restore();
}
