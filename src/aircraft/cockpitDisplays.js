import * as T from 'three';
import {
    getAltitude,
    getVerticalSpeed,
    getSpeedKmh,
    INTERNAL_VERTICAL_SPEED_TO_MS
} from '../flight/flightMetrics.js';
import { MACH_REFERENCE_SPEED } from '../flight/jetAerodynamics.js';
import { formatHeading } from '../ui/hud.js';

/** @typedef {import('../flight/physics.js').PlaneState} Flight */
/** @typedef {CanvasRenderingContext2D} Pen */
// Mission instruments draw into the existing cropped atlas. Key by the
// active flight so other aircraft using the same cockpit keep their NAV/MAP.
/** @type {WeakMap<Flight, {
 * navigation: (c: Pen, kind: 'NAV' | 'MAP') => void,
 * sight: (c: Pen, mesh: T.Mesh) => void,
 * tap: (tile: string) => boolean
 * }>} */
export const missionDisplays = new WeakMap();
const pi = Math.PI;
const pale = '#f2efe2',
    cyan = '#53e4ff',
    green = '#89ff9e',
    amber = '#ffb556',
    ink = '#0b1318';
/** @param {Pen} c */
function art(c) {
    function line(x = 0, y = 0, u = 0, v = 0, color = pale, w = 1.6) {
        c.strokeStyle = color;
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(u, v);
        c.stroke();
    }
    function ring(r = 1, color = pale, w = 1.5) {
        c.beginPath();
        c.arc(0, 0, r, 0, 2 * pi);
        c.lineWidth = w;
        c.strokeStyle = color;
        c.stroke();
    }
    function text(value = '', x = 0, y = 0, size = 14, color = pale) {
        c.fillStyle = color;
        c.font = 'bold ' + size + 'px monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(value, x, y);
    }
    function fill(x = 0, y = 0, w = 0, h = 0, color = ink) {
        c.fillStyle = color;
        c.fillRect(x, y, w, h);
    }
    return { line, ring, text, fill };
}

/** @param {Pen} c @param {Flight} s @param {boolean} digital */
function horizon(c, s, digital) {
    const { fill, line, text, ring } = art(c);
    c.save();
    if (!digital) {
        c.beginPath();
        c.arc(0, 0, 76, 0, 2 * pi);
        c.clip();
    }
    c.rotate(-s.rollAngle);
    c.translate(0, T.MathUtils.clamp(s.pitchAngle * 174, -86, 86));
    fill(-280, -280, 560, 280, digital ? '#2271ad' : '#4082a2');
    fill(-280, 0, 560, 280, digital ? '#875337' : '#956448');
    line(-190, 0, 190, 0, pale, 3);
    for (let i = -6; i <= 6; i++) {
        if (!i) continue;
        const w = i % 2 ? 13 : 30;
        line(-w, i * 15, w, i * 15);
        if (i % 2 === 0) text(String(Math.abs(i * 5)), w + 11, i * 15, 11);
    }
    c.restore();
    if (!digital) ring(78, '#838987', 4);
    for (let i = -5; i <= 5; i++) {
        c.save();
        c.rotate((i * pi) / 18);
        line(0, -71, 0, -(i % 3 ? 77 : 86), pale, 2.6);
        c.restore();
    }
    for (const i of [-1, 1]) {
        line(i * 42, 0, i * 12, 0, amber, 5);
        line(i * 12, 0, i * 12, 8, amber, 4);
    }
    ring(3, amber, 4);
}

