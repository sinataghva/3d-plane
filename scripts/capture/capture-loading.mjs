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
const SHOTS = {
    'saint-cyr': [
        { name: 'versailles', visual: 'card', time: 'day' },
        { name: 'cockpit', visual: 'cockpit', time: 'day' },
        {
            name: 'evening',
            visual: 'orbit',
            time: 'sunset',
            framing: 'robin-evening'
        },
        {
            name: 'versailles-flyby',
            visual: 'card',
            time: 'day',
            framing: 'versailles-flyby'
        },
        {
            name: 'versailles-flyby-portrait',
            visual: 'card',
            time: 'day',
            framing: 'versailles-flyby-portrait'
        }
    ],
    luxeuil: [
        { name: 'mirage-countryside', visual: 'card', time: 'day' },
        { name: 'mirage-afterburner', visual: 'afterburner', time: 'day' },
        { name: 'mirage-evening', visual: 'card', time: 'sunset' }
    ],
    paris: [
        { name: 'rafale-display', visual: 'card', time: 'day' },
        { name: 'athos', visual: 'paris-patrouille', time: 'day' },
        { name: 'seine', visual: 'paris-seine', time: 'sunset' }
    ],
    tehran: [
        { name: 'phantom-azadi', visual: 'card', time: 'day' },
        { name: 'phantom-mountains', visual: 'tehran-north', time: 'sunset' },
        { name: 'golden-crown', time: 'day' }
    ]
};
const temporary = await mkdtemp(join(tmpdir(), 'flight-loading-'));
const browser = await chromium.launch({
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
            const page = await browser.newPage({
                viewport: { width: 1600, height: 900 },
                deviceScaleFactor: 1
            });
            await page.addInitScript((time) => {
                localStorage.setItem('plane-time-of-day', time);
                localStorage.setItem('plane-graphics-quality', 'high');
            }, shot.time);
            const query = shot.visual
                ? `visual=${shot.visual}&time=${shot.time}`
                : 'goldenCrown=review';
            const framing = shot.framing
                ? '&loadingPhoto=' + shot.framing
                : ['luxeuil', 'tehran'].includes(mission) && shot.visual
                  ? '&loadingPhoto=' + shot.name
                  : '';
            await page.goto(
                `${origin}/3d-plane/?mission=${mission}&${query}${framing}`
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
                '82',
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
