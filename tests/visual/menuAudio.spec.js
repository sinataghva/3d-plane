import { expect, test } from '@playwright/test';

for (const [region, cue, muted] of [
    ['saint-cyr', 'propeller-rev', false],
    ['paris', 'jet-roar', false],
    ['luxeuil', 'jet-roar', false],
    ['tehran', 'jet-roar', false],
    ['saint-cyr', 'propeller-rev', true]
]) {
    test(`Play cues ${region} during loading with sound ${muted ? 'off' : 'on'}`, async ({
        page
    }) => {
        await page.addInitScript(() => {
            window.cues = [];
            // Identify actual, decoded one-shot buffers as they start playing.
            const urls = new WeakMap();
            const decoded = new WeakMap();
            const read = Response.prototype.arrayBuffer;
            Response.prototype.arrayBuffer = async function () {
                const bytes = await read.call(this);
                urls.set(bytes, this.url);
                return bytes;
            };
            const decode = AudioContext.prototype.decodeAudioData;
            AudioContext.prototype.decodeAudioData = async function (bytes) {
                const buffer = await decode.call(this, bytes);
                decoded.set(buffer, urls.get(bytes));
                return buffer;
            };
            const start = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function (...args) {
                if (!this.loop && decoded.get(this.buffer))
                    window.cues.push(decoded.get(this.buffer).split('/').pop());
                return start.apply(this, args);
            };
        });
        // Keep the real loading screen up during the assertion.
        let release;
        const gate = new Promise((done) => {
            release = done;
        });
        await page.route(`**/data/${region}/map.json`, async (route) => {
            await gate;
            await route.continue().catch(() => {});
        });
        try {
            await page.goto('/3d-plane/');
            const hasSfx = (file) =>
                page.evaluate(
                    (file) => window.cues.includes(file + '.wav'),
                    file
                );
            if (muted) await page.locator('#menu-mute').click();
            if (region !== 'saint-cyr') {
                const card = page.locator(`[data-mission="${region}"]`);
                await card.click();
                await expect(card).toHaveAttribute('aria-pressed', 'true');
                await expect.poll(() => hasSfx('switch-click')).toBe(true);
                await page.locator('[data-mission="saint-cyr"]').hover();
                await expect.poll(() => hasSfx('hover-tick')).toBe(true);
                await expect(card).toHaveAttribute('aria-pressed', 'true');
            }
            await page.locator('#fly-button').click();
            await expect(page.locator('.flight-loading')).toBeVisible();
            if (muted) {
                await page.waitForTimeout(700);
                expect(await hasSfx(cue)).toBe(false);
            } else {
                await expect.poll(() => hasSfx(cue)).toBe(true);
            }
        } finally {
            release();
        }
    });
}
