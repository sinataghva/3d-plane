import { test, expect } from '@playwright/test';

test('Blender airframes attach to live aircraft and formation controls', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const result = await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createMirage } =
            await import('/3d-plane/src/aircraft/mirage.js');
        const { createPhantom } =
            await import('/3d-plane/src/aircraft/phantom.js');
        const { createRobin } = await import('/3d-plane/src/aircraft/robin.js');
        const { createAtlas } = await import('/3d-plane/src/aircraft/atlas.js');
        const { createGoldenCrownDisplay } =
            await import('/3d-plane/src/display/goldenCrownDisplay.js');
        const { updateAirplaneCockpitVisibility } =
            await import('/3d-plane/src/aircraft/airplane.js');
        const world = {
            runway: {
                points: [
                    [0, 0],
                    [3000, 0]
                ]
            },
            height: () => 0
        };
        const tigers = createGoldenCrownDisplay(world);
        const patrouille = createGoldenCrownDisplay(world, true);
        const atlas = createAtlas(),
            robin = createRobin(),
            mirage = createMirage(),
            phantom = createPhantom();
        const models = {
            mirage: [mirage.airplane],
            phantom: [phantom.airplane],
            robin: [robin.airplane],
            atlas: [atlas.root],
            f5: tigers.jets.map(({ jet }) => jet),
            alpha: patrouille.jets.map(({ jet }) => jet)
        };
        const status = { userData: {} };
        await loadFleet(status, Object.entries(models));
        for (const [name, roots] of Object.entries(models)) {
            for (const root of roots) {
                let found = false;
                root.traverse((o) => {
                    if (o.userData.originalSkin)
                        throw Error('Duplicate exterior ' + name);
                    if (
                        o.userData.airframe === name &&
                        o.userData.joint === 'Hull'
                    )
                        found = true;
                });
                if (!found) throw Error('Missing replacement ' + name);
            }
        }
        const { propDisc } = robin.airplane.userData;
        const { transparentOrder } =
            await import('/3d-plane/src/rendering/transparency.js');
        if (
            propDisc.renderOrder <= transparentOrder(0) ||
            robin.propeller.children.some(
                (blade) => blade.renderOrder !== propDisc.renderOrder
            )
        )
            throw Error('A cloud could cover the Robin propeller');
        const joints = [
            ...Object.values(robin.airplane.userData.controlSurfaces),
            robin.propeller,
            ...atlas.blades.map(({ mesh }) => mesh),
            ...mirage.airplane.userData.jetParts.elevons,
            mirage.airplane.userData.jetParts.rudder,
            ...phantom.airplane.userData.jetParts.elevons,
            ...tigers.jets.flatMap(({ jet }) =>
                jet.children.filter((o) => o.userData.f5Control)
            )
        ];
        for (const obj of joints) {
            const part = obj.children.find((o) => o.userData.joint);
            if (!part) throw Error('Missing moving mesh ' + obj.name);
            obj.updateWorldMatrix(true, true);
            const neutral = part.matrixWorld.clone();
            obj.rotateZ(0.24);
            obj.updateWorldMatrix(true, true);
            if (part.matrixWorld.equals(neutral))
                throw Error('Frozen control ' + obj.name);
        }
        for (const craft of [robin, mirage, phantom]) {
            const data = craft.airplane.userData;
            const cabin = data.glazing ?? data.jetParts.canopy;
            for (const isCockpit of [true, false]) {
                updateAirplaneCockpitVisibility({ ...craft, isCockpit });
                if (
                    cabin.visible === isCockpit ||
                    !cabin.children.some((o) => o.userData.joint === 'Cockpit')
                )
                    throw Error('Cockpit visibility mismatch');
            }
        }
        return Object.fromEntries(
            Object.entries(status.userData.models).map(([name, counts]) => [
                name,
                counts.length
            ])
        );
    });
    expect(result).toEqual({
        mirage: 1,
        phantom: 1,
        robin: 1,
        atlas: 1,
        alpha: 8,
        f5: 6
    });
});

