import {
    getAltitude,
    getVerticalSpeed,
    INTERNAL_SPEED_TO_KMH,
    INTERNAL_VERTICAL_SPEED_TO_MS
} from '../flight/flightMetrics.js';
import { MACH_REFERENCE_SPEED } from '../flight/jetAerodynamics.js';
import { formatHeading } from '../ui/hud.js';

/** @typedef {import('../flight/physics.js').PlaneState} Flight */
/** @typedef {CanvasRenderingContext2D} Context */
const ivory = '#e2e4d7',
    dark = '#090e0f',
    amber = '#eda84c';
const rad = Math.PI / 180;

// Pilot-eye projection, in a 900-unit high field with the origin at screen
// centre. The canopy and engraved faces only need painting on a resize.
/** @param {Context} c */
function tools(c) {
    /** @param {number} x @param {number} y @param {number} w @param {number} h @param {string|CanvasGradient} color */
    function box(x, y, w, h, color, r = 0) {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(x, y, w, h, r);
        c.fill();
    }
    /** @param {number} x @param {number} y @param {number} r @param {string|CanvasGradient} color */
    function disk(x, y, r, color) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
    }
    /** @param {string} d @param {string|CanvasGradient} color */
    function path(d, color, width = 0) {
        const p = new Path2D(d);
        if (width) {
            c.strokeStyle = color;
            c.lineWidth = width;
            c.stroke(p);
        } else {
            c.fillStyle = color;
            c.fill(p);
        }
    }
    /** @param {number} x @param {number} y @param {number} dx @param {number} dy @param {string[]} stops */
    function shade(x, y, dx, dy, ...stops) {
        const g = c.createLinearGradient(x, y, x + dx, y + dy);
        stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
        return g;
    }
    /** @param {string} text @param {number} x @param {number} y @param {number} size */
    function label(text, x, y, size, color = ivory) {
        c.font = 'bold ' + size + 'px "Arial Narrow", Arial, sans-serif';
        c.fillStyle = color;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, x, y);
    }
    /** @param {number} x @param {number} y */
    function screw(x, y, r = 3.5) {
        disk(x, y + 0.9, r + 1.1, '#06090a');
        disk(
            x,
            y,
            r,
            shade(
                x - r,
                y - r,
                r * 1.6,
                r * 1.6,
                '#adada0',
                '#596063',
                '#1b2020'
            )
        );
        c.save();
        c.translate(x, y);
        c.rotate(Math.sin(x + y) * 2);
        box(-r * 0.76, -0.65, r * 1.52, 1.3, '#101719');
        c.restore();
    }
    /** @param {number} x @param {number} y @param {number} r */
    function knob(x, y, r, angle = 0) {
        disk(x + 2, y + 5, r + 2, '#0009');
        disk(
            x,
            y,
            r + 1,
            shade(x - r, y - r, r, r * 2, '#9b9f96', '#363c3d', dark)
        );
        c.save();
        c.translate(x, y);
        for (let i = 0; i < 24; i++) {
            c.rotate(Math.PI / 12);
            box(-0.85, -r, 1.7, 5, dark);
        }
        disk(0, 0, r * 0.78, '#22282a');
        c.rotate(angle);
        box(-1.6, -r, 3.2, r * 0.76, ivory);
        c.restore();
    }
    return { box, disk, path, shade, label, screw, knob };
}

