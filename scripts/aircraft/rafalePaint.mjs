// Offline only. Bake weathering into the four original colour sheets, preserving
// their UV layout, resolution, normal maps and independent fin artwork.
// node scripts/aircraft/rafalePaint.mjs <original.glb> <output-directory>
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { argv } from 'node:process';

function weather(canvas, panel, display) {
    const c = canvas.getContext('2d');
    const wing = panel === 'wing' || panel === 'belly';
    // Original UVs run nose-right. Lateral distance is measured in metres
    // on wings and around the wrapped body in radians from the spine.
    const { width, height } = canvas;
    c.setTransform(
        width / 16,
        0,
        0,
        -height / (wing ? 12 : Math.PI * 2),
        width / 2,
        height / 2
    );
    let state = 1227 + panel.charCodeAt(0);
    const rand = () =>
        (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    const dark = '#1d2831',
        light = '#fff5db';
    const wear = display ? 0.53 : 1;

    function line(x, y, u, v, w, color, alpha) {
        c.globalAlpha = alpha;
        c.strokeStyle = color;
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(u, v);
        c.stroke();
    }

    // Tapered, irregular dirt behind a handful of fasteners and hinges.
    function trail(x, y, length) {
        const slope = (rand() - 0.5) * 0.045;
        for (let i = 0; i < 10; i++) {
            const start = y + (rand() - 0.5) * 0.04;
            const size = length * (0.25 + 0.75 * rand());
            const wash = c.createLinearGradient(x, start, x - size, start);
            wash.addColorStop(0, '#30271f');
            wash.addColorStop(1, '#30271f00');
            line(
                x,
                start,
                x - size,
                start + slope * size,
                0.006 + rand() * 0.032,
                wash,
                wear * 0.048
            );
        }
    }

    function bolt(x, y, r = 0.01) {
        c.globalAlpha = display ? 0.48 : 0.62;
        for (const [dy, color] of [
            [-r * 0.6, light],
            [0, dark]
        ]) {
            c.beginPath();
            c.fillStyle = color;
            c.ellipse(x, y + dy, r, r * (wing ? 1 : 1.24), 0, 0, Math.PI * 2);
            c.fill();
        }
    }

    function joint(x, y, u, v, grime = true) {
        line(x, y, u, v, 0.045, dark, 0.12 * wear);
        line(x, y, u, v, 0.012, dark, 0.29);
        line(x + 0.012, y, u + 0.012, v, 0.007, light, 0.29);
        const length = Math.hypot(u - x, v - y);
        for (let t = 0.045; t < length - 0.025; t += 0.097) {
            const a = x + ((u - x) * t) / length;
            const b = y + ((v - y) * t) / length;
            bolt(a - 0.033, b);
            if (grime && rand() < 0.17) trail(a, b, 0.17 + rand() * 0.4);
            // Broken edge highlights on frequently opened panels.
            if (rand() < 0.28)
                line(
                    a,
                    b,
                    a - 0.006,
                    b + rand() * 0.043,
                    0.01,
                    light,
                    wear * 0.52
                );
        }
    }

    function cover(x, y, w, h) {
        c.globalAlpha = wear * (0.06 + rand() * 0.045);
        c.fillStyle = rand() < 0.33 ? light : dark;
        c.fillRect(x, y, w, h);
        // Gulf access covers have a chamfer and an existing lower left fastener.
        const margin = display ? 0.026 : 0.045;
        bolt(x + margin, y + h - margin);
        bolt(x + w - margin, y + h - margin);
        bolt(x + w - margin, y + margin + (display ? 0 : 0.025));
        if (display) bolt(x + margin, y + margin);
        line(x, y, x, y + h, 0.009, dark, 0.32);
        line(x + 0.01, y + h - 0.011, x + w, y + h - 0.011, 0.009, light, 0.33);
        trail(x, y + 0.035, 0.18 + rand() * 0.4);
    }

    // Small maintenance stripes and stencil blocks, without system fonts.
    function stencil(x, y) {
        line(x, y, x + 0.15, y, 0.03, '#ebb972', 0.9);
        for (let i = 1; i <= 3; i++)
            line(
                x,
                y + i * 0.022 + 0.012,
                x + 0.15 - i * 0.016,
                y + i * 0.022 + 0.012,
                0.011,
                dark,
                0.8
            );
    }

    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (wing) {
            if (display) {
                joint(-4.24, 1.35, -4.36, 5.19);
                joint(-3.9, 1.4, -4.02, 4.21);
                joint(-2.18, 1.42, -2.265, 3.5);
            } else {
                joint(-4.23, 1.21, -4.23, 5.48);
                joint(-3.6, 1.38, -3.6, 4.57);
                joint(-1.52, 1.38, -1.52, 2.74);
                for (const [x, y] of [
                    [-3.39, 3.24],
                    [-3.39, 2.55],
                    [-2.45, 1.57],
                    [-4.08, 4.13],
                    [-2.91, 2.6],
                    [1.3, 1.17]
                ])
                    cover(x, y, 0.29, 0.19);
                stencil(-3.4, 1.48);
            }
            // Scattered scuffs on the inboard walkway and flap hinges.
            for (const [x, y] of [
                [-4.25, 2.41],
                [-4.25, 3.78],
                [-2.51, 1.57],
                [-1.46, 1.51]
            ]) {
                const marks = 7 + rand() * 18;
                for (let i = 0; i < marks; i++) {
                    const u = x + rand() * 0.17 - 0.085;
                    const v = y + rand() * 0.15 - 0.075;
                    line(
                        u,
                        v,
                        u - rand() * 0.08,
                        v + rand() * 0.017,
                        0.008,
                        rand() > 0.5 ? light : dark,
                        rand() * 0.27 * wear
                    );
                }
            }
        } else {
            const duct = panel === 'duct';
            // Heat discolouration fades quickly forward from the engine bay.
            const heat = c.createLinearGradient(-6.34, 0, -4.45, 0);
            heat.addColorStop(0, '#332924ca');
            heat.addColorStop(0.44, '#4e3b2d53');
            heat.addColorStop(1, '#59473600');
            c.globalAlpha = 0.63 * wear;
            c.fillStyle = heat;
            c.fillRect(-8, 0, 3.55, Math.PI);
            if (display) {
                for (const x of [-5.74, -5.1, -3.7, -1.83, 1.1, 4.85])
                    joint(x, 0.02, x, 3.11, x < 1);
                for (let i = 0; i < 8; i++)
                    cover(-5.522 + 0.85 * i, 0.35, 0.42, 0.19);
            } else {
                const stations = duct
                    ? [-5.8, -5.45, -3.3, -1.6, 0.22]
                    : [-5.8, -5.3, -3.6, -1.8, 1.2, 4.73, 5.81];
                for (const x of stations) {
                    joint(x, 0, x - 0.04, 0.53);
                    joint(x - 0.04, 0.53, x - 0.13, 1.04);
                    joint(x - 0.13, 1.04, x - 0.09, 2.08, x < 1);
                    joint(x - 0.09, 2.08, x, 3.14, x < 1);
                }
                for (const x of [-4.25, -3.14, -1.48, 0.23])
                    cover(x, 1.22, 0.48, 0.42);
                for (let i = 0; i < 5; i++)
                    trail(-0.9, 0.67 + i * 0.047, 0.42 + rand() * 0.39);
                stencil(-3.04, 1.76);
                if (duct) {
                    cover(-3.59, 1.86, 0.31, 0.57);
                    cover(-1.26, 1.92, 0.55, 0.42);
                } else {
                    cover(4.79, 1.81, 0.24, 0.26);
                    stencil(4.96, 1.22);
                }
            }
        }
        c.restore();
    }
}

const [source, out] = argv.slice(2);
const bytes = readFileSync(source);
const end = 20 + bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, end));
const bin = bytes.subarray(end + 8);
const display = json.images.some((image) => image.name === 'body');
mkdirSync(out, { recursive: true });
for (const [id, image] of json.images.entries()) {
    const panel = image.name.replace(/^[ab]-/, '');
    if (!['body', 'duct', 'wing', 'belly'].includes(panel)) continue;
    const view = json.bufferViews[image.bufferView];
    const start = view.byteOffset ?? 0;
    const original = await loadImage(
        bin.subarray(start, start + view.byteLength)
    );
    const canvas = createCanvas(original.width, original.height);
    canvas.getContext('2d').drawImage(original, 0, 0);
    weather(canvas, panel, display);
    const file =
        basename(source, '.glb') +
        '-' +
        id +
        '.' +
        image.mimeType.split('/')[1];
    const output = canvas.toBuffer(image.mimeType, 94);
    writeFileSync(join(out, file), output);
}