test('Phantom roundels are painted on both wings and engine fairings', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const rings = await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createPhantom } =
            await import('/3d-plane/src/aircraft/phantom.js');
        const { Raycaster, Vector3 } = await import(
            performance
                .getEntriesByType('resource')
                .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
        );
        const { airplane } = createPhantom();
        await loadFleet({ userData: {} }, [['phantom', [airplane]]]);
        airplane.updateMatrixWorld(true);
        const ctx = document.createElement('canvas').getContext('2d');
        const colors = [];
        // Probe the interior of each band. A separate decal creates a
        // second hit just above the skin, even if it looks fine close up.
        function sample(origin, direction) {
            const hits = new Raycaster(origin, direction).intersectObject(
                airplane
            );
            const { object, uv, distance } = hits[0];
            if (
                hits.some(
                    (h) => h.object !== object && h.distance - distance < 0.03
                )
            )
                throw Error(
                    'Overlapping roundel geometry at ' + origin.toArray()
                );
            const map = object.material.map;
            map.transformUv(uv);
            const image = map.image;
            ctx.drawImage(
                image,
                Math.floor(uv.x * image.width),
                Math.floor(uv.y * image.height),
                1,
                1,
                0,
                0,
                1,
                1
            );
            const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
            if (Math.min(r, g, b) > 200) return 'white';
            if (g > r && g > b) return 'green';
            if (r > g * 2 && r > b * 2) return 'red';
            return 'missing';
        }
        for (const side of [-1, 1]) {
            const bands = [0.1, 0.5, 0.83];
            colors.push(
                bands.map((t) =>
                    sample(
                        new Vector3(-2.6 + t * 0.541, 3, side * 3),
                        new Vector3(0, -1, 0)
                    )
                )
            );
            colors.push(
                bands.map((t) =>
                    sample(
                        new Vector3(-5.39 + t * 0.303, 1.306, side * 3),
                        new Vector3(0, 0, -side)
                    )
                )
            );
        }
        return colors;
    });
    expect(rings).toEqual(Array(4).fill(['red', 'white', 'green']));
});

test('display jets keep a continuous canopy and the F-5 belly stripes cross both intakes', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const results = await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createGoldenCrownDisplay } =
            await import('/3d-plane/src/display/goldenCrownDisplay.js');
        const { Raycaster, Vector3 } = await import(
            performance
                .getEntriesByType('resource')
                .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
        );
        const world = {
            runway: {
                points: [
                    [0, 0],
                    [3000, 0]
                ]
            },
            height: () => 0
        };
        const [tiger, alpha] = [false, true].map((team) => {
            const { jet } = createGoldenCrownDisplay(world, team).jets[0];
            jet.removeFromParent();
            jet.position.set(0, 0, 0);
            jet.quaternion.identity();
            jet.pivot = null;
            return jet;
        });
        await loadFleet({ userData: {} }, [
            ['f5', [tiger]],
            ['alpha', [alpha]]
        ]);
        // A second dome creates a local depression between the two seats.
        function roof(root, start, end) {
            root.updateMatrixWorld(true);
            const heights = [];
            for (let x = start; x < end; x += 0.05) {
                const ray = new Raycaster(
                    new Vector3(x, 4, 0.015),
                    new Vector3(0, -1, 0)
                );
                const glass = ray
                    .intersectObject(root)
                    .find((hit) => hit.object.material.name === 'Hood');
                heights.push(glass?.point.y ?? 0);
            }
            return heights;
        }
        const roofs = [roof(tiger, 1.8, 3.54), roof(alpha, 0.05, 4)];
        const ink = document.createElement('canvas').getContext('2d');
        const bands = [];
        for (const side of [-1, 1]) {
            // Trace the broad green band from the keel across the intake onto the wing.
            for (const z of [0.43, 0.74, 1.25, 2.1, 3.25]) {
                const ray = new Raycaster(
                    new Vector3(0.28 - 0.62 * z, 0, side * z),
                    new Vector3(0, 1, 0)
                );
                const hit = ray
                    .intersectObject(tiger)
                    .find((h) => h.object.userData.airframe === 'f5');
                const map = hit.object.material.map,
                    uv = map.transformUv(hit.uv);
                const image = map.image;
                ink.drawImage(
                    image,
                    Math.floor(uv.x * image.width),
                    Math.floor(uv.y * image.height),
                    1,
                    1,
                    0,
                    0,
                    1,
                    1
                );
                const [r, g, b] = ink.getImageData(0, 0, 1, 1).data;
                bands.push(g > r + 40 && g > b + 12);
            }
        }
        return { roofs, bands };
    });
    for (const roof of results.roofs) {
        expect(Math.min(...roof)).toBeGreaterThan(1.5);
        const peak = roof.indexOf(Math.max(...roof));
        for (let i = peak + 1; i < roof.length; i++)
            expect(roof[i]).toBeLessThanOrEqual(roof[i - 1] + 0.001);
    }
    expect(results.bands).toEqual(Array(10).fill(true));
});

