// Bake the game's own livery canvases. Run against Vite with Node 24.
import fs from 'node:fs/promises';
import { URL } from 'node:url';
import { Buffer } from 'node:buffer';
import { chromium } from 'playwright';
const dir = 'note/fleet-redesign/paint';
await fs.mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
try {
    const p = await browser.newPage();
    await p.route('**/bake.html', (r) =>
        r.fulfill({ contentType: 'text/html', body: '<body></body>' })
    );
    await p.goto('http://127.0.0.1:5173/3d-plane/bake.html');
    const artwork = await fs.readFile(
        new URL('./patrouille.png', import.meta.url),
        'base64'
    );
    const sheets = await p.evaluate(async (badgePng) => {
        const { document, Image } = globalThis;
        const load = (name) =>
            import('/3d-plane/src/aircraft/' + name + 'Paint.js');
        const m = (await load('mirage')).miragePaint(),
            f = (await load('phantom')).createPhantomPaint,
            a = (await load('parisJet')).parisPaint;
        const holder = { userData: {} };
        const g = (await load('goldenCrown')).goldenCrownPaint(holder);
        const jets = {
            mirage: m.body,
            port: m.finLeft,
            starboard: m.fin,
            tiger: g.body,
            tigerFin: g.fin,
            tigerWing: g.wings
        };
        for (let i = 0; i < 2; i++) {
            jets['delta' + i] = m.wings[i];
            jets['cheek' + i] = m.ducts[i];
            jets['tigerDuct' + i] = g.ducts[i];
            jets['athosFin' + i] = a(true, 'fin', i ? 1 : -1);
        }
        for (const v of ['body', 'wing', 'belly', 'fin'])
            jets['phantom' + v] = { map: f(v) };
        for (const v of ['body', 'wing', 'belly', 'duct'])
            jets['athos' + v] = a(true, v);
        for (let i = 0; i < 200 && !holder.userData.markingsReady; i++)
            await new Promise((resolve) => globalThis.setTimeout(resolve, 25));
        if (!holder.userData.markingsReady)
            throw Error('Missing Golden Crown artwork');

        // The F-5 has matching cheeks but filler caps only to port.
        // Reuse the blank end of the body map for this part of the spine.
        const tiger = g.body.map.image;
        const spine = tiger.getContext('2d');
        spine.save();
        spine.resetTransform();
        const shift = Math.round((tiger.width * 7.38) / 15);
        const first = Math.round((tiger.width * (7 - 1.355)) / 15);
        spine.drawImage(
            tiger,
            first,
            0,
            tiger.width - first - shift,
            tiger.height,
            first + shift,
            0,
            tiger.width - first - shift,
            tiger.height
        );
        spine.restore();
        for (const [x, y] of [
            [-0.62, 1.836],
            [0.18, 1.84]
        ]) {
            for (const [radius, color] of [
                [0.064, '#faf9f2'],
                [0.043, '#9e1829']
            ]) {
                spine.beginPath();
                spine.ellipse(
                    x + 7.38,
                    y,
                    radius,
                    radius * 0.79,
                    0,
                    0,
                    Math.PI * 2
                );
                spine.fillStyle = color;
                spine.fill();
            }
        }
        for (const mat of [jets.athosFin0, jets.athosFin1]) {
            const c = mat.map.image.getContext('2d');
            c.fillStyle = '#153e78';
            c.fillRect(-5.65, 3.54, 1.6, 0.41);
            c.fillStyle = '#f1f0e9';
            c.fillRect(-5.65, 3.49, 1.6, 0.052);
        }
        // Both horizontal tail faces carry tricolour bands, swept with the leading edge.
        for (const mat of [jets.athoswing, jets.athosbelly]) {
            const c = mat.map.image.getContext('2d');
            for (const side of [-1, 1]) {
                c.save();
                c.scale(1, side);
                for (const [color, x0, x1] of [
                    ['#1169b4', -3, -4.22],
                    ['#faf9f2', -3.98, -4.96],
                    ['#e71e43', -4.64, -5.27]
                ]) {
                    c.fillStyle = color;
                    c.beginPath();
                    c.moveTo(x0, 0);
                    c.lineTo(x1, 2.1);
                    c.lineTo(-5.65, 2.1);
                    c.lineTo(-5.65, 0);
                    c.fill();
                }
                c.restore();
            }
        }
        // The squadron emblem occupies only ~21 pixels on the full body map.
        // Bake a separate, higher density section of the actual blue skin.
        const badge = new Image();
        badge.src = 'data:image/png;base64,' + badgePng;
        await badge.decode();
        const inset = document.createElement('canvas');
        inset.width = inset.height = 512;
        const ink = inset.getContext('2d');
        ink.fillStyle = '#1169b4';
        ink.fillRect(0, 0, 512, 512);
        // Keep the white centre of the tricolour. Clip to the dark outer
        // contour of the supplied artwork, including its curved lower tip.
        const original = document.createElement('canvas');
        original.width = badge.width;
        original.height = badge.height;
        const c = original.getContext('2d');
        c.drawImage(badge, 0, 0);
        const data = c.getImageData(0, 0, badge.width, badge.height).data;
        const dx = 512 / 0.72,
            dy = 512 / 0.46;
        for (let y = 0; y < badge.height; y++) {
            const edge = (x) => data[(y * badge.width + x) * 4] < 125;
            let l = 0,
                r = badge.width - 1;
            while (l <= r && !edge(l)) l++;
            while (r >= l && !edge(r)) r--;
            if (l > r) continue;
            const unit = 0.001;
            ink.drawImage(
                badge,
                l,
                y,
                r - l + 1,
                1,
                256 + (l - 176) * unit * dx,
                256 + (y - 249) * unit * dy,
                (r - l + 1) * unit * dx,
                dy * unit + 0.6
            );
        }
        jets.athosBadge = { map: { image: inset } };
        // Atlas charts are projected in metres directly onto the skin.
        function atlas(name, left, bottom, width, height, size, draw) {
            const image = document.createElement('canvas');
            image.width = size;
            image.height = Math.round((size * height) / width);
            const c = image.getContext('2d');
            c.scale(image.width / width, -image.height / height);
            c.translate(-left, -bottom - height);
            c.fillStyle = '#8d949c';
            c.fillRect(left, bottom, width, height);
            c.strokeStyle = '#505b65';
            c.lineWidth = 0.024;
            draw(c);
            jets[name] = { map: { image } };
        }
        function roundel(c, x, y, r) {
            for (const [color, fraction] of [
                ['#bf3442', 1],
                ['#f5f2e8', 0.72],
                ['#173974', 0.38]
            ]) {
                c.fillStyle = color;
                c.beginPath();
                c.arc(x, y, r * fraction, 0, Math.PI * 2);
                c.fill();
            }
        }
        atlas('atlasHull', -23, -3, 46, 6, 4096, (c) => {
            roundel(c, -7.117, 0.251, 0.561);
            for (const [x, y] of [
                [15.477, 0.43],
                [-9.784, 0.097]
            ]) {
                c.beginPath();
                c.roundRect(x - 0.484, y - 0.915, 0.968, 1.906, 0.105);
                c.stroke();
                c.fillStyle = '#263947';
                c.beginPath();
                c.arc(x, y + 0.438, 0.14, 0, 2 * Math.PI);
                c.fill();
                c.fillRect(x - 0.14, y - 0.24, 0.28, 0.044);
            }
        });
        atlas('atlasWing', -6, 0, 14, 22, 1024, (c) => {
            roundel(c, -1.85, 16.94, 0.83);
            c.beginPath();
            c.moveTo(-2.3, 1.6);
            c.lineTo(-2.38, 12.9);
            c.lineTo(-3.74, 21.2);
            for (const z of [4.6, 8.3, 11.3, 15.5, 18.1]) {
                c.moveTo(-5, z);
                c.lineTo(-2.38 - Math.max(0, z - 12.9) * 0.164, z);
            }
            c.stroke();
        });
        atlas('atlasFin', -23, 2, 17, 9, 1536, (c) => {
            c.transform(1, 0, -0.4, 1, -16.89, 8.03);
            for (const [i, color] of [
                '#173974',
                '#f5f2e8',
                '#bf3442'
            ].entries()) {
                c.fillStyle = color;
                c.fillRect(-0.322 * (i + 1), 0, 0.323, 0.917);
            }
        });
        return Object.fromEntries(
            Object.entries(jets).map(([k, mat]) => [
                k,
                mat.map.image.toDataURL('image/png').split(',')[1]
            ])
        );
    }, artwork);
    for (const [name, data] of Object.entries(sheets))
        await fs.writeFile(
            dir + '/' + name + '.png',
            Buffer.from(data, 'base64')
        );
} finally {
    await browser.close();
}