/** @param {Context} c @param {number} halfWidth */
function windscreen(c, halfWidth) {
    const { path, shade, screw, box, disk } = tools(c);
    // Laminated centre pane, wide side lights, nested gasket and canopy rails.
    path(
        'M-213 -460 H213 L282 170 H-282 Z',
        shade(0, -450, 0, 610, '#12505e40', '#278c8b13', '#47baa01c')
    );
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        const bow = 'M193 -475 Q207 -372 227 -234 L272 133 Q275 160 343 192';
        const sill =
            'M376 -500 C535 -344 579 -110 636 154 Q655 242 734 322 L' +
            (halfWidth + 20) +
            ' 382';
        for (const { d, w } of [
            { d: bow, w: 30 },
            { d: sill, w: 48 }
        ]) {
            path(d, '#00081070', w + 10);
            path(d, '#101518', w + 5);
            path(
                d,
                shade(
                    0,
                    -440,
                    0,
                    720,
                    '#343c40',
                    '#545b5b',
                    '#252f32',
                    '#161b1f'
                ),
                w
            );
            c.save();
            c.translate(-w * 0.36, 0);
            path(d, '#9da4a080', 2.2);
            c.translate(w * 0.57, 0);
            path(d, '#080d10', w * 0.23);
            c.restore();
        }
        for (let i = 0; i < 8; i++) {
            const t = i / 8;
            screw(197 + 70 * t, -421 + 591 * t, 3);
        }
        path(
            'M270 114 L376 156 Q496 223 636 177 L684 257 770 334 1500 390 V600 H215 Z',
            shade(0, 120, 0, 300, '#43494b', '#191d1f', '#080c0e')
        );
        path('M351 183 L629 203 698 293 514 265 Z', '#080e10');
        path('M350 176 L625 197 689 284', '#68716e', 4);
        path('M430 201 L604 216 652 274 499 252 Z', '#2e3537');
        for (let i = 0; i < 9; i++)
            box(479 + i * 14, 218 + i * 1.2, 8, 21, '#101619', 3);
        path(
            'M524 264 L635 233 695 305 1050 405 1050 550 458 550 Z',
            '#101619'
        );
        path('M560 272 L634 249 685 318 981 410', '#606865', 5);
        for (let i = 0; i < 5; i++) {
            const x = 570 + i * 23,
                y = 309 + i * 15;
            disk(x, y, 10, '#52595b');
            disk(x, y, 8, dark);
            box(
                x - 3,
                y - 17,
                6,
                19,
                shade(x - 3, y, 6, 0, '#41494b', '#c3c6b7', '#5c6366'),
                2
            );
            disk(x, y - 17, 4, '#adb1ac');
        }
        c.restore();
    }
    // The small indexer and placard are attached to opposite windshield posts.
    c.save();
    c.translate(-230, 32);
    c.rotate(0.11);
    box(-23, -58, 43, 117, dark, 8);
    box(
        -20,
        -55,
        37,
        110,
        shade(-22, 0, 45, 0, '#1b2122', '#434a47', '#131719'),
        6
    );
    for (const y of [-32, 0, 32]) disk(-2, y, 14, '#080c0f');
    path('M-10 -37 L-2 -28 6 -37', '#79392a', 3);
    disk(-2, 0, 8, '#305345');
    disk(-2, 0, 5, dark);
    path('M-10 37 L-2 28 6 37', '#827345', 3);
    c.restore();
    c.save();
    c.translate(247, 10);
    c.rotate(-0.11);
    box(-25, -26, 51, 108, dark, 6);
    box(-21, -22, 43, 98, '#292f30', 4);
    for (let i = 0; i < 4; i++) {
        box(-16, -17 + 21 * i, 33, 18, '#111414', 2);
        tools(c).label(
            ['READY', 'STBY', 'DISCO', 'TEST'][i],
            0,
            -7 + i * 21,
            8,
            '#ac9c7d'
        );
    }
    c.restore();
    // Combiner glass and its cast brackets. The ring marks the aircraft axis.
    const glass =
        'M-119 93 L-103 -151 Q-102 -172 -80 -172 H80 Q102 -172 103 -151 L119 93 Z';
    path(
        glass,
        shade(
            -98,
            -172,
            200,
            215,
            '#d7fcec39',
            '#71bfb91f',
            '#276d6910',
            '#bcfff62a'
        )
    );
    path(glass, '#254340ae', 5);
    path(glass, '#c6f7e6ac', 2);
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        path(
            'M98 98 L104 -65 115 -62 132 41 156 89 153 126 Z',
            shade(98, 0, 53, 0, '#070d0e', '#596364', '#141c1e', '#071011')
        );
        path('M107 -54 L115 33 130 72', '#0a1012', 5);
        screw(110, -41);
        screw(122, 46, 5);
        c.restore();
    }
    c.save();
    c.translate(0, -89);
    c.strokeStyle = '#ffae40';
    c.shadowColor = '#d45700';
    c.shadowBlur = 3;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0, 27, 0, 2 * Math.PI);
    c.stroke();
    for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        box(-1, -33, 2, i % 3 ? 5 : 12, '#ffc460');
    }
    disk(0, 0, 2.1, '#ffd184');
    c.restore();
}

