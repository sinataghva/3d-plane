import { test, expect } from '@playwright/test';

// Independent expectations. A manifest edit must not change this matrix implicitly.
const assignments = [
    ['saint-cyr', ['cessna']],
    ['saint-cyr&coverage=shared', ['cessna']],
    ['luxeuil', ['mirage']],
    ['tehran', ['phantom', 'golden-crown']],
    ['paris', ['rafale', 'alpha-jet', 'atlas']]
];
const cockpit = { cessna: 'robin', 'golden-crown': 'f5', 'alpha-jet': 'alpha' };

for (const mobile of [false, true]) {
    test.describe(mobile ? 'touch' : 'keyboard', () => {
        test.use({
            viewport: mobile
                ? { width: 844, height: 390 }
                : { width: 1440, height: 840 },
            hasTouch: mobile,
            isMobile: mobile,
            deviceScaleFactor: 1
        });
        for (const [mission, cycle] of assignments) {
            test(`WebGPU ${mission} preserves assigned aircraft and cockpit bindings`, async ({
                page
            }, info) => {
                test.setTimeout(90000);
                const errors = [],
                    interiors = [];
                page.on('pageerror', (e) => errors.push(e.message));
                page.on('console', (m) => {
                    if (
                        /Cockpit unavailable|validation error|invalid command buffer/i.test(
                            m.text()
                        )
                    )
                        errors.push(m.text());
                });
                page.on('response', (r) => {
                    if (r.url().includes('/cockpits/') && r.ok())
                        interiors.push(r.url().split('/').pop());
                });
                const quality = mobile ? 'standard' : 'high';
                await page.goto(
                    `/3d-plane/?mission=${mission}&renderer=webgpu&quality=${quality}&automation=1&time=day&weather=scattered`
                );
                await page.waitForFunction(
                    () =>
                        window.planeAutomation &&
                        !document.querySelector('#scenery-loading'),
                    null,
                    { timeout: 60000 }
                );
                test.skip(
                    (await page
                        .locator('canvas[data-backend]')
                        .getAttribute('data-backend')) !== 'webgpu',
                    'Requires WebGPU'
                );
                const active = () =>
                    page.evaluate(() => {
                        const display =
                            window.patrouilleTest || window.goldenCrownTest;
                        return (
                            display?.playable.activeAircraft ??
                            window.planeAutomation.getState().plane.aircraft
                        );
                    });
                const change = async (primary) => {
                    if (mobile)
                        await page
                            .locator(
                                primary
                                    ? '#golden-crown-fly'
                                    : '#golden-crown-return'
                            )
                            .tap();
                    else await page.keyboard.press('f');
                };
                const view = async () => {
                    if (mobile)
                        await page
                            .getByRole('button', {
                                name: 'Switch camera view',
                                exact: true
                            })
                            .tap();
                    else await page.keyboard.press('v');
                };
                expect(
                    await page.evaluate(
                        () => window.planeAutomation.getState().plane.aircraft
                    )
                ).toBe(cycle[0]);
                expect(interiors).toEqual([]);
                if (cycle.length === 1) {
                    await expect(
                        page.locator('#golden-crown-fly, #golden-crown-return')
                    ).toHaveCount(0);
                    await page.keyboard.press('f');
                } else {
                    const details = await page.evaluate(() => {
                        const t =
                            window.patrouilleTest || window.goldenCrownTest;
                        return [t.display.jets.length, !!t.atlas, !!t.range];
                    });
                    expect(details).toEqual(
                        mission === 'paris'
                            ? [8, true, false]
                            : [6, false, true]
                    );
                }
                for (const [index, id] of cycle.entries()) {
                    await expect.poll(active).toBe(id);
                    await view();
                    const file = (cockpit[id] || id) + '.glb';
                    await expect(
                        page.locator('#cockpit-overlay')
                    ).toHaveAttribute('data-interior', cockpit[id] || id, {
                        timeout: 15000
                    });
                    expect(interiors.at(-1)).toBe(file);
                    await expect(page.locator('#camera-select')).toHaveValue(
                        'cockpit'
                    );
                    await page.screenshot({
                        path: info.outputPath(id + '.png')
                    });
                    await view();
                    if (
                        (await page.locator('#camera-select').inputValue()) ===
                        'maverick'
                    )
                        await view();
                    await view();
                    await expect(page.locator('#camera-select')).toHaveValue(
                        'chase'
                    );
                    if (cycle.length > 1) {
                        // OS key repeat during transfer must not become a fresh
                        // press for the new pilot, including on hybrid devices.
                        if (id === 'alpha-jet')
                            await page.keyboard.down('Space');
                        await change(index === 0);
                        if (id === 'alpha-jet') {
                            await page.keyboard.down('Space');
                            await page.keyboard.up('Space');
                            await page.evaluate(
                                () =>
                                    new Promise((r) =>
                                        requestAnimationFrame(() =>
                                            requestAnimationFrame(r)
                                        )
                                    )
                            );
                            expect(
                                await page.evaluate(
                                    () =>
                                        window.patrouilleTest.atlas.jumpers
                                            .remaining
                                )
                            ).toBe(30);
                            await expect(
                                page.locator('#instructions-panel')
                            ).toContainText('Drop jumper');
                        }
                    }
                }
                await expect.poll(active).toBe(cycle[0]);
                expect(interiors).toHaveLength(cycle.length);
                expect(errors).toEqual([]);
            });
        }
    });
}

test('first handoff preserves both smoke ribbons without replaying the entire display', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const results = await page.evaluate(async () => {
        const { createGoldenCrownDisplay } =
            await import('/3d-plane/src/display/goldenCrownDisplay.js');
        const { formationTeam } =
            await import('/3d-plane/src/display/formationTeams.js');
        const world = {
            runway: {
                points: [
                    [0, 0],
                    [3000, 0]
                ]
            },
            height: () => 0
        };
        return [false, true].map((french) => {
            const team = formationTeam(french);
            const sample = team.sampleDisplay;
            let calls = 0;
            team.sampleDisplay = (...args) => {
                calls++;
                return sample(...args);
            };
            try {
                const display = createGoldenCrownDisplay(world, french);
                let geometry;
                display.root.traverse((o) => {
                    if (o.geometry?.attributes.smokeColor)
                        geometry = o.geometry;
                });
                // Exercise a trail spanning the wrap of the scripted clock.
                display.seek(3.2);
                const positions = geometry.attributes.position.array.slice();
                const ages = geometry.attributes.age.array.slice();
                calls = 0;
                display.takeControl();
                const onTransfer = calls;
                // Force the trail to be reconstructed before enough live
                // ticks exist. Every older sample still belongs to the script.
                display.update(0, false, 'low');
                display.update(0, false, 'high');
                return {
                    onTransfer,
                    samePath: positions.every(
                        (v, i) => v === geometry.attributes.position.array[i]
                    ),
                    sameAges: ages.every(
                        (v, i) => v === geometry.attributes.age.array[i]
                    )
                };
            } finally {
                team.sampleDisplay = sample;
            }
        });
    });
    for (const result of results)
        expect(result).toEqual({
            onTransfer: 0,
            samePath: true,
            sameAges: true
        });
});
