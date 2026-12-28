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
        await page.route(`**/cities/*/${region}/region.gz`, async (route) => {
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

async function monitorScore(page) {
    await page.addInitScript(() => {
        const labels = new WeakMap();
        const bytes = Response.prototype.arrayBuffer;
        Response.prototype.arrayBuffer = async function () {
            const data = await bytes.call(this);
            labels.set(data, this.url.split('/').pop());
            return data;
        };
        const decode = AudioContext.prototype.decodeAudioData;
        AudioContext.prototype.decodeAudioData = async function (data) {
            const result = await decode.call(this, data);
            labels.set(result, labels.get(data));
            return result;
        };
        const play = AudioBufferSourceNode.prototype.start;
        window.bars = [];
        AudioBufferSourceNode.prototype.start = function (
            time,
            offset,
            duration
        ) {
            const name = labels.get(this.buffer);
            if (name?.endsWith('.mp3')) {
                window.bars.push({
                    name,
                    end: time + duration,
                    from: offset + duration,
                    menu: !!document.querySelector('#mission-select'),
                    loading: !!document.querySelector('.flight-loading'),
                    clock: this.context
                });
            }
            return play.apply(this, arguments);
        };
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (...args) {
            if (
                !window.scoreGain &&
                this instanceof GainNode &&
                args[0] instanceof DynamicsCompressorNode
            )
                window.scoreGain = this.gain;
            if (this instanceof DynamicsCompressorNode) {
                window.meter = this.context.createAnalyser();
                connect.call(args[0], window.meter);
            }
            return connect.apply(this, args);
        };
    });
}

test('music crossfades to the latest selection and keeps the same bar clock through Play', async ({
    page
}) => {
    test.setTimeout(80000);
    await monitorScore(page);
    const music = [];
    page.on('request', (r) => {
        if (r.url().endsWith('.mp3')) music.push(r.url().split('/').pop());
    });
    const peak = () =>
        page.evaluate(() => {
            const data = new Float32Array(2048);
            window.meter?.getFloatTimeDomainData(data);
            return Math.max(...data);
        });
    let release;
    const gate = new Promise((resolve) => {
        release = resolve;
    });
    await page.route('**/cities/*/paris/region.gz', async (route) => {
        await gate;
        await route.continue().catch(() => {});
    });
    try {
        await page.goto('/3d-plane/');
        const toggle = page.locator('#menu-music');
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        expect(music).toHaveLength(0);
        await toggle.click();
        await expect.poll(peak).toBeGreaterThan(0.005);
        await page.locator('#menu-mute').click();
        await expect.poll(peak).toBeLessThan(0.0001);
        await page.locator('#menu-mute').click();
        await expect.poll(peak).toBeGreaterThan(0.005);
        await page.route('**/mirage*.mp3', async (route) => {
            await gate;
            await route.continue().catch(() => {});
        });
        await page.locator('[data-mission=luxeuil]').click();
        await expect.poll(() => music.includes('mirage.mp3')).toBe(true);
        await expect.poll(peak).toBeGreaterThan(0.005);
        await page.locator('[data-mission=paris]').click();
        await expect
            .poll(() => page.evaluate(() => window.bars.at(-1)?.name))
            .toBe('rafale.mp3');
        await page.locator('#fly-button').click();
        await expect(page.locator('.flight-loading')).toBeVisible();
        await expect
            .poll(() => page.evaluate(() => window.bars.some((b) => b.loading)))
            .toBe(true);
        await expect.poll(peak).toBeGreaterThan(0.005);
    } finally {
        release();
    }
    await expect(page.locator('#scenery-loading')).toHaveCount(0, {
        timeout: 45000
    });
    await expect
        .poll(
            () =>
                page.evaluate(() =>
                    window.bars.some((b) => !b.loading && !b.menu)
                ),
            { timeout: 12000 }
        )
        .toBe(true);
    const result = await page.evaluate(() => {
        const first = window.bars[0];
        return {
            sameClock: window.bars.every((b) => b.clock === first.clock),
            bars: window.bars.map(({ name, menu, end, from }) => ({
                name,
                menu,
                end,
                from
            }))
        };
    });
    expect(result.sameClock).toBe(true);
    expect(music.filter((name) => name === 'rafale.mp3')).toHaveLength(1);
    expect(result.bars.some((b) => b.name.startsWith('mirage'))).toBe(false);
    const paris = result.bars.filter((b) => b.name === 'rafale.mp3');
    expect(paris[0].menu).toBe(true);
    for (let i = 1; i < paris.length; i++) {
        expect(paris[i].end - paris[i - 1].end).toBeCloseTo(2, 4);
    }
    expect(paris[1].from - paris[0].from).toBeCloseTo(2, 4);
    await expect.poll(peak).toBeGreaterThan(0.005);
});

test('a saved music preference waits for a gesture and follows touch selection', async ({
    browser
}) => {
    const page = await browser.newPage({
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true
    });
    try {
        const requests = [];
        page.on('request', (r) => {
            if (r.url().endsWith('.mp3'))
                requests.push(r.url().split('/').pop());
        });
        await page.goto('/3d-plane/');
        await page.locator('#menu-music').tap();
        await expect.poll(() => requests.length).toBe(1);
        await page.reload();
        await expect(page.locator('#menu-music')).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(requests).toEqual(['cessna.mp3']);
        await page.locator('[data-mission=paris]').tap();
        await expect.poll(() => requests).toEqual(['cessna.mp3', 'rafale.mp3']);
        await page.locator('#menu-music').tap();
        await expect(page.locator('#menu-music')).toHaveAttribute(
            'aria-pressed',
            'false'
        );
        await page.locator('[data-mission=luxeuil]').tap();
        expect(requests).toHaveLength(2);
    } finally {
        await page.close();
    }
});

for (const [region, aircraft, bar] of [
    ['tehran', ['phantom', 'golden-crown', 'phantom'], 1.875],
    ['paris', ['rafale', 'alpha-jet', 'atlas', 'rafale'], 2]
]) {
    test(`${region} keeps the default theme through loading and overlaps each aircraft by one bar`, async ({
        page
    }) => {
        test.setTimeout(80000);
        await page.addInitScript(() => {
            localStorage.setItem(
                'flight-audio',
                JSON.stringify({ music: true })
            );
            window.fades = [];
            const ramp = AudioParam.prototype.linearRampToValueAtTime;
            AudioParam.prototype.linearRampToValueAtTime = function (
                value,
                at
            ) {
                if (value === 0.707) window.fades.push({ at, gain: this });
                else {
                    const fade = window.fades.find(
                        (f) => f.gain === this && !f.end
                    );
                    if (fade) Object.assign(fade, { end: at, value });
                }
                return ramp.call(this, value, at);
            };
        });
        // A review build must load the same scores as a deployed flight.
        const music = [];
        const tracks = aircraft.map((id) => `/3d-plane/audio/music/${id}.mp3`);
        page.on('request', (r) => {
            const path = new URL(r.url()).pathname;
            if (path.endsWith('.mp3') && !path.endsWith('/opposed-roll.mp3'))
                music.push(path);
        });
        await page.goto('/3d-plane/');
        await page.locator(`[data-mission="${region}"]`).click();
        await expect.poll(() => music).toEqual([tracks[0]]);
        await page.locator('#fly-button').click();
        await expect(page.locator('#scenery-loading')).toHaveCount(0, {
            timeout: 45000
        });
        expect(music).toEqual([tracks[0]]);
        for (let i = 1; i < aircraft.length; i++) {
            await page.keyboard.press('f');
            await page.waitForFunction((n) => window.fades.length >= n, i * 2);
            expect(music).toEqual(tracks.slice(0, i + 1));
            const pair = await page.evaluate(() =>
                window.fades.slice(-2).map(({ at, end, value }) => ({
                    at,
                    end,
                    value
                }))
            );
            expect(pair.map((f) => f.value)).toEqual([0, 1]);
            expect(pair[0].at).toBe(pair[1].at);
            for (const fade of pair)
                expect(fade.end - fade.at).toBeCloseTo(bar / 2, 5);
        }
    });
}

test('Al Dhafra keeps one score from preview to flight and ducks under French calls and cockpit lock tones', async ({
    page
}) => {
    test.setTimeout(90000);
    await monitorScore(page);
    const music = [];
    page.on('request', (r) => {
        if (r.url().includes('/audio/music/'))
            music.push(r.url().split('/').pop());
    });
    const theme = 'al-dhafra.mp3';
    await page.goto('/3d-plane/');
    await page.locator('[data-mission=al-dhafra]').click();
    expect(music).toEqual([]);
    await page.locator('#menu-mute').click();
    await page.locator('#menu-music').click();
    expect(music).toEqual([]);
    await page.locator('#menu-mute').click();
    await expect
        .poll(() => page.evaluate(() => window.bars.at(-1)?.name))
        .toBe(theme);
    await page.locator('#fly-button').click();
    await expect(page.locator('#gulf-range')).toBeVisible({ timeout: 50000 });
    const gain = () => page.evaluate(() => window.scoreGain.value);
    await expect.poll(gain, { timeout: 14000 }).toBeCloseTo(0.2, 2);
    await expect
        .poll(
            () =>
                page.evaluate(() =>
                    window.bars.some((b) => !b.menu && !b.loading)
                ),
            { timeout: 12000 }
        )
        .toBe(true);
    const bars = await page.evaluate(() =>
        window.bars.map(({ clock, end, from, name }) => ({
            same: clock === window.bars[0].clock,
            end,
            from,
            name
        }))
    );
    for (const [i, bar] of bars.entries()) {
        expect(bar.name).toBe(theme);
        expect(bar.same).toBe(true);
        expect(bar.from).toBeCloseTo(0.16 + 2 * (1 + (i % 48)), 4);
        expect(bar.end).toBeCloseTo(bars[0].end + 2 * i, 4);
    }
    await page.keyboard.press('v');
    await expect(page.locator('#cockpit-overlay')).toHaveAttribute(
        'data-interior',
        'rafale',
        { timeout: 15000 }
    );
    await page.keyboard.press('Space');
    await expect.poll(gain, { timeout: 15000 }).toBeCloseTo(0.32, 2);
    await page.keyboard.press('Escape');
    await expect.poll(gain, { timeout: 15000 }).toBeCloseTo(0.8, 2);
    expect(music).toEqual([theme]);
});