/** @param {Context} c @param {number} x @param {number} y @param {number} r */
function bezel(c, x, y, r) {
    const { box, disk, shade, screw } = tools(c);
    box(x - r - 3, y - r - 2, r * 2 + 6, r * 2 + 8, '#080c0c', 9);
    box(
        x - r - 2,
        y - r - 2,
        2 * r + 4,
        2 * r + 4,
        shade(x, y - r, 0, r * 2, '#495053', '#212727', '#171c1d'),
        8
    );
    for (const i of [-1, 1])
        for (const j of [-1, 1])
            screw(x + i * r * 0.84, y + j * r * 0.84, r * 0.056);
    disk(
        x,
        y,
        r,
        shade(
            x - r,
            y - r,
            r * 1.4,
            r * 2,
            '#939792',
            '#444949',
            '#070b0d',
            '#656968'
        )
    );
    disk(x, y, r - 2, '#070c0f');
    disk(
        x,
        y,
        r - 6,
        shade(x, y - r, 0, 2 * r, '#060b0e', '#1c2528', '#0c1012')
    );
}

/** @param {Context} c @param {number} x @param {number} y @param {number} r @param {string} title @param {number} divisions @param {number} step */
function dial(c, x, y, r, title, divisions, step, zero = 0) {
    bezel(c, x, y, r);
    const { box, label } = tools(c);
    for (let i = 0; i <= divisions * 5; i++) {
        const a = (-144 + (288 * i) / (divisions * 5)) * rad;
        c.save();
        c.translate(x, y);
        c.rotate(a);
        box(-0.8, 7 - r, i % 5 ? 1.2 : 2.2, r * (i % 5 ? 0.075 : 0.15), ivory);
        if (i % 5 === 0) {
            c.translate(0, -r * 0.625);
            c.rotate(-a);
            label(String((i / 5) * step + zero), 0, 0, r * 0.17);
        }
        c.restore();
    }
    label(title, x, y + r * 0.37, r * 0.16);
    c.save();
    c.translate(x, y);
    c.scale(r / 60, r / 60);
    tools(c).path(
        'M-50 13 Q-60 -42 -10 -51 Q10 -56 32 -40 Q-22 -39 -50 13',
        '#b4daf316'
    );
    c.restore();
}

