/* global window */
// Capture the actual game scene; no external artwork or photography.
import { chromium } from '@playwright/test';
import process from 'node:process';
const frames = {
    'saint-cyr': 'robin-card',
    tehran: 'phantom-azadi',
    luxeuil: 'mirage-card'
};
const browser = await chromium.launch({
    channel: 'chromium',
    headless: true,
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : []
});
try {
    const page = await browser.newPage({
        viewport: { width: 900, height: 510 },
        deviceScaleFactor: 2
    });
    await page.addInitScript(() => {
        window.localStorage.setItem('plane-graphics-quality', 'high');
    });
    for (const mission of process.argv[2]
        ? [process.argv[2]]
        : ['saint-cyr', 'luxeuil', 'tehran', 'paris']) {
        const framing = frames[mission]
            ? '&loadingPhoto=' + frames[mission]
            : '';
        await page.goto(
            `${process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:5173'}/3d-plane/?mission=${mission}&visual=card${framing}&renderer=webgpu&quality=ultra`
        );
        await page.waitForSelector('html[data-visual-ready=true]', {
            timeout: 60000,
            state: 'attached'
        });
        // A visual scenario normally selects the compatibility renderer.
        // Fail the capture if the requested graphics backend fell back.
        await page
            .locator(
                '#canvas-container canvas[data-backend="webgpu"][data-quality="ultra"]'
            )
            .waitFor({ state: 'attached', timeout: 10000 });
        await page.addStyleTag({
            content:
                'body > :not(#canvas-container) { visibility:hidden!important } #canvas-container > :not(canvas) { visibility:hidden!important }'
        });
        await page.locator('#canvas-container canvas').screenshot({
            scale: 'css',
            path: `public/previews/${mission}.png`
        });
    }
} finally {
    await browser.close();
}
