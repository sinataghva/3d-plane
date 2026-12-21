import { Buffer } from 'node:buffer';
// Run with the local Vite server active. Reuse the game's French display
// artwork at export resolution without modifying the production materials.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const out = 'note/rafale-poc';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-angle=metal']
});
try {
    const page = await browser.newPage();
    await page.routeWebSocket(/.*/, () => {});
    await page.route('**/experiments/rafale/', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    );
    await page.route('**/parisJetPaint.js*', async (route) => {
        const response = await route.fetch();
        const body = (await response.text())
            .replace('canvas.width = 1024', 'canvas.width = 3072')
            .replace('512 : 768', '1536 : 2304');
        await route.fulfill({ response, body });
    });
    await page.goto('http://127.0.0.1:5173/3d-plane/experiments/rafale/');
    for (const name of ['body', 'wing', 'belly', 'duct', 'fin', 'finLeft']) {
        const png = await page.evaluate(async (name) => {
            const { parisPaint } =
                await import('../../src/aircraft/parisJetPaint.js');
            const left = name === 'finLeft';
            const canvas = parisPaint(false, left ? 'fin' : name, left ? -1 : 1)
                .map.image;
            if (canvas.width !== 3072) throw Error('Check livery resolution');
            const c = canvas.getContext('2d');
            // Stencils, access doors, fasteners and leading-edge slat joints.
            const wing = name === 'wing' || name === 'belly';
            const fin = name.startsWith('fin');
            const range = fin ? 6 : wing ? 12 : 2 * Math.PI;
            c.setTransform(
                canvas.width / (fin ? 8 : 16),
                0,
                0,
                -canvas.height / range,
                fin ? canvas.width : canvas.width / 2,
                fin ? canvas.height : canvas.height / 2
            );
            function joint(x, y, end, v, w = 0.008) {
                c.beginPath();
                c.moveTo(x, y);
                c.lineTo(end, v);
                c.lineWidth = w;
                c.strokeStyle = 'rgba(8,19,30,.52)';
                c.stroke();
                c.lineWidth = 0.004;
                c.strokeStyle = 'rgba(255,255,255,.55)';
                c.save();
                c.translate(0.007, 0.006);
                c.stroke();
                c.restore();
                c.setLineDash([0.009, 0.068]);
                c.translate(-0.018, -0.015);
                c.strokeStyle = 'rgba(15,24,32,.65)';
                c.lineWidth = 0.009;
                c.stroke();
                c.translate(0.018, 0.015);
                c.setLineDash([]);
            }
            function door(x, y, w, h) {
                c.beginPath();
                c.roundRect(x, y, w, h, 0.032);
                c.lineWidth = 0.007;
                c.strokeStyle = '#101f3080';
                c.stroke();
                c.fillStyle = '#26314090';
                for (const u of [x + 0.023, x + w - 0.023])
                    for (const v of [y + 0.024, y + h - 0.024])
                        c.fillRect(u, v, 0.011, 0.012);
            }
            for (const sign of [-1, 1]) {
                c.save();
                c.scale(1, sign);
                if (wing) {
                    joint(0.87, 1.02, -4.06, 5.46, 0.014);
                    joint(-4.22, 0.92, -4.37, 5.46, 0.022);
                    for (const z of [1.46, 2.1, 2.65, 3.54, 4.35, 5.22])
                        joint(2.35 - z * 1.1, z, -5.32, z - 0.06);
                    for (const x of [-3.88, -3.15, -2.16, -1.02])
                        joint(x, 1, x - 0.18, 5.36);
                    for (let i = 0; i < 6; i++)
                        door(-4.05 + i * 0.46, 1.7, 0.26, 0.23);
                    for (let i = 0; i < 4; i++)
                        door(-3.76 + i * 0.5, 2.83, 0.24, 0.14);
                } else if (!fin) {
                    for (const x of [
                        -5.74, -5.1, -4.6, -3.7, -2.86, -1.83, -0.93, 0.14, 1.1,
                        1.72, 2.24, 3.97, 4.85, 5.49, 5.84
                    ])
                        joint(x, 0, x, 3.15);
                    for (const y of [0.29, 0.57, 1.07, 1.49, 2.21, 2.62])
                        joint(-6.3, y, 5.88, y - 0.04);
                    for (let i = 0; i < 8; i++)
                        door(-5.52 + i * 0.85, 0.35, 0.42, 0.18);
                    for (let i = 0; i < 5; i++)
                        door(2.38 + i * 0.65, 1.95, 0.36, 0.19);
                    if (name === 'body') {
                        c.fillStyle = '#e3b03c';
                        c.fillRect(4.3, 1.51, 0.35, 0.045);
                        c.fillStyle = '#192d40';
                        c.fillRect(4.4, 1.525, 0.22, 0.014);
                        c.beginPath();
                        c.moveTo(3.21, 1.19);
                        c.lineTo(3.56, 1.19);
                        c.lineTo(3.38, 1.59);
                        c.closePath();
                        c.fillStyle = '#c92629';
                        c.fill();
                        c.strokeStyle = 'white';
                        c.lineWidth = 0.026;
                        c.stroke();
                        for (let i = 0; i < 4; i++)
                            c.fillRect(
                                5.04,
                                1.5 + i * 0.026,
                                0.19 - i * 0.022,
                                0.012
                            );
                    }
                } else if (sign === 1) {
                    for (const y of [2.41, 2.93, 3.37, 3.91, 4.21])
                        joint(-7.8, y, -3.2, y);
                    joint(-5.45, 2, -6.12, 4.32, 0.018);
                }
                c.restore();
            }
            return canvas.toDataURL().split(',')[1];
        }, name);
        await writeFile(out + '/' + name + '.png', Buffer.from(png, 'base64'));
    }
} finally {
    await browser.close();
}