/** @param {Context} c */
function fascia(c) {
    const { box, disk, path, label, shade, screw, knob } = tools(c);
    const hood =
        'M-584 490 L-565 322 Q-552 280 -502 237 L-351 120 Q-328 102 -281 102 L-141 102 -107 71 Q-98 63 -76 63 H76 Q98 63 107 71 L141 102 H281 Q328 102 351 120 L502 237 Q552 280 565 322 L584 490 Z';
    path(hood, '#090d0e', 32);
    path(
        hood,
        shade(0, 47, 0, 290, '#747d7a', '#222d30', '#656965', '#20272b'),
        26
    );
    path(hood, '#1c2325', 21);
    path(
        hood,
        shade(0, 72, 0, 355, '#444a4a', '#161c1d', '#080c0d', '#282d30')
    );
    path(
        'M-565 457 L-503 272 -335 134 H335 L503 272 565 457 Z',
        shade(
            -480,
            155,
            933,
            310,
            '#394143',
            '#606969',
            '#343d40',
            '#68716f',
            '#303639'
        )
    );
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        path('M156 105 H289 Q323 105 352 131 L523 265', '#0b1114', 13);
        path('M157 101 H289 Q323 101 352 127 L523 261', '#808887', 1.8);
        path('M339 148 L353 453 M156 148 V453', '#1a2123', 3);
        for (let i = 0; i < 4; i++) screw(344, 179 + i * 83);
        c.restore();
    }
    // Left annunciators and the small green auxiliary scope on the right.
    box(-342, 116, 166, 81, dark, 7);
    box(-340, 118, 162, 75, '#2b3234', 5);
    [
        'WHEELS',
        'BRAKE',
        'STORES',
        'FLAPS',
        'AUX AIR',
        'ANTI SKID',
        'L FIRE',
        'CAUTION',
        'R FIRE'
    ].forEach((name, i) => {
        const x = -259 + ((i % 3) - 1) * 52,
            y = 132 + Math.floor(i / 3) * 23;
        box(x - 25, y - 11, 50, 22, '#0c1012', 3);
        box(
            x - 23,
            y - 9,
            46,
            18,
            i === 6 || i === 8 ? '#522422' : '#433627',
            2
        );
        label(name, x, y, 8, '#ada28a');
    });
    box(172, 88, 128, 130, dark, 6);
    box(
        176,
        91,
        120,
        119,
        shade(176, 91, 125, 133, '#6b7475', '#202628', '#43494b'),
        5
    );
    bezel(c, 236, 150, 55);
    disk(
        236,
        150,
        48,
        shade(203, 112, 54, 93, '#27502f', '#143d1b', '#081b0f')
    );
    for (const radius of [10, 30, 45]) {
        c.beginPath();
        c.arc(236, 150, radius, 0, Math.PI * 2);
        c.strokeStyle = '#9ac89d8a';
        c.lineWidth = 1;
        c.stroke();
    }
    path('M236 103 V197 M189 150 H283', '#abdfaa92', 1);
    for (let i = 0; i < 5; i++) {
        box(310, 133 + 19 * i, 24, 17, dark, 2);
        box(313, 135 + 19 * i, 18, 12, '#454e4a', 2);
    }
    box(-96, 65, 192, 37, '#080b0c', 10);
    box(
        -91,
        68,
        182,
        26,
        shade(0, 68, 0, 28, '#5d6665', '#282f31', '#111617'),
        7
    );
    for (let i = -9; i <= 9; i++) box(i * 8 - 2, 73, 4, 14, '#111719', 2);
    for (const i of [-1, 1]) screw(i * 83, 80, 4);
    // The pilot's attitude and heading instruments share a vertical axis.
    box(
        -62,
        230,
        124,
        224,
        shade(-62, 240, 128, 196, '#777e7a', '#111617', '#484f50'),
        5
    );
    bezel(c, 0, 291, 51);
    bezel(c, 0, 398, 49);
    dial(c, -121, 294, 53, 'KTS ×100', 8, 1);
    dial(c, -121, 400, 44, 'G', 6, 2);
    dial(c, -238, 290, 52, 'MACH', 5, 0.5);
    dial(c, 121, 294, 53, 'ALT  FT', 10, 1);
    dial(c, 121, 401, 45, 'VSI ×1000', 8, 2, -8);
    box(-338, 351, 165, 102, '#1c2021', 5);
    for (let i = 0; i < 5; i++) {
        box(-330 + i * 31, 360, 27, 19, '#090d0d', 2);
        box(-328 + i * 31, 362, 23, 15, '#605743', 2);
        label(['L', 'LI', 'CTR', 'RI', 'R'][i], -316 + i * 31, 370, 9);
    }
    for (let i = 0; i < 3; i++) {
        const x = -306 + i * 50;
        knob(x, 415, 17, 1.3 - i);
        label(['MODE', 'VOL', 'CHAN'][i], x, 390, 8);
    }
    for (const x of [214, 297]) {
        dial(c, x, 260, 36, 'RPM %', 5, 20);
        dial(c, x, 338, 36, 'EGT ×100', 5, 2);
        label(x === 214 ? 'L ENG' : 'R ENG', x, 387, 11);
        box(x - 35, 398, 70, 26, dark, 3);
        knob(x, 447, 14, 0.5);
    }
    // Sloped auxiliary panels with individual guarded switches and rheostats.
    for (const side of [-1, 1]) {
        const x = side * 412;
        box(x - 54, 258, 108, 211, '#11191b', 8);
        box(
            x - 51,
            260,
            102,
            196,
            shade(x - 50, 260, 105, 155, '#444c4b', '#252d2f', '#14191b'),
            6
        );
        for (const dx of [-44, 44]) screw(x + dx, 269);
        label(side < 0 ? 'LANDING GEAR' : 'LIGHTS', x, 279, 10);
        if (side > 0) knob(x, 315, 22, 0.55);
        else {
            for (const [dx, dy] of [
                [0, 301],
                [-21, 324],
                [21, 324]
            ])
                disk(x + dx, dy, 13, dark);
        }
        for (const i of [-1, 1]) {
            knob(x + i * 24, 369, 16, i * 0.7);
            knob(x + i * 24, 425, 15, i * 1.9);
            label(i < 0 ? 'DIM' : 'BRT', x + i * 24, 398, 8);
        }
        const hx = side * 501;
        box(hx - 24, 311, 48, 157, dark, 8);
        box(hx - 17, 322, 34, 142, '#c68b31', 6);
        c.save();
        c.beginPath();
        c.roundRect(hx - 17, 322, 34, 142, 6);
        c.clip();
        for (let y = 312; y < 485; y += 28)
            path('M' + (hx - 22) + ' ' + y + 'l44 24', dark, 14);
        c.restore();
        screw(hx, 334, 5);
    }
    // Wide cast face, a recessed CRT and the light-coloured selector knobs.
    box(-174, 95, 348, 142, '#06090a', 13);
    box(
        -169,
        98,
        338,
        130,
        shade(-141, 90, 189, 177, '#34393b', '#65696a', '#454a4b', '#25282a'),
        9
    );
    for (const side of [-1, 1]) {
        for (const y of [106, 218]) screw(side * 160, y, 3);
        for (const y of [134, 193]) {
            const x = side * 132;
            knob(x, y, 17, 0);
            disk(
                x,
                y,
                13,
                shade(x - 12, y - 11, 20, 28, '#ddddd2', '#96958b', '#54574f')
            );
            box(x - 2, y - 14, 4, 14, '#323b39');
        }
        knob(side * 92, 193, 10, 0.5 * side);
        label(side < 0 ? 'SCALE' : 'RETICLE', side * 132, 111, 8);
        label(side < 0 ? 'BRT' : 'MODE', side * 132, 169, 8);
    }
    box(-103, 110, 21, 59, dark, 3);
    for (let i = 0; i < 5; i++) box(-100, 114 + i * 11, 15, 7, '#6c7776', 1);
    box(82, 110, 22, 59, '#111819', 4);
    label('TV', 93, 122, 9);
    label('RDR', 93, 158, 8);
    disk(93, 139, 7, '#98988a');
    screw(93, 139);
    disk(0, 164, 76, '#0a0e10');
    disk(
        0,
        164,
        73,
        shade(-56, 102, 112, 140, '#8e9491', '#474f50', '#11171a', '#747b79')
    );
    disk(0, 164, 67, '#05090a');
    for (const side of [-1, 1]) screw(side * 49, 215, 3);
    // Stencilled data plate, fasteners and harnesses in the two side bays.
    for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        for (let i = 0; i < 4; i++) {
            const cable =
                'M410 222 Q' +
                (471 + i * 6) +
                ' 246 ' +
                (496 + i * 6) +
                ' 290 T' +
                (547 + i * 6) +
                ' 438';
            path(cable, '#080d0e', 7);
            path(cable, '#4e5452', 1);
        }
        for (const [x, y] of [
            [389, 184],
            [424, 210],
            [469, 245],
            [540, 322],
            [553, 388]
        ])
            screw(x, y, 4.5);
        c.restore();
    }
    box(-443, 216, 81, 35, dark, 3);
    label('F–4E', -403, 228, 13);
    label('PHANTOM II', -403, 242, 8, '#c7cabb');
    for (const x of [-437, -368]) screw(x, 224, 2);
    box(360, 211, 74, 40, dark, 4);
    box(365, 216, 64, 30, '#562721', 3);
    label('MASTER', 397, 225, 9, '#d7a891');
    label('CAUTION', 397, 238, 9, '#d7a891');
    // A repeatable enamel grain breaks up large painted surfaces. Composite
    // inside the existing silhouette to keep the outside view clear.
    const texture = document.createElement('canvas');
    texture.width = texture.height = 128;
    const t = texture.getContext('2d');
    if (t) {
        const pixels = t.createImageData(128, 128);
        let seed = 341;
        for (let i = 0; i < pixels.data.length; i += 4) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            pixels.data.fill(seed >>> 24, i, i + 3);
            pixels.data[i + 3] = 15;
        }
        t.putImageData(pixels, 0, 0);
        c.save();
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = c.createPattern(texture, 'repeat') || 'transparent';
        c.fillRect(-1200, -450, 2400, 900);
        c.restore();
    }
}

