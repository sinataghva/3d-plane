import { test, expect } from '@playwright/test';

for (const [region, teamSize] of [
    ['tehran', 6],
    ['paris', 8]
]) {
    test(`${region} wingmen, handoff and crash audio`, async ({ page }) => {
        test.setTimeout(90000);
        await page.addInitScript(() => {
            window.teamVolumes = [];
            window.atlasEngines = [];
            const atlasGains = new WeakSet();
            window.teamLoops = [];
            window.crashSources = [];
            const connect = AudioNode.prototype.connect;
            AudioNode.prototype.connect = function (...args) {
                if (
                    this instanceof AudioBufferSourceNode &&
                    this.loop &&
                    this.buffer.duration === 6
                ) {
                    atlasGains.add(args[0]);
                    window.atlasEngines.push({
                        source: this,
                        gain: args[0].gain
                    });
                }
                if (
                    args[0] instanceof StereoPannerNode &&
                    !atlasGains.has(this)
                )
                    window.teamVolumes.push(this.gain);
                if (this instanceof DynamicsCompressorNode) {
                    window.output = this.context.createAnalyser();
                    connect.call(args[0], window.output);
                }
                return connect.apply(this, args);
            };
            const start = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function (...args) {
                // Nearby aircraft start at staggered offsets in the shared loop.
                if (this.loop && this.buffer.duration === 5 && args[1] > 0)
                    window.teamLoops.push({ source: this, offset: args[1] });
                if (
                    !this.loop &&
                    Math.abs(this.buffer.duration - 1.4) < 0.001
                ) {
                    window.crashSources.push(this);
                    setTimeout(() => {
                        const samples = new Float32Array(2048);
                        window.output.getFloatTimeDomainData(samples);
                        window.crashTailPeak = Math.max(
                            ...samples.map(Math.abs)
                        );
                    }, 350);
                }
                return start.apply(this, args);
            };
        });
        await page.setViewportSize({ width: 720, height: 480 });
        const sample = region === 'tehran' ? 'f5' : 'alpha-jet';
        const teamSample = page.waitForResponse((resp) =>
            resp.url().endsWith('/audio/' + sample + '.wav')
        );
        await page.goto(`/3d-plane/?mission=${region}`);
        await page.locator('#golden-crown-fly').click({ timeout: 45000 });
        expect((await teamSample).ok()).toBe(true);
        const audible = () =>
            page.evaluate(
                () => window.teamVolumes.filter((g) => g.value > 0.015).length
            );
        // All wingmen are close at handoff. The lead has its own engine mix.
        await expect.poll(audible).toBeGreaterThanOrEqual(teamSize - 1);
        const readPitches = () =>
            page.evaluate(() =>
                window.teamLoops.map(({ source }) => source.playbackRate.value)
            );
        const pitches = await readPitches();
        expect(new Set(pitches).size).toBeGreaterThanOrEqual(teamSize - 1);
        await expect
            .poll(async () => {
                const next = await readPitches();
                return next.filter(
                    (rate, i) => Math.abs(rate - pitches[i]) > 0.001
                ).length;
            })
            .toBeGreaterThanOrEqual(2);
        await page.evaluate(() => {
            const { display } = window.goldenCrownTest || window.patrouilleTest;
            window.formationRoot = display.root;
            window.originalY = display.root.position.y;
        });
        if (region === 'paris') {
            await page.getByRole('button', { name: 'Fly A400M Atlas' }).click();
            await expect
                .poll(() =>
                    page.evaluate(
                        () =>
                            window.atlasEngines.filter(
                                ({ gain }) => gain.value > 0.06
                            ).length
                    )
                )
                .toBe(4);
        }
        await page.locator('#golden-crown-return').click();
        await page.evaluate(() => {
            window.formationRoot.position.y += 10000;
        });
        // The wingmen are now out of range; the Atlas follows its own circuit.
        await expect.poll(audible).toBe(0);
        if (region === 'paris') {
            await page.evaluate(() => {
                const { display, planeState } = window.patrouilleTest;
                const atlas =
                    display.root.parent.getObjectByName('Airbus A400M Atlas');
                Object.assign(planeState.position, atlas.position);
                planeState.position.y += 150;
            });
            await expect
                .poll(() =>
                    page.evaluate(
                        () =>
                            window.atlasEngines.filter(
                                ({ gain }) => gain.value > 0.06
                            ).length
                    )
                )
                .toBe(4);
            const pitches = () =>
                page.evaluate(() =>
                    window.atlasEngines.map(
                        ({ source }) => source.playbackRate.value
                    )
                );
            const before = await pitches();
            expect(new Set(before).size).toBe(4);
            await expect
                .poll(async () => {
                    const current = await pitches();
                    const changes = current.map(
                        (pitch, i) => pitch / before[i]
                    );
                    return Math.max(...changes) - Math.min(...changes);
                })
                .toBeGreaterThan(0.0001);
        }
        await page.evaluate(() => {
            window.formationRoot.position.y = window.originalY;
            const { planeState } =
                window.goldenCrownTest || window.patrouilleTest;
            planeState.isCrashed = true;
        });
        await expect(page.locator('#crash-overlay')).toBeVisible();
        await expect
            .poll(() => page.evaluate(() => window.crashSources.length))
            .toBe(1);
        await expect
            .poll(() => page.evaluate(() => window.crashTailPeak ?? 0))
            .toBeGreaterThan(0.004);
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => window.crashSources.length)).toBe(1);
        await expect.poll(audible).toBe(0);
    });
}
