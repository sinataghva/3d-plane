// Capture actual game renders, including the development-only formation viewer.
// Requires cwebp (libwebp). No external artwork or geographic downloads.
/* global localStorage, document */
import { chromium } from '@playwright/test';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:5173';
const portrait = { width: 900, height: 1600 };
const SHOTS = {
    'saint-cyr': [
        { name: 'versailles', visual: 'card', time: 'day' },
        {
            name: 'cockpit',
            visual: 'cockpit',
            time: 'afternoon',
            weather: 'rain'
        },
        {
            name: 'evening',
            visual: 'orbit',
            time: 'sunset',
            framing: 'robin-evening'
        },
        {
            name: 'evening-portrait',
            visual: 'orbit',
            time: 'sunset',
            viewport: portrait,
            framing: 'robin-evening-portrait'
        },
        {
            name: 'sunset-approach',
            visual: 'robin-approach',
            time: 'sunset'
        }
    ],
    luxeuil: [
        {
            name: 'mirage-countryside',
            visual: 'card',
            time: 'afternoon',
            weather: 'scattered'
        },
        {
            name: 'mirage-countryside-portrait',
            viewport: portrait,
            visual: 'card',
            time: 'afternoon',
            weather: 'scattered'
        },
        { name: 'mirage-afterburner', visual: 'afterburner', time: 'day' },
        { name: 'mirage-evening', visual: 'card', time: 'sunset' }
    ],
    paris: [
        { name: 'rafale-display', visual: 'card', time: 'day' },
        { name: 'athos', visual: 'paris-patrouille', time: 'day' },
        {
            name: 'seine',
            visual: 'paris-seine',
            time: 'sunset',
            weather: 'broken',
            framing: 'seine'
        },
        {
            name: 'rafale-display-portrait',
            visual: 'card',
            time: 'day',
            viewport: portrait,
            framing: 'rafale-display-portrait'
        },
        {
            name: 'athos-portrait',
            visual: 'paris-patrouille',
            time: 'day',
            viewport: portrait,
            framing: 'athos-portrait'
        },
        {
            name: 'seine-portrait',
            visual: 'paris-seine',
            time: 'sunset',
            viewport: portrait,
            weather: 'broken',
            framing: 'seine-portrait'
        },
        { name: 'rafale-eiffel', visual: 'landmark-eiffel', time: 'day' },
        {
            name: 'rafale-eiffel-portrait',
            visual: 'landmark-eiffel',
            time: 'day'
        }
    ],
    tehran: [
        { name: 'phantom-azadi', visual: 'card', time: 'day' },
        {
            name: 'phantom-mountains',
            visual: 'tehran-north',
            time: 'sunset',
            weather: 'haze'
        },
        {
            name: 'phantom-mountains-portrait',
            viewport: portrait,
            visual: 'tehran-north',
            time: 'sunset',
            weather: 'haze'
        },
        { name: 'golden-crown', time: 'day' },
        {
            name: 'phantom-stadium',
            visual: 'landmark-stadium',
            time: 'day',
            viewport: { width: 2560, height: 1440 }
        },
        {
            name: 'phantom-stadium-portrait',
            visual: 'landmark-stadium',
            time: 'day',
            viewport: { width: 1080, height: 1440 }
        }
    ]
};
const temporary = await mkdtemp(join(tmpdir(), 'flight-loading-'));
const browser = await chromium.launch({
    channel: 'chromium',
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
});
try {
    for (const mission of process.argv.length > 2
        ? process.argv.slice(2)
        : Object.keys(SHOTS)) {
        if (!SHOTS[mission]) throw new Error(`Unknown flight: ${mission}`);
        const output = `public/previews/${mission}-loading`;
        await mkdir(output, { recursive: true });
        for (const shot of SHOTS[mission]) {
            if (process.env.WEATHER_ONLY === '1' && !shot.weather) continue;
            const page = await browser.newPage({
                viewport: shot.viewport ?? { width: 1600, height: 900 },
                deviceScaleFactor: 1
            });
            await page.addInitScript((time) => {
                localStorage.setItem('plane-time-of-day', time);
                localStorage.setItem('plane-graphics-quality', 'high');
            }, shot.time);
            const query = shot.visual
                ? `visual=${shot.visual}&time=${shot.time}`
                : 'goldenCrown=review';
            const backdrop = shot.visual?.startsWith('landmark-');
            const framing = shot.framing
                ? '&loadingPhoto=' + shot.framing
                : backdrop ||
                    (['luxeuil', 'tehran'].includes(mission) && shot.visual)
                  ? '&loadingPhoto=' + shot.name
                  : '';
            await page.goto(
                `${origin}/3d-plane/?mission=${mission}&${query}${framing}&weather=${shot.weather ?? 'scattered'}&renderer=webgpu&quality=ultra`
            );
            await page.locator('#scenery-loading').waitFor({
                state: 'detached',
                timeout: 60000
            });
            if (shot.visual) {
                await page.waitForSelector('html[data-visual-ready=true]', {
                    state: 'attached',
                    timeout: 60000
                });
            } else {
                await page
                    .getByRole('combobox', { name: 'Display view' })
                    .selectOption('wide');
                await page
                    .getByRole('slider', { name: 'Show timeline' })
                    .fill('48');
                await page.waitForFunction(() =>
                    document
                        .querySelector('#golden-crown-review output')
                        ?.textContent?.startsWith('48.0')
                );
            }
            // A visual scenario normally selects the compatibility renderer.
            // Fail the capture if the requested graphics backend fell back.
            await page
                .locator(
                    '#canvas-container canvas[data-backend="webgpu"][data-quality="ultra"]'
                )
                .waitFor({ state: 'attached', timeout: 10000 });
            await page.addStyleTag({
                content:
                    'body > :not(#canvas-container) { visibility: hidden !important; }'
            });
            const png = join(temporary, `${shot.name}.png`);
            await page
                .locator('#canvas-container canvas')
                .screenshot({ path: png });
            execFileSync('cwebp', [
                '-quiet',
                '-q',
                backdrop ? '89' : '82',
                png,
                '-o',
                `${output}/${shot.name}.webp`
            ]);
            await page.close();
        }
    }
} finally {
    await browser.close();
    await rm(temporary, { recursive: true, force: true });
}
