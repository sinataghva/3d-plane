/** @typedef {import('./types').Aim} Aim */
/** @typedef {import('./types').Game} Game */
const radians = Math.PI / 180;
const sensorRange = 160000;
const scales = [sensorRange, 80000, 20000];
/** @param {number} metres */
export function nextRange(metres) {
    return scales[(scales.indexOf(metres) + 1) % scales.length];
}
const edge = 70;

/** Plan-position display, heading up. Use slant range as the radial coordinate.
 * The elevation gate is independent of the bearing and the view camera.
 * @param {Aim} a */
export function inScope(a) {
    return (
        a.radar &&
        Math.abs(a.azimuth) <= edge &&
        Math.abs(a.elevation) <= edge &&
        a.distance >= 0 &&
        a.distance <= sensorRange
    );
}

/** Changing range crops the picture only. Never move a distant return
 * to the rim or include a target outside the nose-relative sensor gates.
 * @param {Aim[]} aims @param {number} range @param {Game['shots']} [shots] */
export function scopeReturns(aims, range, shots = []) {
    const visible = [];
    let offScale = 0,
        nearest;
    for (const aim of aims) {
        if (!inScope(aim)) continue;
        if (aim.distance > range) {
            offScale++;
            continue;
        }
        visible.push(aim);
        if (
            (!nearest || aim.distance < nearest.distance) &&
            !shots.some((s) => s.targetId === aim.id)
        )
            nearest = aim;
    }
    return { visible, offScale, nearest };
}

/** @param {number} angle @param {number} distance @param {number} range */
export function projectScope(angle, distance, range = sensorRange) {
    return [
        (Math.sin(angle * radians) * distance) / range,
        (-Math.cos(angle * radians) * distance) / range
    ];
}

/** @param {number} metres */
export function distanceLabel(metres) {
    return metres < 1000
        ? Math.round(metres) + ' m'
        : (metres / 1000).toFixed(metres < 20000 ? 1 : 0) + ' km';
}

/** Common cockpit and HUD painter. Work in the caller's local transform.
 * @param {CanvasRenderingContext2D} g @param {number} width @param {number} height
 * @param {Aim[]} aims @param {Game} game @param {number} range */
