import * as THREE from 'three';

const sand = '#c4a077';
const earth = '#795c45';
const olive = '#46543f';
const gray = '#c1c1b6';

// Aircraft-local metres: the two plan views share their origin, and the fin
// uses its own elevation so the rudder and flash follow the actual skin.
export const paintCharts = {
    body: [-10, -7, 20, 15],
    wing: [-10, -6, 14, 12],
    belly: [-10, -6, 20, 12],
    fin: [-8, 0.9, 4.8, 4]
};

/** @param {CanvasRenderingContext2D} c @param {number[][]} points */
function seam(c, points) {
    c.beginPath();
    for (const [i, [x, y]] of points.entries()) {
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
    }
    c.stroke();
}

/** Original soft boundaries in aircraft metres. The Shiraz photograph guides
 * the fuselage bands. Their continuation over the wings is an interpretation.
 * @param {CanvasRenderingContext2D} c @param {number[]} chart @param {boolean} wing */
function camouflage(c, chart, wing) {
    const [left, bottom, width, height] = chart;
    const rows = 1024;
    for (let i = 0; i < rows; i++) {
        const y = bottom + (height * i) / rows;
        const t = wing
            ? y + 0.72 * (0.65 + Math.max(0, Math.abs(y) - 4.1) * 0.31)
            : y;
        const gradient = c.createLinearGradient(left, 0, left + width, 0);
        /** @type {[number, string, string][]} */
        const bands = [
            [-6.65 + 0.7 * Math.cos(t * 1.24), olive, sand],
            [-3.6 + 1.2 * Math.sin(t * 0.92 + 0.5), sand, olive],
            [-2.32 + 1.08 * Math.sin(t * 0.85 + 0.4), olive, sand],
            [2.4 + 0.8 * Math.cos(t * 1.48), sand, earth],
            [4.1 + 0.32 * Math.sin(t), earth, olive]
        ];
        gradient.addColorStop(0, olive);
        for (const [x, before, after] of bands) {
            const u = (x - left) / width;
            const feather = 0.045 / width;
            if (u - feather > 0 && u - feather < 1)
                gradient.addColorStop(u - feather, before);
            if (u + feather > 0 && u + feather < 1)
                gradient.addColorStop(u + feather, after);
        }
        gradient.addColorStop(1, wing ? earth : olive);
        c.fillStyle = gradient;
        c.fillRect(left, y, width, (height / rows) * 1.1);
    }
}

// A brown saddle along the spine above the aft fuselage band.
function bodyPanels(/** @type {CanvasRenderingContext2D} */ c) {
    c.fillStyle = earth;
    c.beginPath();
    c.moveTo(-6.43, 1.32);
    c.bezierCurveTo(-5.4, 0.82, -4.76, 1.23, -3.49, 0.84);
    c.bezierCurveTo(-2.7, 0.58, -2.14, 0.73, -1.89, 1.01);
    c.bezierCurveTo(-2.42, 1.22, -2.98, 1.89, -4.04, 1.75);
    c.bezierCurveTo(-5.02, 1.61, -6.02, 1.96, -6.43, 1.32);
    c.fill();
    c.lineWidth = 0.016;
    c.strokeStyle = 'rgba(63,51,36,.40)';
    // On the straight intake walls the projected height is y * 0.72.
    for (const side of [-1, 1]) {
        const wall = side * 1.45;
        c.strokeRect(-0.15, wall + 0.46, 0.54, 0.1);
        c.strokeRect(1.0, wall + 0.65, 0.74, 0.26);
        seam(c, [
            [2.08, wall + 0.46],
            [2.08, wall + 0.94],
            [1.99, wall + 1.05]
        ]);
    }
}

