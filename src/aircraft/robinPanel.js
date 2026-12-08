import * as THREE from 'three';
import { getAltitude, INTERNAL_SPEED_TO_KMH } from '../flight/flightMetrics.js';

/** Local, redrawn only while the cockpit panel is in view.
 * @param {THREE.Group} cabin */
export function createRobinPanel(cabin) {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 352;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ctx = context;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.11, 0.38),
        new THREE.MeshBasicMaterial({ map })
    );
    panel.position.set(0.9, 0.91, 0);
    panel.rotation.y = -Math.PI / 2;
    cabin.add(panel);
    /** @param {number} x @param {number} y @param {number} r @param {string} color */
    function circle(x, y, r, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fill();
    }
    /** @param {string} str @param {number} x @param {number} y @param {number} size @param {string} [color] */
    function label(str, x, y, size, color = '#ecebdc') {
        ctx.fillStyle = color;
        ctx.font = '600 ' + size + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(str, x, y);
    }
    /** @param {number} x @param {number} y @param {string} name @param {string} unit
     * @param {number} value @param {number} max @param {number} step */
    function dial(x, y, name, unit, value, max, step) {
        ctx.save();
        ctx.translate(x, y);
        circle(0, 0, 68, '#232a2c');
        circle(0, 0, 62, '#89908a');
        circle(0, 0, 59, '#11191c');
        for (let i = 0; i <= 30; i++) {
            const angle = ((-225 + i * 9) * Math.PI) / 180;
            ctx.save();
            ctx.rotate(angle);
            ctx.fillStyle = '#efeada';
            ctx.fillRect(48, i % 5 ? -1 : -2, i % 5 ? 5 : 8, i % 5 ? 2 : 4);
            ctx.restore();
            if (i % 5 === 0)
                label(
                    String((i / 5) * step),
                    38 * Math.cos(angle),
                    38 * Math.sin(angle) + 4,
                    12
                );
        }
        label(name, 0, -13, 10);
        label(unit, 0, 24, 10, '#c7bfaa');
        ctx.rotate(
            ((-225 + 270 * THREE.MathUtils.clamp(value / max, 0, 1)) *
                Math.PI) /
                180
        );
        ctx.fillStyle = '#f8eed5';
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.lineTo(49, -1);
        ctx.lineTo(49, 1);
        ctx.lineTo(-9, 3);
        ctx.fill();
        circle(0, 0, 5, '#aaa28b');
        ctx.restore();
    }
    let previous = '';
    let lastPaint = -Infinity;
    /** @param {number} speed @param {number} altitude @param {number} bank @param {number} pitch */
    function paint(speed, altitude, bank, pitch) {
        ctx.fillStyle = '#424a4b';
        ctx.fillRect(0, 0, 1024, 352);
        ctx.fillStyle = '#2e3738';
        ctx.fillRect(0, 242, 1024, 110);
        dial(130, 123, 'AIRSPEED', 'km/h', speed, 300, 50);
        dial(444, 123, 'ALTITUDE', 'm × 100', altitude, 3000, 5);
        ctx.save();
        ctx.translate(288, 123);
        circle(0, 0, 68, '#252b2c');
        circle(0, 0, 61, '#878d86');
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 57, 0, 2 * Math.PI);
        ctx.clip();
        ctx.rotate(-bank);
        ctx.fillStyle = '#649aae';
        ctx.fillRect(-90, -100, 180, 200);
        ctx.fillStyle = '#92694c';
        const horizon = THREE.MathUtils.clamp(pitch * 96, -55, 55);
        ctx.fillRect(-100, horizon, 200, 140);
        ctx.fillStyle = '#f6ead8';
        ctx.fillRect(-90, horizon - 1, 180, 2);
        for (const offset of [-20, -10, 10, 20])
            ctx.fillRect(-10, horizon + offset, 20, 1.5);
        ctx.restore();
        ctx.fillStyle = '#e3af54';
        ctx.fillRect(-38, -2, 28, 4);
        ctx.fillRect(10, -2, 28, 4);
        circle(0, 0, 3, '#e3af54');
        ctx.restore();
        ctx.fillStyle = '#20292a';
        ctx.fillRect(572, 48, 407, 143);
        ctx.fillStyle = '#11191b';
        ctx.fillRect(603, 72, 232, 51);
        label('118.000', 716, 109, 33, '#f3bb72');
        label('COM   1', 713, 154, 16);
        circle(926, 104, 26, '#101819');
        circle(926, 104, 18, '#475457');
        label('ROBIN   DR400', 239, 310, 25);
        label('DAUPHIN  4', 766, 307, 18, '#d7cdb5');
        for (const x of [38, 985])
            for (const y of [26, 326]) {
                circle(x, y, 5, '#a2a59a');
                ctx.fillStyle = '#424748';
                ctx.fillRect(x - 3, y - 1, 6, 2);
            }
        map.needsUpdate = true;
    }
    paint(0, 0, 0, 0);
    return (/** @type {import('../flight/physics.js').PlaneState} */ s) => {
        const now = performance.now();
        if (now - lastPaint < 65) return;
        const speed = Math.round(s.speed * INTERNAL_SPEED_TO_KMH),
            alt = Math.round(getAltitude(s) / 2) * 2;
        const roll = Math.round(s.rollAngle * 80) / 80,
            pitch = Math.round(s.pitchAngle * 80) / 80;
        const key = [speed, alt, roll, pitch].join(',');
        if (key !== previous) {
            paint(speed, alt, roll, pitch);
            previous = key;
            lastPaint = now;
        }
    };
}