/** @param {Pen} c @param {string} kind @param {Flight} s @param {HTMLCanvasElement|null} picture @param {number} altitude */
function instrument(c, kind, s, picture, altitude) {
    const { line, ring, text, fill } = art(c);
    const imperial = s.aircraft === 'phantom';
    const speed = getSpeedKmh(s.speed, s.aircraft) / (imperial ? 1.852 : 1);
    const alt = altitude / (imperial ? 0.3048 : 1),
        heading = formatHeading(s.yawAngle);
    const power = Math.round(100 * (s.enginePower ?? s.thrust));
    const hdg = (Number(heading) * pi) / 180;
    const gear = s.gearDown ? 'DOWN' : 'UP';
    const nightGreen = '#68eca5';
    fill(-101, -101, 202, 202, '#10151a');
    if (kind === 'HUD' || kind === 'RING') {
        c.clearRect(-102, -102, 204, 204);
        const tint = kind === 'RING' ? '#ffb545' : '#89ff86';
        c.shadowBlur = 4;
        c.shadowOffsetY = 1;
        c.shadowColor = '#071e15';
        ring(kind === 'RING' ? 26 : 5, tint, 2);
        for (const i of [-1, 1]) {
            line(9 * i, 0, 36 * i, 0, tint, 2);
            line(0, 13 * i, 0, 34 * i, tint, 2);
        }
        if (kind === 'RING') {
            ring(2, tint, 2);
            return;
        }
        text(String(Math.round(speed)), -69, -25, 17, tint);
        text(String(Math.round(alt)), 68, -25, 17, tint);
        text(heading, 0, -70, 15, tint);
        for (let n = -5; n <= 5; n++)
            line(n * 11, -55, n * 11, n % 2 ? -50 : -46, tint);
        c.rotate(-s.rollAngle);
        for (let n = -2; n <= 2; n++) {
            const y = n * 29 + s.pitchAngle * 168;
            if (Math.abs(y) > 43) continue;
            line(-44, y, -22, y, tint);
            line(22, y, 44, y, tint);
        }
        return;
    }
    if (kind === 'RADIO' || kind === 'COM' || kind === 'XPDR') {
        fill(-100, -100, 200, 200, '#090e10');
        c.scale(1, 2.7);
        text(
            kind === 'COM'
                ? '110.30  112.00'
                : kind === 'XPDR'
                  ? 'ALT    7000'
                  : s.aircraft === 'cessna'
                    ? '118.70  124.85'
                    : 'HDG ' + heading + '   ' + gear,
            0,
            1,
            21,
            s.aircraft === 'cessna' ? amber : green
        );
        return;
    }
    if (kind === 'STATUS') {
        text('GEAR', 0, -70, 24);
        const extension = s.gearExtension ?? Number(s.gearDown);
        for (const x of [-55, 0, 55])
            fill(
                x - 19,
                x ? -11 : -42,
                38,
                27,
                extension > 0.99 ? green : extension > 0.01 ? amber : '#223239'
            );
        text('A/B   A/B', 0, 62, 27, s.afterburner ? amber : '#545d5f');
        return;
    }
    if (kind === 'TV' || kind === 'SCOPE') {
        fill(-101, -101, 202, 202, '#0a2721');
        if (kind === 'TV' && picture)
            c.drawImage(picture, -100, -100, 200, 200);
        if (kind === 'SCOPE') {
            for (let r = 23; r <= 96; r += 23) ring(r, '#529c73', 2);
            c.save();
            c.rotate(-hdg);
            line(0, 0, 0, -87, green, 3);
            c.restore();
        }
        for (const i of [-1, 1]) {
            line(20 * i, 0, 94 * i, 0, green, 2);
            line(0, 20 * i, 0, 94 * i, green, 2);
        }
        c.strokeStyle = green;
        c.strokeRect(-12, -12, 24, 24);
        for (let j = -100; j < 100; j += 4)
            line(-100, j, 100, j, '#001d1855', 1);
        if (kind === 'TV' && !picture) text('STBY', 0, 45, 13, green);
        return;
    }
    if (kind === 'NAV' || kind === 'MAP') {
        const navigation = missionDisplays.get(s)?.navigation;
        if (navigation) return navigation(c, kind);
        const radar = document.getElementById('mini-map-canvas');
        if (radar instanceof HTMLCanvasElement && radar.width) {
            c.globalAlpha = kind === 'MAP' ? 0.96 : 0.44;
            c.drawImage(radar, -96, -96, 192, 192);
            c.globalAlpha = 1;
        }
        for (const r of [45, 82]) ring(r, '#70dcbc', 1);
        for (let i = 0; i < 36; i++) {
            c.save();
            c.rotate((i * pi) / 18 - hdg);
            line(0, -82, 0, i % 3 ? -78 : -74, nightGreen);
            if (i % 3 === 0) text(String(i || 36), 0, -67, 10, nightGreen);
            c.restore();
        }
        line(0, 8, 0, -78, cyan);
        line(-10, 6, 0, -9, amber, 3);
        line(0, -9, 10, 6, amber, 3);
        fill(-100, -100, 200, 18);
        text(kind + '   ' + heading + '   MAG', 0, -90, 12, green);
        fill(-100, 82, 200, 18);
        text('AGL ' + Math.round(alt) + ' M', 0, 91, 12, cyan);
        return;
    }
    if (kind === 'PFD') {
        horizon(c, s, true);
        for (const i of [-1, 1]) {
            fill(i * 77 - 20, -81, 40, 152, '#08101bc9');
            for (let j = -6; j <= 6; j++)
                line(i * 58, j * 11, i * (j % 3 ? 62 : 68), j * 11);
            fill(i * 73 - 26, -11, 52, 22);
            text(
                String(Math.round(i === 1 ? alt : speed)),
                i * 73,
                0,
                15,
                green
            );
        }
        fill(-100, 68, 200, 32);
        text('HDG   ' + heading, 0, 85, 16, cyan);
        return;
    }
    if (kind === 'ENG' || kind === 'SYS') {
        text(
            kind === 'ENG' ? 'ENGINE   /   TORQUE' : 'FLIGHT CONTROLS',
            0,
            -80,
            14,
            cyan
        );
        if (kind === 'ENG') {
            for (let i = 0; i < 4; i++) {
                const x = -68 + i * 45;
                text(String(i + 1), x, -52);
                fill(x - 7, -32, 14, 82, '#425962');
                fill(x - 7, 50 - 0.8 * power, 14, power * 0.8, green);
                text(String(power), x, 72, 16, green);
            }
        } else {
            [
                'GEAR   ' + gear,
                'PWR   ' + power + '%',
                'HDG   ' + heading,
                'V/S   ' + Math.round(getVerticalSpeed(s) * 60),
                'AGL   ' + Math.round(alt)
            ].forEach((a, i) => text(a, 0, -43 + i * 27, 16, green));
        }
        return;
    }
    if (kind === 'ADI') {
        horizon(c, s, false);
        return;
    }
    if (kind === 'HDG') {
        c.save();
        c.rotate(-hdg);
        for (let i = 0; i < 72; i++) {
            line(0, -96, 0, i % 3 ? -88 : -78);
            if (i % 6 === 0)
                text(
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
                    -61,
                    18
                );
            c.rotate(pi / 36);
        }
        c.restore();
        line(-28, 0, 28, 0, amber, 5);
        line(0, 35, 0, -32, amber, 5);
        line(0, -99, 0, -80, amber, 6);
        return;
    }
    const vertical = getVerticalSpeed(s) * INTERNAL_VERTICAL_SPEED_TO_MS;
    const light = s.aircraft === 'cessna';
    // Secondary engine dials are representative animations driven by engine load.
    /** @type {Record<string,[number,number,string]>} */
    const scales = {
        MACH: [(s.speed * 60) / MACH_REFERENCE_SPEED, 2.5, 'MACH'],
        SPD: imperial
            ? [speed, 800, 'KTS']
            : [speed, light ? 300 : 1600, 'KM/H'],
        ALT: [alt % 1000, 1000, imperial ? 'FT AGL' : 'M AGL'],
        VSI: imperial
            ? [(vertical * 60) / 304.8 + 8, 16, 'FPM ×1K']
            : [vertical + (light ? 10 : 100), light ? 20 : 200, 'M/S'],
        RPM: [power, 110, 'RPM %'],
        G: [(s.gForce ?? 1) + 3, 12, 'G'],
        TURN: [50 + s.rollAngle * 38, 100, 'TURN'],
        EGT: [power * 0.73 + 12, 100, 'TEMP'],
        OIL: [power * 0.52 + 27, 100, 'OIL'],
        FUEL: [s.thrust * 84, 100, 'FLOW'],
        VOLTS: [power * 0.02 + 12, 18, 'VOLTS']
    };
    const [value, max, label] = scales[kind] || scales.RPM;
    const t = T.MathUtils.clamp(value / max, 0, 1);
    ring(95, '#79858a', 2);
    for (let i = 0; i <= 50; i++) {
        const a = (i / 50 - 0.5) * pi * 1.6,
            x = sin(a),
            y = -cos(a),
            major = i % 5 === 0;
        line(
            x * 91,
            y * 91,
            x * (major ? 75 : 83),
            y * (major ? 75 : 83),
            i > 45 && kind === 'RPM' ? '#ff5746' : pale,
            major ? 3 : 1.6
        );
        if (major) {
            const ticks =
                kind === 'VSI'
                    ? max * (0.02 * i - 0.5)
                    : kind === 'G'
                      ? max * 0.02 * i - 3
                      : max * 0.02 * i;
            text(
                kind === 'MACH' ? ticks.toFixed(2) : String(Math.round(ticks)),
                x * 61,
                y * 61,
                kind === 'MACH' ? 12 : kind === 'SPD' && !light ? 13 : 16
            );
        }
    }
    text(label, 0, -23, 14, '#e1e3cc');
    text(
        kind === 'ALT'
            ? String(Math.round(alt)).padStart(5, '0')
            : kind === 'SPD'
              ? String(Math.round(speed))
              : '',
        0,
        29,
        17,
        amber
    );
    c.rotate((t - 0.5) * pi * 1.6);
    line(0, 21, 0, -77, pale, 5);
    line(0, -68, 0, -87, '#ffb949', 4);
    ring(8, '#929da0', 7);
}

