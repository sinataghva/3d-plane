import { test, expect } from '@playwright/test';
import { enableTouch } from './quality.js';

for (const touch of [false, true]) {
    const view = touch ? 'chase' : 'cockpit';
    test.describe('MICA from ' + view, () => {
        if (touch)
            test.use({
                isMobile: true,
                hasTouch: true,
                viewport: { width: 844, height: 390 }
            });
        test('hold, release, rejoin and watch the wreck fall before returning to the Rafale', async ({
            page
        }, info) => {
            test.setTimeout(90000);
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            if (touch) await enableTouch(page);
            await page.goto(
                '/3d-plane/?mission=al-dhafra&automation=1&intercept=homing&seed=2026&time=day&weather=clear'
            );
            await page.waitForFunction(
                () =>
                    window.planeAutomation &&
                    window.gulfGame &&
                    !document.querySelector('#scenery-loading'),
                null,
                { timeout: 60000 }
            );
            await page.addStyleTag({
                content: '.automation-status { display: none }'
            });
            const follow = page.locator('#gulf-follow');
            const cockpit = page.locator('#cockpit-overlay');
            const action = page.locator('#gulf-action');
            const fire = () =>
                touch ? action.tap() : page.keyboard.press('Space');
            const capture = (name) =>
                page.screenshot({ path: info.outputPath(name + '.jpg') });
            const step = (seconds) =>
                page.evaluate(async (seconds) => {
                    await window.planeAutomation.stepAsync({ seconds });
                    await new Promise(requestAnimationFrame);
                }, seconds);
            const input = touch && (await page.context().newCDPSession(page));
            async function hold() {
                if (touch) {
                    const { x, y, width, height } = await follow.boundingBox();
                    await input.send('Input.dispatchTouchEvent', {
                        type: 'touchStart',
                        touchPoints: [{ x: x + width / 2, y: y + height / 2 }]
                    });
                } else await page.keyboard.down('u');
                await page.waitForFunction(
                    () =>
                        window.gulfGame.stats().following &&
                        window.departureTest.camera.userData.flightMode ===
                            'follow'
                );
                await expect(cockpit).toBeHidden();
            }
            async function release() {
                if (touch)
                    await input.send('Input.dispatchTouchEvent', {
                        type: 'touchEnd',
                        touchPoints: []
                    });
                else await page.keyboard.up('u');
            }
            async function restored() {
                await page.waitForFunction((mode) => {
                    const { camera } = window.departureTest;
                    const { plane } = window.planeAutomation.getState();
                    return (
                        !window.gulfGame.stats().following &&
                        camera.userData.flightMode === mode &&
                        camera.position.distanceTo(plane.position) < 60
                    );
                }, view);
                if (!touch)
                    await expect(cockpit).toHaveAttribute(
                        'data-interior',
                        'rafale'
                    );
            }

            await expect(follow).toBeHidden();
            if (!touch) {
                await page.keyboard.press('v');
                await expect(cockpit).toHaveAttribute(
                    'data-interior',
                    'rafale',
                    { timeout: 15000 }
                );
            }
            await step(0.1);
            await fire();
            await step(0.55);
            await expect(action).toContainText('Launch');
            await fire();
            await step(0.2);
            await expect(follow).toBeInViewport({ ratio: 1 });
            await hold();
            await step(1.5);
            // Check the rendered camera and visible store, not only HUD state.
            const flight = await page.evaluate(() => {
                const { camera } = window.departureTest;
                const { state, actors } = window.gulfGame.stats();
                const { plane } = window.planeAutomation.getState();
                return {
                    shots: actors.shots,
                    missile: camera.position.distanceTo(state.shots[0]),
                    plane: camera.position.distanceTo(plane.position)
                };
            });
            expect(flight.shots).toBe(1);
            expect(flight.missile).toBeLessThan(80);
            expect(flight.plane).toBeGreaterThan(1000);
            await capture('follow');
            await release();
            await restored();
            await hold();
            await step(1.2);
            const impact = await page.evaluate(() => {
                const { camera } = window.departureTest;
                const { state, actors, following } = window.gulfGame.stats();
                const hit = state.events.find((e) => e.kind === 'kill');
                return {
                    following,
                    score: state.score,
                    bursts: actors.bursts,
                    wrecks: actors.wrecks,
                    height: state.wrecks[0]?.y,
                    distance: camera.position.distanceTo(hit)
                };
            });
            expect(impact).toMatchObject({
                following: true,
                score: 1,
                bursts: 1,
                wrecks: 1
            });
            expect(impact.distance).toBeLessThan(150);
            await capture('impact');
            // Surface height varies with the rehearsal location. Stop on
            // contact so a long drop cannot skip the short splash hold.
            for (let i = 0; i < 40; i++) {
                await step(0.25);
                if (
                    await page.evaluate(
                        () =>
                            window.gulfGame.stats().state.wrecks[0]?.landed >= 0
                    )
                )
                    break;
            }
            const contact = await page.evaluate(() => {
                const { camera } = window.departureTest;
                const { following, state, actors } = window.gulfGame.stats();
                const [wreck] = state.wrecks;
                return {
                    following,
                    landed: wreck.landed,
                    height: wreck.y,
                    clearance: camera.position.y - wreck.y,
                    wrecks: actors.wrecks,
                    score: state.score,
                    impacts: state.impacts
                };
            });
            expect(contact).toMatchObject({
                following: true,
                wrecks: 0,
                score: 1,
                impacts: 0
            });
            expect(contact.landed).toBeGreaterThanOrEqual(0);
            expect(contact.height).toBeLessThan(impact.height);
            expect(contact.clearance).toBeGreaterThan(3);
            await capture('contact');
            await step(1.4);
            await restored();
            await expect(follow).toBeHidden();
            await release();
            await capture('return');
            expect(errors).toEqual([]);
        });
    });
}