/** @param {CanvasRenderingContext2D} c @param {boolean} upper */
function wingPanels(c, upper) {
    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (upper) {
            // Different swept brown patches on the two outer planes.
            const shift = side === 1 ? 0.45 : -0.75;
            c.fillStyle = earth;
            c.beginPath();
            c.moveTo(-8, 3.7);
            c.bezierCurveTo(-5.4, 4.6, -4.7 + shift, 2.8, -3.1 + shift, 3.4);
            c.bezierCurveTo(
                -2.2 + shift,
                3.9,
                -4.7 + shift,
                5,
                -2.35 + shift,
                6
            );
            c.lineTo(-8, 6);
            c.fill();
        }
        c.strokeStyle = upper ? 'rgba(40,38,30,.33)' : 'rgba(76,75,65,.4)';
        c.lineWidth = 0.019;
        seam(c, [
            [-4.95, 4.1],
            [-1.88, 4.1]
        ]);
        seam(c, [
            [-4.73, 2.7],
            [-2.2, 2.7],
            [-1.6, 2.28]
        ]);
        seam(c, [
            [-4.24, 5.72],
            [-4.03, 4.22],
            [-3.72, 3.8]
        ]);
        seam(c, [
            [-7.9, 2.6],
            [-7.16, 2.6],
            [-6.57, 1.66]
        ]);
        c.strokeRect(-2.05, 1.72, 0.82, 0.37);
        c.beginPath();
        c.ellipse(-1.07, 2.16, 0.14, 0.09, 0, 0, 2 * Math.PI);
        c.stroke();
        c.restore();
    }
}

/** @param {CanvasRenderingContext2D} c */
function finPaint(c) {
    c.fillStyle = sand;
    c.fillRect(-8, 0.9, 4.8, 4);
    c.fillStyle = earth;
    c.beginPath();
    c.moveTo(-8, 2.55);
    c.bezierCurveTo(-7.3, 2.98, -6.8, 4.42, -5.95, 3.98);
    c.lineTo(-4.4, 4.8);
    c.lineTo(-8, 5);
    c.fill();
    c.fillStyle = olive;
    c.beginPath();
    c.moveTo(-5.88, 0.9);
    c.bezierCurveTo(-5.35, 1.72, -5.45, 2.91, -4.55, 3.2);
    c.lineTo(-3.2, 1.0);
    c.fill();
    c.lineWidth = 0.02;
    c.strokeStyle = 'rgba(45,40,30,.55)';
    seam(c, [
        [-7.62, 1.76],
        [-7.07, 1.76],
        [-6.65, 4.35],
        [-7.6, 4.35]
    ]);
    seam(c, [
        [-6.96, 2.46],
        [-7.6, 2.46]
    ]);
    for (const [i, color] of ['#ad4637', '#e7e2cb', '#326947'].entries()) {
        c.fillStyle = color;
        c.fillRect(-7.42, 3.04 + i * 0.15, 0.76, 0.151);
    }
}

/** @param {keyof typeof paintCharts} surface */
export function createPhantomPaint(surface = 'body') {
    // The model also runs in headless physics tests without a raster canvas.
    const canvas =
        typeof document === 'undefined'
            ? null
            : document.createElement('canvas');
    const size = surface === 'fin' ? 512 : 1024;
    if (canvas) canvas.width = canvas.height = size;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) {
        const color = new THREE.Color(
            surface === 'belly' ? gray : sand
        ).convertLinearToSRGB();
        const rgba = Uint8Array.from([
            color.r * 255,
            color.g * 255,
            color.b * 255,
            255
        ]);
        const flat = new THREE.DataTexture(rgba, 1, 1);
        flat.colorSpace = THREE.SRGBColorSpace;
        flat.needsUpdate = true;
        return flat;
    }
    const chart = paintCharts[surface];
    const [x, y, w, h] = chart;
    c.setTransform(
        canvas.width / w,
        0,
        0,
        canvas.height / h,
        (-x * canvas.width) / w,
        (-y * canvas.height) / h
    );
    if (surface === 'fin') finPaint(c);
    else if (surface === 'belly') {
        c.fillStyle = gray;
        c.fillRect(x, y, w, h);
        wingPanels(c, false);
    } else {
        camouflage(c, chart, surface === 'wing');
        if (surface === 'wing') wingPanels(c, true);
        else bodyPanels(c);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.name = 'F-4E ' + surface;
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}
