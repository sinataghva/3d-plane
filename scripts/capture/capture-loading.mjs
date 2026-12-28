// Capture actual game renders, including the development-only formation viewer.
// Requires cwebp (libwebp). No external artwork or geographic downloads.
/* global localStorage, document */
import { gulfPhoto } from './gulfPhotos.mjs';
import { chromium } from '@playwright/test';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:5173';
const portrait = { width: 900, height: 1600 };
const SHOTS = {
    'al-dhafra': [
        ...['apron', 'departure', 'contact'].flatMap((name) => [
            { name },
            { name: name + '-portrait', viewport: portrait }
        ]),
        {
            name: 'gulf-patrol',
            backdrop: true,
            viewport: { width: 2560, height: 1440 }
        },
        {
            name: 'gulf-patrol-portrait',
            backdrop: true,
            viewport: { width: 1080, height: 1440 }
        }
    ],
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
            const backdrop =
                shot.backdrop || shot.visual?.startsWith('landmark-');
            const slide = !backdrop && shot.visual !== 'robin-approach';
            if (process.env.SLIDES_ONLY === '1' && !slide) continue;
            const viewport =
                shot.viewport ??
                (slide
                    ? { width: 1920, height: 1080 }
                    : { width: 1600, height: 900 });
            const deviceScaleFactor = slide ? 2 : 1;
            const page = await browser.newPage({
                viewport,
                deviceScaleFactor
            });
            if (mission === 'al-dhafra') {
                await gulfPhoto(page, origin, shot.name);
            } else {
                await page.addInitScript((time) => {
                    localStorage.setItem('plane-time-of-day', time);
                    localStorage.setItem('plane-graphics-quality', 'high');
                }, shot.time);
                const query = shot.visual
                    ? `visual=${shot.visual}&time=${shot.time}`
                    : 'goldenCrown=review';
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
            const canvas = page.locator('#canvas-container canvas');
            // A high-DPI screenshot can still contain an upscaled low-res buffer.
            const [width, height] = await canvas.evaluate((el) => [
                el.width,
                el.height
            ]);
            if (
                width !== viewport.width * deviceScaleFactor ||
                height !== viewport.height * deviceScaleFactor
            )
                throw new Error(
                    `${shot.name} rendered at ${width} × ${height}`
                );
            await canvas.screenshot({ path: png, scale: 'device' });
            function encode(suffix, targetWidth, quality, crop = []) {
                execFileSync('cwebp', [
                    '-quiet',
                    '-q',
                    quality,
                    '-sharp_yuv',
                    ...crop,
                    '-resize',
                    String(targetWidth),
                    '0',
                    png,
                    '-o',
                    `${output}/${shot.name}${suffix}.webp`
                ]);
            }
            if (slide) {
                if (width > height) {
                    encode('-wide', 3456, '86');
                    encode('', 1920, '88');
                    // Keep the original CSS framing for views without a dedicated
                    // portrait camera. Crop the 4K source before scaling it down.
                    if (
                        !SHOTS[mission].some(
                            (other) => other.name === shot.name + '-portrait'
                        )
                    ) {
                        const anchor =
                            shot.name === 'golden-crown' ? 0.5 : 0.45;
                        const cropWidth = height * 0.8;
                        const left = Math.round((width - cropWidth) * anchor);
                        encode('-portrait', cropWidth, '86', [
                            '-crop',
                            String(left),
                            '0',
                            String(cropWidth),
                            String(height)
                        ]);
                    }
                } else encode('', 1350, '88');
            } else {
                execFileSync('cwebp', [
                    '-quiet',
                    '-q',
                    backdrop ? '89' : '82',
                    png,
                    '-o',
                    `${output}/${shot.name}.webp`
                ]);
            }
            await page.close();
        }
    }
} finally {
    await browser.close();
    await rm(temporary, { recursive: true, force: true });
}
