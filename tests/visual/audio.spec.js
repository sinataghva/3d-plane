import { test, expect } from '@playwright/test';
test.setTimeout(90000);

test('distant bomb audio uses bounded voices and respects pause/reset', async ({
    page
}) => {
    await page.route('**/bomb-audio-harness', (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: '<button>Start audio</button>'
        })
    );
    await page.goto('/bomb-audio-harness');
    await page.evaluate(async () => {
        window.sources = [];
        window.mixTargets = [];
        const target = AudioParam.prototype.setTargetAtTime;
        AudioParam.prototype.setTargetAtTime = function (...args) {
            window.mixTargets.push(args[0]);
            return target.apply(this, args);
        };
        const original = AudioContext.prototype.createBufferSource;
        AudioContext.prototype.createBufferSource = function () {
            const source = original.call(this);
            window.sources.push(source);
            return source;
        };
        const { createFlightAudio } =
            await import('/3d-plane/src/audio/audio.js');
        const { createPlaneState } =
            await import('/3d-plane/src/flight/physics.js');
        window.sound = createFlightAudio();
        window.state = createPlaneState('phantom');
        window.state.enginePower = 1;
    });
    await page.getByRole('button').click();
    const result = await page.evaluate(async () => {
        const count = () => window.sources.filter((s) => !s.loop).length;
        const sound = window.sound;
        sound.update(window.state, { space: false }, false, false);
        const normalEngine = window.mixTargets.includes(0.4);
        sound.bombImpact('ground', 6000);
        const outside = count();
        sound.bombImpact('ground', 3000);
        const distant = count();
        window.mixTargets.length = 0;
        sound.update(window.state, { space: false }, false, false);
        const duckedEngine = window.mixTargets.some(
            (value) => Math.abs(value - 0.072) < 1e-6
        );
        for (let i = 0; i < 10; i++) sound.bombImpact('ground', 100);
        const limited = count();
        sound.update(window.state, { space: false }, true, false);
        sound.bombImpact('ground', 100);
        const paused = count();
        sound.reset();
        sound.update(window.state, { space: false }, false, false);
        sound.bombImpact('water', 3000);
        const resumed = count();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        window.mixTargets.length = 0;
        sound.update(window.state, { space: false }, false, false);
        const restoredEngine = window.mixTargets.includes(0.4);
        sound.dispose();
        return {
            outside,
            distant,
            limited,
            paused,
            resumed,
            normalEngine,
            duckedEngine,
            restoredEngine
        };
    });
    expect(result).toEqual({
        outside: 0,
        distant: 1,
        limited: 4,
        paused: 4,
        resumed: 5,
        normalEngine: true,
        duckedEngine: true,
        restoredEngine: true
    });
});

for (const mission of ['luxeuil', 'tehran'])
    for (const mobile of [false, true]) {
        test(`${mission} audio playback and settings ${mobile ? 'mobile' : 'desktop'}`, async ({
            browser
        }, info) => {
            const context = await browser.newContext({
                viewport: mobile
                    ? { width: 852, height: 393 }
                    : { width: 1280, height: 720 },
                isMobile: mobile,
                hasTouch: mobile
            });
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.addInitScript(() => {
                window.audioProbes = [];
                const connect = AudioNode.prototype.connect;
                AudioNode.prototype.connect = function (...args) {
                    if (args[0] instanceof AudioDestinationNode) {
                        const analyser = this.context.createAnalyser();
                        analyser.fftSize = 2048;
                        connect.call(this, analyser);
                        window.audioProbes.push({
                            analyser,
                            context: this.context
                        });
                    }
                    return connect.apply(this, args);
                };
            });
            await page.goto(`/3d-plane/?mission=${mission}`);
            await expect(page.locator('#settings-button')).toBeVisible({
                timeout: 45000
            });
            // A trusted gesture unlocks the real audio context.
            await page.locator('#settings-button').click();
            await page
                .getByRole('button', { name: 'Systems', exact: true })
                .click();
            await expect(page.locator('#audio-volume')).toHaveValue('55');
            await page.locator('#audio-volume').scrollIntoViewIfNeeded();
            await page.screenshot({
                path: info.outputPath('audio-settings.png')
            });
            await page.locator('#close-settings').click();
            const rms = () =>
                page.evaluate(() => {
                    const probe = window.audioProbes[0];
                    if (!probe) return 0;
                    const samples = new Float32Array(2048);
                    probe.analyser.getFloatTimeDomainData(samples);
                    return Math.sqrt(
                        samples.reduce((s, n) => s + n * n, 0) / samples.length
                    );
                });
            await expect.poll(rms).toBeGreaterThan(0.001);
            await page.locator('#settings-button').click();
            await page
                .getByRole('button', { name: 'Systems', exact: true })
                .click();
            await expect.poll(rms).toBeLessThan(0.0001);
            await page.locator('#audio-muted').check();
            await page.locator('#audio-volume').fill('30');
            await page.locator('#close-settings').click();
            await expect.poll(rms).toBeLessThan(0.0001);
            await page.reload();
            await page.locator('#settings-button').click();
            await page
                .getByRole('button', { name: 'Systems', exact: true })
                .click();
            await expect(page.locator('#audio-muted')).toBeChecked();
            await expect(page.locator('#audio-volume')).toHaveValue('30');
            // Decode every bundled file, including the other mission's engine.
            const samples = await page.evaluate(async () => {
                const ctx = new OfflineAudioContext(1, 1, 44100);
                return Promise.all(
                    ['propeller.wav', 'jet.wav', 'gunfire.wav'].map(
                        async (name) => {
                            const response = await fetch(
                                `/3d-plane/audio/${name}`
                            );
                            const buffer = await ctx.decodeAudioData(
                                await response.arrayBuffer()
                            );
                            return {
                                name,
                                duration: buffer.duration,
                                peak: buffer
                                    .getChannelData(0)
                                    .reduce(
                                        (m, v) => Math.max(m, Math.abs(v)),
                                        0
                                    )
                            };
                        }
                    )
                );
            });
            for (const sample of samples) {
                expect(sample.duration).toBeGreaterThan(0.1);
                expect(sample.peak).toBeGreaterThan(0.1);
            }
            expect(errors).toEqual([]);
            await context.close();
        });
    }