export function drawScope(
    g,
    width,
    height,
    aims,
    game,
    range,
    animate = true,
    rangeLabel = true
) {
    g.save();
    const small = width < 190 || height < 128;
    const bottom = small ? 17 : 24;
    const radius = Math.min(
        (width - 18) / 2,
        height - bottom - (small ? 22 : 29)
    );
    const origin = height - bottom;
    const mint = '#80ffdc',
        amber = '#ffd373',
        red = '#ff6252',
        yellow = '#ffef4e';

    g.save();
    g.translate(width / 2, origin);
    g.lineWidth = 1;
    const start = (-90 - edge) * radians,
        end = (-90 + edge) * radians;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, radius, start, end);
    g.closePath();
    g.fillStyle = 'rgba(33,162,143,.16)';
    g.fill();
    g.strokeStyle = 'rgba(102,229,199,.76)';
    g.stroke();
    for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.arc(0, 0, (radius * i) / 4, start, end);
        g.strokeStyle = 'rgba(117,237,211,.34)';
        g.stroke();
    }
    for (let i = -60; i <= 60; i += 10) {
        const x = Math.sin(i * radians),
            y = -Math.cos(i * radians);
        const len = i % 30 === 0 ? radius : 4;
        g.beginPath();
        g.moveTo(x * (radius - len), y * (radius - len));
        g.lineTo(x * radius, y * radius);
        g.strokeStyle = 'rgba(147,252,224,.42)';
        g.stroke();
    }
    if (animate) {
        const t = game.time % 4;
        const angle = (edge * (1 - Math.abs(t - 2)) - 90) * radians;
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, radius, Math.max(start, angle - 0.2), angle);
        g.fillStyle = 'rgba(71,255,190,.13)';
        g.fill();
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        g.strokeStyle = 'rgba(122,250,203,.74)';
        g.stroke();
    }
    g.beginPath();
    g.moveTo(0, -4);
    g.lineTo(-4, 3);
    g.lineTo(0, 1.5);
    g.lineTo(4, 3);
    g.closePath();
    g.fillStyle = mint;
    g.fill();

    const { visible, offScale, nearest } = scopeReturns(
        aims,
        range,
        game.shots
    );
    const count = visible.length;
    const locked =
        game.lock === 'locked'
            ? visible.find((a) => a.id === game.targetId)
            : undefined;
    const focus = locked ?? nearest;
    for (const aim of visible) {
        const [x, y] = projectScope(aim.azimuth, aim.distance, range);
        const pending = game.shots.some((s) => s.targetId === aim.id);
        const size = (small ? 3 : 4) + (pending ? 1 : 0);
        g.beginPath();
        g.moveTo(x * radius, y * radius - size);
        g.lineTo(x * radius + size, y * radius);
        g.lineTo(x * radius, y * radius + size);
        g.lineTo(x * radius - size, y * radius);
        g.closePath();
        g.strokeStyle = '#041516';
        g.lineWidth = pending ? 3 : 2;
        g.stroke();
        if (pending) {
            g.strokeStyle = yellow;
            g.lineWidth = 1.5;
            g.stroke();
        } else {
            g.fillStyle = aim === locked ? red : amber;
            g.fill();
        }
    }
    if (focus) {
        const [x, y] = projectScope(focus.azimuth, focus.distance, range);
        g.beginPath();
        g.arc(x * radius, y * radius, small ? 5.5 : 7, 0, 2 * Math.PI);
        g.strokeStyle = locked ? red : amber;
        g.lineWidth = locked ? 2 : 1;
        g.stroke();
    }
    g.restore();
    g.font = 'bold ' + (small ? 10 : 12) + 'px ui-monospace, monospace';
    g.textBaseline = 'middle';
    g.fillStyle = mint;
    g.textAlign = 'left';
    g.fillText('AESA', 7, small ? 10 : 14);
    g.fillStyle = '#99e7d4';
    if (width >= (rangeLabel ? 170 : 149))
        g.fillText('140°×140°', small ? 36 : 43, small ? 10 : 14);
    if (rangeLabel) {
        g.textAlign = 'right';
        g.fillStyle = mint;
        g.fillText(distanceLabel(range), width - 7, small ? 10 : 14);
    }
    g.textAlign = 'center';
    if (!small) {
        g.fillText('−70°', 23, origin - 9);
        g.fillText('+70°', width - 23, origin - 9);
    }

    g.fillStyle = locked
        ? red
        : nearest
          ? amber
          : count
            ? yellow
            : offScale
              ? amber
              : '#a0c9c6';
    const elevation = focus ? Math.round(focus.elevation) : 0;
    const extra = offScale ? ' · ' + offScale + ' OUT' : '';
    const info = focus
        ? (locked ? 'LOCK' : count) +
          ' · ' +
          distanceLabel(focus.distance) +
          ' ' +
          (elevation > 0 ? '+' : '') +
          elevation +
          '°' +
          extra
        : count
          ? count + ' ENGAGED' + extra
          : offScale
            ? offScale + ' OFF SCALE'
            : 'NO CONTACT';
    g.fillText(info, width / 2, height - (small ? 7 : 10), width - 10);
    g.restore();
    if (rangeLabel) return info;
    // The cockpit only needs pixels. Supply a spoken description on the HUD canvas.
    const unavailable = visible.filter((a) =>
        game.shots.some((s) => s.targetId === a.id)
    ).length;
    return (
        (count ? count + ' contacts. ' : 'No contacts in view. ') +
        (focus
            ? (locked ? 'Locked ' : 'Closest available ') +
              distanceLabel(focus.distance) +
              ', elevation ' +
              elevation +
              ' degrees. '
            : '') +
        (unavailable ? unavailable + ' engaged. ' : '') +
        (offScale ? offScale + ' outside the display range.' : '')
    );
}

/** @param {HTMLCanvasElement} canvas */
export function createScope(canvas) {
    const g = canvas.getContext('2d');
    if (!g) throw Error('Missing scope context');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0,
        height = 0,
        scale = 1,
        tracks = 0,
        shots = 0,
        lockedId = /** @type {number|null} */ (null),
        last = -Infinity;
    const observer = new ResizeObserver(([entry]) => {
        width = entry.contentRect.width;
        height = entry.contentRect.height;
        scale = Math.min(devicePixelRatio, 2);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        last = -Infinity;
    });
    observer.observe(canvas);
    let summary = '',
        range = sensorRange;
    return {
        get range() {
            return range;
        },
        reset() {
            range = sensorRange;
            last = -Infinity;
            summary = '';
        },
        cycle() {
            range = nextRange(range);
            last = -Infinity;
            summary = '';
        },
        /** @param {Aim[]} aims @param {Game} game */
        draw(aims, game) {
            const lock = game.lock === 'locked' ? game.targetId : null;
            const time = game.time;
            // Lock, release and removal edges get an immediate refresh even when the clock freezes.
            if (
                !width ||
                !height ||
                (aims.length === tracks &&
                    game.shots.length === shots &&
                    lockedId === lock &&
                    time >= last &&
                    time - last < 1 / 15)
            )
                return;
            tracks = aims.length;
            shots = game.shots.length;
            lockedId = lock;
            last = time;
            g.setTransform(scale, 0, 0, scale, 0, 0);
            g.clearRect(0, 0, width, height);
            const info = drawScope(
                g,
                width,
                height,
                aims,
                game,
                range,
                !motion.matches,
                false
            );
            if (summary !== info) {
                summary = info;
                canvas.setAttribute(
                    'aria-label',
                    'AESA, 160 km detection, 140° horizontal and vertical. Display ' +
                        distanceLabel(range) +
                        '. ' +
                        info
                );
            }
        },
        dispose() {
            observer.disconnect();
        }
    };
}
