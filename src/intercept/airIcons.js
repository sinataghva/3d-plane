/** @typedef {Pick<import('./types').Friendly,'id'|'kind'|'yaw'>} Icon */
/** @param {Pick<Icon,'id'|'kind'>} sensor */
export function tint(sensor) {
    if (sensor.id === 'P6') return '#ffda80';
    if (sensor.kind === 'fighter') return '#95dfff';
    return sensor.kind === 'ground' ? '#74ffcb' : '#d7bcff';
}

// Nose up. Keep the small foreplanes and the exhaust gap open at map scale.
const rafale = [
    [0, -14],
    [1.6, -9],
    [2, -7],
    [6, -4],
    [2.5, -4],
    [3, -2],
    [10, 6],
    [10, 8],
    [3.6, 7],
    [3, 12],
    [0.8, 12],
    [0, 9]
];
const awacs = [
    [0, -14],
    [1.8, -12],
    [2, -5],
    [6, -3],
    [6, -5],
    [8, -5],
    [8, -2],
    [14, 1],
    [14, 3],
    [2, 0],
    [1.5, 8],
    [6, 11],
    [6, 13],
    [0, 12]
];
/** @param {CanvasRenderingContext2D} c @param {Icon} sensor
 * @param {number} x @param {number} y @param {number} [scale] */
export function drawSensor(c, sensor, x, y, scale = 1) {
    const player = sensor.id === 'P6',
        size = scale * (player ? 1.17 : 1);
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    c.fillStyle = tint(sensor);
    c.strokeStyle = '#061824';
    c.lineJoin = 'round';
    c.lineWidth = player ? 3.5 : 2.5;
    c.beginPath();
    if (sensor.kind === 'ground') {
        c.moveTo(-6, 6);
        c.lineTo(0, -6);
        c.lineTo(6, 6);
        c.lineTo(0, 3);
        c.closePath();
        c.moveTo(3, -5);
        c.arc(0, -5, 3, 0, Math.PI * 2);
    } else {
        c.rotate(Math.PI / 2 - sensor.yaw);
        const side = sensor.kind === 'fighter' ? rafale : awacs;
        for (const [u, v] of side) c.lineTo(u, v);
        for (let i = side.length - 2; i > 0; i--)
            c.lineTo(-side[i][0], side[i][1]);
        c.closePath();
    }
    c.stroke();
    c.fill();
    if (sensor.kind === 'awacs') {
        c.beginPath();
        c.arc(0, 2, 5.2, 0, Math.PI * 2);
        c.lineWidth = 2;
        c.fill();
        c.stroke();
        c.fillStyle = '#061824';
        c.fillRect(-3, 1, 6, 2);
    }
    c.restore();
}

/** @param {HTMLElement} legend */
export function paintKey(legend) {
    const keys = legend.querySelectorAll('canvas[data-sensor]');
    for (const canvas of keys) {
        if (!(canvas instanceof HTMLCanvasElement)) continue;
        const id = canvas.dataset.sensor ?? 'P1';
        const kind = id === 'G1' ? 'ground' : id === 'A1' ? 'awacs' : 'fighter';
        const c = canvas.getContext('2d');
        if (!c) continue;
        canvas.width = canvas.height = 72;
        drawSensor(c, { id, kind, yaw: Math.PI / 2 }, 36, 36, 2);
        canvas.parentElement?.style.setProperty('color', tint({ id, kind }));
    }
}