/** @param {Context} c @param {number} x @param {number} y @param {number} r @param {number} value */
function needle(c, x, y, r, value) {
    const { path, disk } = tools(c);
    c.save();
    c.translate(x, y);
    c.rotate((Math.min(1, Math.max(0, value)) * 288 - 144) * rad);
    c.scale(r / 60, r / 60);
    path('M-3 14 L-2 -41 0 -52 2 -41 3 14 Z', ivory);
    disk(0, 0, 7, '#050708');
    disk(0, 0, 4.6, '#69716e');
    disk(0, 0, 2, dark);
    c.restore();
}

/** @param {Context} c @param {Flight} s */
function flightInstruments(c, s) {
    const { box, path, label, disk, shade } = tools(c);
    const alt = getAltitude(s) / 0.3048;
    needle(
        c,
        -121,
        294,
        53,
        (s.speed * INTERNAL_SPEED_TO_KMH * 2.4) / 1.852 / 800
    );
    needle(c, -238, 290, 52, (s.speed * 60) / MACH_REFERENCE_SPEED / 2.5);
    needle(c, 121, 294, 53, (alt % 1000) / 1000);
    box(99, 271, 44, 14, dark, 2);
    label(String(Math.round(alt)).padStart(5, '0'), 121, 278, 12);
    needle(
        c,
        121,
        401,
        45,
        0.5 +
            (getVerticalSpeed(s) * INTERNAL_VERTICAL_SPEED_TO_MS * 60) /
                0.3048 /
                16000
    );
    needle(c, -121, 400, 44, (s.gForce ?? 1) / 12);
    // Arcade physics exposes one power setting. Both sets of engine
    // indications are illustrative, with the same spool and boost response.
    const power = s.enginePower ?? s.thrust;
    for (const x of [214, 297]) {
        needle(c, x, 260, 36, 0.36 + 0.64 * power);
        needle(c, x, 338, 36, 0.29 + 0.47 * power + (s.afterburner ? 0.14 : 0));
        label('A/B', x, 412, 11, s.afterburner ? amber : '#706b54');
    }
    const gear = s.gearExtension ?? Number(s.gearDown);
    for (const [x, y] of [
        [-412, 301],
        [-433, 324],
        [-391, 324]
    ]) {
        disk(
            x,
            y,
            9,
            gear > 0.99 ? '#78d39a' : gear > 0.01 ? amber : '#20302a'
        );
        disk(x - 2, y - 3, 3, '#ffffff27');
    }
    if (s.airbrake) {
        box(-282, 123, 46, 18, amber, 2);
        label('BRAKE', -259, 132, 8, dark);
    }
    if (s.isStalling) {
        box(-282, 169, 46, 18, amber, 2);
        label('CAUTION', -259, 178, 8, dark);
    }
    c.save();
    c.translate(0, 291);
    c.scale(0.79, 0.79);
    disk(0, 0, 56, dark);
    c.clip();
    c.save();
    c.rotate(-s.rollAngle);
    c.translate(0, Math.max(-85, Math.min(85, s.pitchAngle * 98)));
    box(-90, -160, 180, 160, shade(0, -75, 0, 80, '#8c9592', '#e4e6d9'));
    box(-90, 0, 180, 160, shade(0, 0, 0, 78, '#242b30', '#070b0d'));
    box(-60, -1, 120, 2, ivory);
    for (let i = -5; i <= 5; i++)
        if (i) {
            const w = i % 2 ? 10 : 21;
            box(-w, i * 17, w * 2, 1.5, i < 0 ? dark : ivory);
            if (!(i % 2))
                label(
                    String(Math.abs(i * 10)),
                    27,
                    i * 17,
                    8,
                    i < 0 ? dark : ivory
                );
        }
    c.restore();
    path('M-54 0 H-14 L-6 7 H6 L14 0 H54', dark, 6);
    path('M-54 0 H-14 L-6 7 H6 L14 0 H54', '#f8be50', 3);
    disk(0, 0, 2.5, amber);
    c.restore();
    c.save();
    c.translate(0, 398);
    c.scale(0.76, 0.76);
    c.save();
    c.rotate(s.yawAngle - Math.PI / 2);
    for (let i = 0; i < 72; i++) {
        if (i % 6 === 0)
            label(
                [
                    'N',
                    '3',
                    '6',
                    'E',
                    '12',
                    '15',
                    'S',
                    '21',
                    '24',
                    'W',
                    '30',
                    '33'
                ][i / 6],
                0,
                -39,
                12
            );
        box(-0.8, -57, 1.6, i % 2 ? 4 : 8, ivory);
        c.rotate(5 * rad);
    }
    c.restore();
    path('M0 -29 V25 M-17 -4 H17 M-8 18 H8', ivory, 3);
    path('M-6 -61 H6 L0 -51 Z', amber);
    box(-22, 25, 44, 16, dark, 2);
    label(formatHeading(s.yawAngle), 0, 34, 13);
    c.restore();
}

