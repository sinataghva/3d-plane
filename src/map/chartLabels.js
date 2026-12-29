/** @typedef {{name:string,point:number[],kind?:string,priority:number,icon?:string,color?:string}} ChartLabel */
/** @typedef {{label:ChartLabel,anchor:number[],alpha:number}} Placement */

// Each touch chart owns just the captions still being painted. Keep the
// anchor relative to the place so it follows the map throughout a pinch.
export function createLabelMotion() {
    return {
        visible: /** @type {Map<string, Placement>} */ (new Map()),
        width: 0,
        height: 0,
        time: 0,
        animating: false
    };
}
/** @typedef {ReturnType<typeof createLabelMotion>} LabelMotion */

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
 * @param {{width:number,height:number,zoom:number,gulf:boolean,rich:boolean,motion?:LabelMotion,now?:number}} options */
export function drawChartLabels(
    ctx,
    labels,
    boxes,
    project,
    { width, height, zoom, gulf, rich, motion, now = performance.now() }
) {
    const previous =
        motion?.width === width && motion.height === height
            ? motion.visible
            : undefined;
    const step =
        motion && previous ? Math.min(1, (now - motion.time) / 160) : 1;
    if (motion) {
        motion.width = width;
        motion.height = height;
        motion.time = now;
        motion.visible = new Map();
        motion.animating = false;
    }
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
    labels.sort((a, b) => {
        const rank = a.priority - b.priority;
        if (rank || !previous) return rank;
        return Number(previous.has(b.name)) - Number(previous.has(a.name));
    });
    for (const label of labels) place(label);
    // Let outgoing captions fade only in free space. Live contacts and
    // newly occupied space always take precedence.
    if (motion && previous) {
        for (const old of previous.values()) {
            if (
                old.label.priority >= 0 &&
                !used.has(old.label.name) &&
                old.alpha > step
            )
                place(old.label, true);
        }
    }
    ctx.restore();

    /** @param {ChartLabel} label @param {boolean} [leaving] */
    function place(label, leaving = false) {
        const { name, kind, color, icon, priority } = label;
        const flight = priority < 0;
        const street = !kind && priority >= 6;
        if (!leaving && !flight && (used.has(name) || placeCount >= limit))
            return;
        if (!leaving && street && streetCount >= streetLimit) return;
        const [x, y] = project(label.point);
        if (x < 0 || x > width || y < 0 || y > height) return;
        const port = kind === 'port';
        const gold = kind === 'airport' || kind === 'landmark' || flight;
        const r = port ? 5 : 3;
        const point = [x - r, y - r, x + r, y + r];
        const prior = previous?.get(name);
        const old =
            prior &&
            (flight ||
                (prior.label.point[0] === label.point[0] &&
                    prior.label.point[1] === label.point[1]))
                ? prior
                : undefined;
        if ((priority > 1 || port) && overlaps(point, old ? 0 : 1)) return;
        const size = color ? 11 : (compact ? 11 : 13) - (street ? 1 : 0);
        const boxHeight = size + 6;
        ctx.font = (street ? '' : '600 ') + size + 'px system-ui';
        ctx.direction = /[\u0600-\u06ff]/.test(name) ? 'rtl' : 'ltr';
        const length = Math.ceil(ctx.measureText(name).width) + (icon ? 16 : 0);
        if (length + 8 > width) return;
        const offsets = color ? callsigns : names;
        const choices =
            old && old.anchor !== offsets[0]
                ? [old.anchor, ...offsets.filter((a) => a !== old.anchor)]
                : offsets;
        for (const anchor of choices) {
            const retained = old?.anchor === anchor;
            if (leaving && !retained) return;
            const [side, dy] = anchor;
            const dx = motion && !color ? Math.sign(side) * (r + 5) : side;
            const left = x + dx - (dx < 0 ? length : dx === 0 ? length / 2 : 0);
            // Rounding just the caption makes its edge alternate between
            // touching and covering its own fractional anchor each pixel.
            const clamped = Math.max(4, Math.min(width - length - 4, left));
            const tx = motion ? clamped : Math.round(clamped);
            const ty = motion
                ? Math.max(boxHeight - 4, Math.min(height - 6, y + dy))
                : Math.round(y + dy);
            const box = [tx - 4, ty + 5 - boxHeight, tx + length + 4, ty + 5];
            // Require more clearance to enter than to stay. A tiny reversal
            // of a pinch should not swap two competing names back and forth.
            const gap =
                (flight ? 0 : compact ? 3 : 6) - (retained && !flight ? 2 : 0);
            if (box[1] < 1 || box[3] > height - 1 || overlaps(box, gap))
                continue;
            if (
                !color &&
                box[0] < point[2] &&
                box[2] > point[0] &&
                box[1] < point[3] &&
                box[3] > point[1]
            )
                continue;
            if (motion) {
                let alpha = 1;
                if (!flight && previous) {
                    alpha = retained
                        ? Math.min(1, old.alpha + (leaving ? -step : step))
                        : 0;
                }
                motion.visible.set(name, { label, anchor, alpha });
                if (alpha < 1) motion.animating = true;
                ctx.globalAlpha = alpha * alpha * (3 - 2 * alpha);
            }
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
}