for (const aircraft of ['mirage', 'phantom', 'cessna'])
    test(`${aircraft} effect voices respect weapons and dispose cleanly`, async ({
        page
    }) => {
        await page.route('**/audio-harness', (route) =>
            route.fulfill({
                contentType: 'text/html',
                body: '<button>Start audio</button>'
            })
        );
        await page.goto('/audio-harness');
        await page.evaluate(async () => {
            window.sources = [];
            const original = AudioContext.prototype.createBufferSource;
            AudioContext.prototype.createBufferSource = function () {
                const source = original.call(this);
                window.sources.push(source);
                return source;
            };
            const { createFlightAudio } =
                await import('/3d-plane/src/audio/audio.js');
            const { createPlaneState } =
                await import('/3d-plane/src/flight/physics.js');
            window.sound = createFlightAudio();
            window.state = createPlaneState();
            window.state.aircraft = 'mirage';
        });
        await page.getByRole('button').click();
        await expect
            .poll(() =>
                page.evaluate(() => window.sources.filter((s) => s.loop).length)
            )
            .toBe(6);
        await page.evaluate((aircraft) => {
            window.state.aircraft = aircraft;
        }, aircraft);
        const result = await page.evaluate(async () => {
            const sound = window.sound;
            const state = window.state;
            sound.update(state, { space: false }, false, false);
            const count = () => window.sources.filter((s) => !s.loop).length;
            sound.touchdown(2);
            const touchdown = count();
            sound.update(state, { space: true }, false, false);
            const cannon = count();
            sound.update(state, { space: true }, true, false);
            sound.touchdown(2);
            const paused = count();
            sound.update(state, { space: false }, false, false);
            sound.update(
                { ...state, isCrashed: true },
                { space: true },
                false,
                false
            );
            const crashed = count();
            sound.dispose();
            await new Promise((r) => setTimeout(r, 100));
            return {
                touchdown,
                cannon,
                paused,
                crashed,
                context: window.sources[0].context.state
            };
        });
        expect(result).toEqual({
            touchdown: 1,
            cannon: aircraft === 'mirage' ? 2 : 1,
            paused: aircraft === 'mirage' ? 2 : 1,
            crashed: aircraft === 'mirage' ? 2 : 1,
            context: 'closed'
        });
    });