/** @param {Context} c @param {HTMLCanvasElement|null} picture */
function scope(c, picture) {
    const { box, disk, path, label } = tools(c);
    c.save();
    c.translate(0, 164);
    c.scale(0.91, 0.91);
    disk(0, 0, 69, '#0e2924');
    c.clip();
    if (picture) {
        c.drawImage(picture, -69, -69, 138, 138);
        path('M-65 0 H-15 M15 0 H65 M0 -65 V-15 M0 15 V65', '#baffcd', 1.5);
        path(
            'M-11 -7 V-11 H-7 M7 -11 H11 V-7 M11 7 V11 H7 M-7 11 H-11 V7',
            '#e3ffde',
            2
        );
    } else {
        for (let i = -54; i <= 54; i += 18) {
            box(-69, i, 138, 0.85, '#81ffb829');
            box(i, -69, 0.85, 138, '#81ffb829');
        }
        for (const r of [22, 44, 63]) {
            c.beginPath();
            c.arc(0, 0, r, 0, Math.PI * 2);
            c.strokeStyle = '#8effcc52';
            c.lineWidth = 1;
            c.stroke();
        }
        box(-23, -10, 46, 20, '#0c2921', 4);
        label('STBY', 0, 1, 13, '#83d9a1');
    }
    const lens = c.createRadialGradient(-12, -17, 9, 0, 0, 70);
    lens.addColorStop(0, '#a8ffd912');
    lens.addColorStop(0.68, '#14463719');
    lens.addColorStop(1, '#020f0cce');
    disk(0, 0, 69, lens);
    for (let i = -69; i <= 69; i += 3) box(-69, i, 138, 0.85, '#00000038');
    path('M-61 -15 Q-43 -72 23 -59 Q-42 -47 -61 -15', '#d6fff227');
    c.restore();
}