test('intake splitters, rear bulkhead and pilot windows survive Blender export', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createMirage } =
            await import('/3d-plane/src/aircraft/mirage.js');
        const { createAtlas } = await import('/3d-plane/src/aircraft/atlas.js');
        const { createGoldenCrownDisplay } =
            await import('/3d-plane/src/display/goldenCrownDisplay.js');
        const { Raycaster, Vector3 } = await import(
            performance
                .getEntriesByType('resource')
                .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
        );
        const { airplane: mirage } = createMirage();
        const { root: atlas } = createAtlas();
        const { jet: tiger } = createGoldenCrownDisplay({
            runway: {
                points: [
                    [0, 0],
                    [3000, 0]
                ]
            },
            height: () => 0
        }).jets[0];
        await loadFleet({ userData: {} }, [
            ['f5', [tiger]],
            ['mirage', [mirage]],
            ['atlas', [atlas]]
        ]);
        for (const plane of [mirage, tiger, atlas]) {
            plane.removeFromParent();
            plane.position.set(0, 0, 0);
            plane.rotation.set(0, plane === atlas ? Math.PI / 2 : 0, 0);
            plane.pivot = null;
            plane.updateMatrixWorld(true);
        }
        function sample(plane, origin, direction) {
            const ray = new Raycaster(
                new Vector3(...origin),
                new Vector3(...direction)
            );
            return ray
                .intersectObject(plane)
                .filter((h) => h.object.userData.joint === 'Hull');
        }
        for (const side of [-1, 1]) {
            // Probe both sides of the lip, clear of the centre cone.
            for (const y of [0.99, 1.67])
                for (const x of [3.465, 3.51]) {
                    const hits = sample(
                        mirage,
                        [x, y, side * 0.8],
                        [0, 0, -side]
                    );
                    if (
                        hits.length < 2 ||
                        hits[1].distance - hits[0].distance < 0.01
                    )
                        throw Error(
                            'Missing or overlapping splitter at ' + [x, y, side]
                        );
                }
            // The same band must pass through both level pilot panes.
            for (const y of [1.38, 1.79])
                for (const z of [0.12, 0.78]) {
                    const [hit] = sample(atlas, [24, y, side * z], [-1, 0, 0]);
                    if (hit?.object.material.name !== 'Visor')
                        throw Error(
                            'Windscreen bends out of line at ' + [y, side * z]
                        );
                }
            // Between the nozzles, the first aft-facing surface must be the
            // end of the fuselage, never the inside of the painted belly.
            for (const y of [1.23, 1.31, 1.365]) {
                const [hit] = sample(tiger, [-8, y, side * 0.036], [1, 0, 0]);
                if (!hit || hit.point.x > -6.08)
                    throw Error('Open F-5 exhaust bay at ' + [y, side]);
            }
        }
    });
});

test('Robin paint shares the skin and the Mirage flame starts at the GLB exhaust lip', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const result = await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createMirage } =
            await import('/3d-plane/src/aircraft/mirage.js');
        const { createRobin } = await import('/3d-plane/src/aircraft/robin.js');
        const { airplane: jet } = createMirage();
        const { airplane: robin } = createRobin();
        await loadFleet({ userData: {} }, [
            ['mirage', [jet]],
            ['robin', [robin]]
        ]);
        let lip = Infinity,
            painted = 0;
        jet.traverse((part) => {
            if (part.material?.name !== 'Blade') return;
            part.geometry.computeBoundingBox();
            lip = Math.min(lip, part.geometry.boundingBox.min.x);
        });
        robin.traverse((part) => {
            if (part.material?.name !== 'robinSkin') return;
            const { position, uv } = part.geometry.attributes;
            for (const sign of [-1, 1]) {
                let min = Infinity,
                    max = -Infinity;
                for (let i = 0; i < position.count; i++) {
                    if (sign * position.getZ(i) < 0.1) continue;
                    min = Math.min(min, uv.getX(i));
                    max = Math.max(max, uv.getX(i));
                }
                if (min < 0.43 && max > 0.54 && part.material.map) painted++;
            }
        });
        return { lip, flame: jet.userData.jetParts.flame.position.x, painted };
    });
    expect(result.lip).toBeCloseTo(-6.56, 3);
    expect(result.flame).toBeCloseTo(result.lip, 4);
    expect(result.painted).toBe(2);
});

test('Robin cockpit keeps the windscreen arch and centre rail when the glass is hidden', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const heights = await page.evaluate(async () => {
        const { loadFleet } = await import('/3d-plane/src/aircraft/fleet.js');
        const { createRobin } = await import('/3d-plane/src/aircraft/robin.js');
        const { updateAirplaneCockpitVisibility } =
            await import('/3d-plane/src/aircraft/airplane.js');
        const { Raycaster, Vector3 } = await import(
            performance
                .getEntriesByType('resource')
                .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
        );
        const robin = createRobin();
        const { airplane } = robin;
        await loadFleet({ userData: {} }, [['robin', [airplane]]]);
        updateAirplaneCockpitVisibility({ ...robin, isCockpit: true });
        airplane.updateMatrixWorld(true);
        // Raycaster alone also hits children of invisible groups.
        const frame = [];
        airplane.traverseVisible((part) => {
            if (part.material?.name === 'Cream') frame.push(part);
        });
        const height = (x, z) => {
            const ray = new Raycaster(
                new Vector3(x, 2, z),
                new Vector3(0, -1, 0)
            );
            return ray.intersectObjects(frame, false)[0]?.point.y ?? 0;
        };
        return {
            arch: [-0.38, -0.2, 0, 0.2, 0.38].map((z) => height(0.631, z)),
            rail: height(0.3, 0)
        };
    });
    expect(Math.min(...heights.arch)).toBeGreaterThan(1.4);
    expect(heights.rail).toBeGreaterThan(1.6);
});