test('foreground effects remain audible at full engine power without clipping', async ({
    page
}) => {
    await page.route('**/audio-harness', (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: '<button>Start</button>'
        })
    );
    await page.goto('/audio-harness');
    await page.evaluate(async () => {
        localStorage.setItem(
            'flight-audio',
            JSON.stringify({ volume: 1, muted: false })
        );
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (...args) {
            if (args[0] instanceof AudioDestinationNode) {
                window.meter = this.context.createAnalyser();
                connect.call(this, window.meter);
            }
            return connect.apply(this, args);
        };
        const { createFlightAudio } =
            await import('/3d-plane/src/audio/audio.js');
        const { createPlaneState } =
            await import('/3d-plane/src/flight/physics.js');
        window.sound = createFlightAudio();
        window.state = createPlaneState();
        window.state.thrust = 1;
        window.state.enginePower = 1;
    });
    const loaded = page.waitForResponse('**/audio/gunfire.wav');
    await page.getByRole('button').click();
    await loaded;
    const readings = await page.evaluate(async () => {
        const readings = [];
        for (const aircraft of ['cessna', 'mirage']) {
            window.state.aircraft = aircraft;
            for (const effect of ['engine', 'gun', 'gear']) {
                let peak = 0,
                    energy = 0,
                    count = 0;
                for (let frame = 0; frame < 60; frame++) {
                    if (effect === 'gear')
                        window.state.gearExtension = 1 - frame / 60;
                    window.sound.update(
                        window.state,
                        { space: effect === 'gun' },
                        false,
                        false
                    );
                    await new Promise((r) => setTimeout(r, 16));
                    if (frame < 20) continue;
                    const data = new Float32Array(2048);
                    window.meter.getFloatTimeDomainData(data);
                    for (const value of data) {
                        peak = Math.max(peak, Math.abs(value));
                        energy += value * value;
                        count++;
                    }
                }
                readings.push({
                    aircraft,
                    effect,
                    peak,
                    rms: Math.sqrt(energy / count)
                });
            }
        }
        window.sound.dispose();
        return readings;
    });
    for (const reading of readings) {
        expect(reading.peak).toBeLessThan(0.99);
        expect(reading.rms).toBeGreaterThan(0.005);
    }
    for (const aircraft of ['cessna', 'mirage']) {
        const engine = readings.find(
            (r) => r.aircraft === aircraft && r.effect === 'engine'
        );
        const gun = readings.find(
            (r) => r.aircraft === aircraft && r.effect === 'gun'
        );
        // Firing ducks the engine to 40%; require the combined signal to be
        // at least twice that background level, rather than louder than an unducked engine.
        expect(gun.rms).toBeGreaterThan(engine.rms * 0.8);
    }
});

test('music is opt-in, saves independent levels and returns to engine audio if unavailable', async ({
    page
}) => {
    const clips = [];
    await page.route('**/*.mp3', (route) => {
        clips.push(route.request().url());
        return route.fulfill({ status: 404 });
    });
    await page.goto('/3d-plane/?mission=luxeuil');
    const systems = async () => {
        await page.locator('#settings-button').click();
        await page
            .getByRole('button', { name: 'Systems', exact: true })
            .click();
    };
    await systems();
    await expect(page.locator('#audio-music')).not.toBeChecked();
    expect(clips).toHaveLength(0);
    await page.locator('#audio-music').check();
    await page.locator('#audio-musicLevel').fill('69');
    await page.locator('#audio-engineLevel').fill('52');
    await page.locator('#close-settings').click();
    await expect.poll(() => clips.length).toBe(3);
    expect(
        clips.every((url) => url.includes('/3d-plane/audio/music/mirage'))
    ).toBe(true);
    await page.reload();
    await systems();
    await expect(page.locator('#audio-music')).toBeChecked();
    await expect(page.locator('#audio-musicLevel')).toHaveValue('69');
    await expect(page.locator('#audio-engineLevel')).toHaveValue('52');
    await expect(page.locator('#audio-volume')).toHaveValue('55');
});

test('the three Overdrive parts share a clock and pause with the simulator', async ({
    page
}) => {
    await page.addInitScript(() => {
        localStorage.setItem(
            'flight-audio',
            JSON.stringify({ music: true, engineLevel: 0 })
        );
        window.musicStarts = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
            if (this.buffer.duration > 80)
                window.musicStarts.push({ args, loop: this.loop });
            return start.apply(this, args);
        };
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (...args) {
            if (this instanceof DynamicsCompressorNode) {
                window.musicMeter = this.context.createAnalyser();
                connect.call(args[0], window.musicMeter);
            }
            return connect.apply(this, args);
        };
    });
    await page.goto('/3d-plane/?mission=luxeuil');
    await expect(page.locator('#settings-button')).toBeVisible({
        timeout: 45000
    });
    await page.keyboard.press('Shift');
    const peak = () =>
        page.evaluate(() => {
            const data = new Float32Array(2048);
            window.musicMeter?.getFloatTimeDomainData(data);
            return Math.max(...data);
        });
    await expect
        .poll(() => page.evaluate(() => window.musicStarts.length), {
            timeout: 15000
        })
        .toBeGreaterThanOrEqual(3);
    await expect.poll(peak).toBeGreaterThan(0.005);
    await page.locator('#settings-button').click();
    await expect.poll(peak).toBeLessThan(0.0001);
    const starts = await page.evaluate(() => window.musicStarts.slice(0, 3));
    expect(starts).toHaveLength(3);
    for (const entry of starts) {
        expect(entry.loop).toBe(false);
        expect(entry.args).toEqual(starts[0].args);
        expect(entry.args[2]).toBeLessThan(2);
    }
    await page.locator('#close-settings').click();
    await expect.poll(peak).toBeGreaterThan(0.005);
});