/** @param {HTMLElement} overlay */
export function createPhantomPanel(overlay) {
    function layer() {
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        canvas.className = 'phantom-panel';
        overlay.append(canvas);
        const c = canvas.getContext('2d');
        if (!c) throw Error('Missing F-4 panel canvas');
        return c;
    }
    const shell = layer(),
        instruments = layer();
    let next = 0,
        lastWidth = 0,
        lastHeight = 0,
        lastRatio = 0;
    /** @param {Flight} s @param {HTMLCanvasElement|null} picture */
    return function update(s, picture) {
        const width = innerWidth,
            height = innerHeight;
        const scale = height / 900;
        const ratio = Math.min(
            Math.max(1.5, devicePixelRatio),
            2,
            3200 / width
        );
        const resized =
            lastWidth !== width || lastHeight !== height || lastRatio !== ratio;
        if (resized) {
            lastWidth = width;
            lastHeight = height;
            lastRatio = ratio;
            shell.canvas.width = Math.round(width * ratio);
            shell.canvas.height = Math.round(height * ratio);
            shell.setTransform(
                ratio * scale,
                0,
                0,
                ratio * scale,
                (width * ratio) / 2,
                (height * ratio) / 2
            );
            windscreen(shell, width / (2 * scale));
            fascia(shell);
            // The moving parts occupy a fraction of the full windscreen.
            instruments.canvas.width = Math.ceil(940 * scale * ratio);
            instruments.canvas.height = Math.ceil(360 * scale * ratio);
            instruments.canvas.style.width = 940 * scale + 'px';
            instruments.canvas.style.height = 360 * scale + 'px';
            instruments.canvas.style.top = height / 2 + 94 * scale + 'px';
            instruments.setTransform(
                scale * ratio,
                0,
                0,
                scale * ratio,
                470 * scale * ratio,
                -94 * scale * ratio
            );
        }
        const now = performance.now();
        if (!resized && now < next) return;
        next = now + 1000 / 30;
        instruments.clearRect(-470, 94, 940, 360);
        flightInstruments(instruments, s);
        scope(instruments, picture);
    };
}