/** Static print in the lower part of the Rafale label atlas.
 * @param {Pen} c @param {number} w @param {boolean} gulf */
function flightCard(c, w, gulf) {
    c.save();
    c.translate(0, w / 2);
    c.scale(w / 128, w / 128);
    c.fillStyle = '#c9c4ad';
    c.fillRect(0, 0, 256, 320);
    c.fillStyle = '#2c3638';
    c.fillRect(0, 0, 256, 56);
    c.font = 'bold 19px sans-serif';
    c.fillStyle = '#f2edd9';
    c.fillText(gulf ? '01.007  PROVENCE' : 'RAFALE  SOLO DISPLAY', 14, 45, 224);
    const fields = gulf
        ? [
              ['INDICATIF', 'Provence Six'],
              ['DÉPART', 'Al Dhafra'],
              ['PISTE', '31 L']
          ]
        : [
              ['INDICATIF', 'Rafale Solo'],
              ['DÉPART', 'Le Bourget'],
              ['VOL', 'Présentation']
          ];
    const { line } = art(c);
    c.lineCap = 'round';
    fields.forEach(([label, word], i) => {
        const y = 80 + 64 * i;
        c.fillStyle = '#434439';
        c.font = 'bold 14px monospace';
        c.fillText(label, 15, y);
        line(15, y + 37, 238, y + 37, '#8e8d7f', 1.5);
        c.save();
        c.translate(23 + 4 * i, y + 30);
        c.rotate(-0.021 - i * 0.008);
        c.font = 'bold 28px "Bradley Hand", "Segoe Print", cursive';
        c.fillStyle = '#233b59';
        c.fillText(word, 0, 0, 176);
        c.restore();
        c.strokeStyle = '#6e716d';
        c.strokeRect(212, y + 6, 19, 19);
        line(215, y + 14, 222, y + 21, '#233b59', 3);
        line(222, y + 21, 237 - i, y + 2, '#233b59', 3);
    });
    c.font = 'bold 19px monospace';
    c.fillStyle = '#363935';
    c.fillText('FICHE DE VOL', 15, 292);
    c.fillText(gulf ? 'P6' : 'RSD', 200, 292);
    c.restore();
}

