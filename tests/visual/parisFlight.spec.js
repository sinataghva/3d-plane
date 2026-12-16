import { test, expect } from '@playwright/test';

test('Paris starts on the Le Bourget runway and opens its locally rendered regional map', async ({
    page
}, info) => {
    const errors = [];
    const otherScenery = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
        if (
            /\/data\/(tehran|luxeuil|saint-cyr)\/(?:map\.json|elevation\.json|fabric\.png)(?:\?|$)/.test(
                r.url()
            )
        )
            otherScenery.push(r.url());
    });
    await page.goto('/3d-plane/?mission=paris&automation=1');
    await expect(
        page.getByRole('button', { name: 'Take control' })
    ).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#scenery-loading')).toHaveCount(0);
    const start = await page.evaluate(() => window.planeAutomation.getState());
    expect(start.altitudeMeters).toBe(0);
    expect(start.plane.isAirborne).toBe(false);
    await page.screenshot({ path: info.outputPath('paris-runway.png') });
    await page.getByRole('button', { name: 'Open full map' }).click();
    await expect(page.locator('#world-map')).toBeVisible();
    await expect(page.locator('#world-map-canvas')).toHaveAttribute(
        'aria-label',
        /Paris.*Le Bourget.*Charles de Gaulle.*Orly/
    );
    await page.screenshot({ path: info.outputPath('paris-region.png') });
    expect(errors).toEqual([]);
    expect(otherScenery).toEqual([]);
});

test('Paris loads the Seine layer for the Saint-Cloud bridge and moorings', async ({
    page
}, info) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const river = page.waitForResponse('**/data/paris/seine.json');
    await page.goto(
        '/3d-plane/?mission=paris&visual=paris-saint-cloud&time=day'
    );
    expect((await river).ok()).toBe(true);
    await expect(page.locator('html')).toHaveAttribute(
        'data-visual-ready',
        'true',
        {
            timeout: 80000
        }
    );
    await page.screenshot({ path: info.outputPath('paris-saint-cloud.png') });
    expect(errors).toEqual([]);
});

test('Paris haze stays constant at equal range as the camera turns', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const samples = await page.evaluate(async () => {
        const { createParisAtmosphere } =
            await import('/3d-plane/src/rendering/parisAtmosphere.js');
        const three = performance
            .getEntriesByType('resource')
            .find((r) => /\/three\.js(?:\?|$)/.test(r.name));
        const THREE = await import(three.name);
        const renderer = new THREE.WebGLRenderer();
        renderer.setSize(401, 201);
        const camera = new THREE.PerspectiveCamera(90, 401 / 201, 1, 12000);
        const scene = new THREE.Scene();
        const { fog, sky } = createParisAtmosphere();
        const marker = new THREE.Mesh(
            new THREE.PlaneGeometry(1000, 1000),
            new THREE.MeshBasicMaterial({ color: 0 })
        );
        marker.position.z = -6000;
        scene.add(marker);
        const gl = renderer.getContext();
        function sample(yaw) {
            camera.rotation.y = yaw;
            renderer.render(scene, camera);
            const x = marker.position.clone().project(camera).x;
            const pixel = new Uint8Array(4);
            gl.readPixels(
                Math.floor(((x + 1) * 401) / 2),
                100,
                1,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixel
            );
            return pixel[0];
        }
        scene.fog = fog;
        const paris = [sample(0), sample(Math.PI / 4)];
        // Other missions still use Three's linear depth fog.
        scene.fog = new THREE.Fog(0xffffff, 0, 12000);
        const linear = [sample(0), sample(Math.PI / 4)];
        marker.geometry.dispose();
        marker.material.dispose();
        sky.geometry.dispose();
        sky.material.dispose();
        renderer.dispose();
        return { paris, linear };
    });
    expect(samples.paris[0]).toBeGreaterThan(80);
    expect(samples.paris[0]).toBeLessThan(130);
    expect(Math.abs(samples.paris[0] - samples.paris[1])).toBeLessThanOrEqual(
        1
    );
    expect(samples.linear[0]).toBeGreaterThan(samples.linear[1] + 30);
});
