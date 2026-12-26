import { test, expect } from '@playwright/test';
import { enableTouch, requireWebGPU } from './quality.js';

// Accelerated residency check. Every cell is visited, but this is not a
// frame-time benchmark. Use departureFrameTime for real-time acceptance.
for (const mobile of [false, true]) {
    test(`WebGPU reclaims terrain on a 1,003 km round trip (${mobile ? 'mobile' : 'desktop'})`, async ({
        browser
    }) => {
        test.setTimeout(90000);
        const page = await browser.newPage({
            viewport: mobile
                ? { width: 844, height: 390 }
                : { width: 1440, height: 840 },
            hasTouch: mobile,
            isMobile: mobile,
            deviceScaleFactor: mobile ? 3 : 1
        });
        try {
            if (mobile) await enableTouch(page);
            await page.goto('/3d-plane/?renderer=webgpu');
            const result = await page.evaluate(async (mobile) => {
                if (!(await navigator.gpu?.requestAdapter())) return null;
                const { flightBackend } =
                    await import('/3d-plane/src/rendering/backend.js');
                const { createTerrainTiles } =
                    await import('/3d-plane/src/scenery/terrainTiles.js');
                const { createTerrainStream } =
                    await import('/3d-plane/src/scenery/terrainStream.js');
                const { encodeTerrain, STRIDE } =
                    await import('/3d-plane/src/scenery/terrainFormat.js');
                const { sceneryBudget } =
                    await import('/3d-plane/src/scenery/sceneryBudget.js');
                const THREE = await import(
                    performance
                        .getEntriesByType('resource')
                        .find((r) => /\/three\.js(?:\?|$)/.test(r.name)).name
                );
                const { renderer, gpu } = await flightBackend();
                if (!gpu) return null;
                renderer.setSize(480, 240);
                const scene = new THREE.Scene();
                const camera = new THREE.PerspectiveCamera(60, 2, 1, 25000);
                const material = new THREE.MeshBasicMaterial();
                const budget = sceneryBudget(mobile);
                const grid = {
                    version: 1,
                    step: 64,
                    columns: 265,
                    rows: 265,
                    minX: -32768,
                    minZ: -32768,
                    datum: 0,
                    origin: [46, 4],
                    revision: 1
                };
                const stream = createTerrainStream('fixture/', grid, budget);
                const tiles = createTerrainTiles(
                    { ...stream.bounds, terrainHeight: stream.height },
                    material,
                    {
                        mobile,
                        budget,
                        page: stream.page,
                        parent: stream.parent,
                        covered: stream.covered
                    }
                );
                scene.add(tiles.group);
                // No retained archive or gigabyte-sized synthetic raster. Only
                // the transport is substituted, including for parent requests.
                const original = window.fetch;
                const values = new Float32Array(STRIDE ** 2);
                window.fetch = async (url, options) => {
                    if (!String(url).startsWith('fixture/'))
                        return original(url, options);
                    const [level, x, z] = url
                        .split('/')
                        .pop()
                        .slice(0, -4)
                        .split('-')
                        .map(Number);
                    return new Response(encodeTerrain(1, level, x, z, values));
                };
                async function move(i) {
                    const x = 256 + i * 4096,
                        p = { x, z: 256 };
                    await stream.prepare([p], p, true);
                    camera.position.set(x, 700, 256);
                    camera.lookAt(x + 1000, 0, 100);
                    for (let n = 0; n < (i === 0 ? 22 : 3); n++)
                        tiles.update(camera, 500, p, 0.2);
                    renderer.render(scene, camera);
                }
                function reserved() {
                    const { terrainBytes, districtBytes } = budget.stats();
                    return terrainBytes + districtBytes;
                }
                const sample = () => ({
                    pages: stream.stats().terrainPages,
                    geometry: tiles.stats().bytes,
                    bytes: reserved(),
                    active: tiles.stats().active
                });
                try {
                    await move(0);
                    const home = sample(),
                        pool = new Set(tiles.group.children);
                    // A follow camera can be released at any time, including
                    // while its outer ring is still being built.
                    const pilot = { x: 256, z: 256, id: 'pilot' };
                    for (const frames of [1, 24, 1, 24]) {
                        const x = pilot.x + 3 * 4096;
                        camera.position.x = x;
                        camera.lookAt(x + 1000, 0, 100);
                        stream.view(x, pilot.z, pilot);
                        for (let n = 0; n < frames; n++) {
                            stream.update([pilot]);
                            tiles.update(camera, 500, pilot, 0.1, pilot);
                            renderer.render(scene, camera);
                            await new Promise((resolve) =>
                                setTimeout(resolve, 0)
                            );
                        }
                        if (tiles.stats().retained !== 27)
                            throw Error('Pilot meshes were discarded');
                        const builds = tiles.stats().builds;
                        const loads = stream.stats().terrainLoads;
                        stream.view(pilot.x, pilot.z);
                        stream.update([pilot]);
                        camera.position.x = pilot.x;
                        camera.lookAt(pilot.x + 1000, 0, 100);
                        tiles.update(camera, 500, pilot);
                        renderer.render(scene, camera);
                        if (
                            tiles.stats().builds !== builds ||
                            stream.stats().terrainLoads !== loads ||
                            tiles.stats().active !== 81 ||
                            tiles.stats().allocated !== 81 ||
                            tiles.group.children.some(
                                (mesh) => !pool.has(mesh) || !mesh.visible
                            )
                        )
                            throw Error(
                                'Pilot terrain was not restored in one frame'
                            );
                        await stream.prepare([pilot], pilot, true);
                        if (reserved() !== home.bytes)
                            throw Error('Follow terrain survived release');
                    }
                    let peak = 0;
                    for (let n = 1; n <= 490; n++) {
                        await move(Math.min(n, 490 - n));
                        peak = Math.max(peak, stream.stats().terrainPages);
                        if (
                            n === 245 &&
                            (stream.page(8, 8) || stream.parent(8, 8))
                        )
                            throw Error('Departure retained');
                    }
                    const end = sample(),
                        stats = stream.stats();
                    const retained = !!(
                        stream.page(253, 8) || stream.parent(253, 8)
                    );
                    const reused = tiles.group.children.every((mesh) =>
                        pool.has(mesh)
                    );
                    tiles.dispose();
                    stream.dispose();
                    return {
                        home,
                        end,
                        stats,
                        peak,
                        retained,
                        reused,
                        released: reserved()
                    };
                } finally {
                    window.fetch = original;
                    tiles.dispose();
                    stream.dispose();
                    material.dispose();
                    renderer.dispose();
                }
            }, mobile);
            requireWebGPU(!!result);
            expect(result.home.active).toBe(81);
            expect(result.end).toEqual(result.home);
            expect(result.stats.terrainEvictions).toBeGreaterThan(4000);
            expect(result.stats.terrainFailures).toBe(0);
            // 9 × 9 full pages and up to 3 × 2 parents along this row.
            expect(result.peak).toBeLessThanOrEqual(87);
            expect(result.reused).toBe(true);
            expect(result.retained).toBe(false);
            expect(result.released).toBe(0);
        } finally {
            await page.close();
        }
    });
}