const { sin, cos } = Math;
/** The front-facing UV islands are packed by scripts/cockpits/build.py.
 * @param {T.Mesh} mesh @param {string} tier */
export function displaySurface(mesh, tier) {
    const { surface, tiles } = mesh.userData;
    const labels = surface === 'Markings',
        sight = surface === 'Sight';
    const width = labels
        ? { standard: 768, high: 1024, ultra: 1536 }[tier] || 1024
        : sight
          ? 384
          : tier === 'standard'
            ? 576
            : 864;
    const canvas = document.createElement('canvas');
    const card = labels && mesh.userData.kneeboard === true;
    // The four printed labels above the card occupy half of a UV row.
    canvas.width = card ? width / 2 : width;
    const names = String(tiles).split(',');
    // Crop unused UV rows to avoid uploading an empty atlas on every refresh.
    const cols = labels ? 8 : sight ? 1 : 6;
    const rows = card ? 6 : Math.ceil(names.length / cols);
    const w = width / cols,
        h = labels ? w / 2 : w;
    canvas.height = rows * h;
    const c = canvas.getContext('2d');
    if (!c) throw Error('Missing instrument canvas');
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.flipY = false;
    texture.repeat.x = width / canvas.width;
    texture.repeat.y = (labels ? 16 : cols) / rows;
    if (!labels) {
        texture.generateMipmaps = false;
        texture.minFilter = T.LinearFilter;
    }
    const material = new T.MeshBasicMaterial({
        map: texture,
        toneMapped: false,
        transparent: labels || sight,
        depthWrite: !labels && !sight,
        side: T.DoubleSide
    });
    mesh.material = material;
    mesh.renderOrder = sight ? 20 : 1;

    let gulfCard = false;
    let last = -Infinity;
    /** @param {Flight} state @param {HTMLCanvasElement|null} picture @param {number} now @param {number} dim */
    return function refresh(state, picture, now, dim) {
        const gulf = card && missionDisplays.has(state);
        if (labels) {
            if (last !== -Infinity && gulf === gulfCard) return;
            gulfCard = gulf;
        } else if (now - last < (sight ? 33 : 60)) return;
        last = now;
        c.clearRect(0, 0, canvas.width, canvas.height);
        const altitude = labels ? 0 : getAltitude(state);
        names.forEach((name, i) => {
            const x = ((i % cols) + 0.5) * w,
                y = (Math.floor(i / cols) + 0.5) * h;
            c.save();
            c.translate(x, y);
            c.scale(w / 208, h / 208);
            c.beginPath();
            c.rect(-104, -104, 208, 208);
            c.clip();
            if (labels)
                art(c).text(name, 0, 0, Math.min(38, 300 / name.length), pale);
            else if (sight && name === 'HUD') {
                // Isolate the rolling pitch ladder from glass-fixed overlays.
                c.save();
                instrument(c, name, state, picture, altitude);
                c.restore();
                missionDisplays.get(state)?.sight(c, mesh);
            } else instrument(c, name, state, picture, altitude);
            c.restore();
        });
        if (card) flightCard(c, w, gulf);
        material.color.setScalar(1 + 0.12 * dim);
        texture.needsUpdate = true;
    };
}
