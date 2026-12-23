import { test, expect } from '@playwright/test';

for (const mission of ['saint-cyr', 'luxeuil', 'tehran', 'paris']) {
    test(`${mission} lighting presets render without errors`, async ({
        page
    }, info) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const mode of ['day', 'afternoon', 'sunset', 'night']) {
            await page.goto(`/?mission=${mission}&visual=chase&time=${mode}`);
            await page.waitForFunction(
                () => document.documentElement.dataset.visualReady === 'true'
            );
            await expect(page.locator('#time-of-day')).toHaveValue(mode);
            await page.screenshot({
                path: info.outputPath(`${mission}-${mode}.png`)
            });
        }
        expect(errors).toEqual([]);
    });
}

test('time selection persists through reload in mobile settings', async ({
    page
}, info) => {
    await page.setViewportSize({ width: 852, height: 393 });
    await page.goto('/?mission=luxeuil');
    await page.locator('#settings-button').click();
    await page.locator('#time-of-day').selectOption('afternoon');
    await expect(page.locator('#settings-dialog')).toBeVisible();
    await page.screenshot({ path: info.outputPath('mobile-settings.png') });
    await page.reload();
    await page.locator('#settings-button').click();
    await expect(page.locator('#time-of-day')).toHaveValue('afternoon');
    await page.locator('#time-of-day').selectOption('day');
    await page.locator('#close-settings').click();
    await expect(page.locator('#settings-dialog')).not.toBeVisible();
});

test('haze stays constant at equal range in every region', async ({ page }) => {
    await page.goto('/3d-plane/');
    const samples = await page.evaluate(async () => {
        const { createAtmosphere } =
            await import('/3d-plane/src/rendering/atmosphere.js');
        const three = performance
            .getEntriesByType('resource')
            .find((r) => /\/three\.js(?:\?|$)/.test(r.name));
        const THREE = await import(three.name);
        const renderer = new THREE.WebGLRenderer();
        renderer.setSize(401, 201);
        const camera = new THREE.PerspectiveCamera(90, 401 / 201, 1, 12000);
        const scene = new THREE.Scene();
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
        const results = [];
        for (const region of ['saint-cyr', 'luxeuil', 'tehran', 'paris']) {
            const { fog, sky, setTime } = createAtmosphere(region);
            scene.fog = fog;
            for (const mode of ['day', 'afternoon', 'sunset', 'night']) {
                setTime(mode);
                results.push({
                    region,
                    mode,
                    centre: sample(0),
                    edge: sample(Math.PI / 4)
                });
            }
            sky.geometry.dispose();
            sky.material.dispose();
        }
        marker.geometry.dispose();
        marker.material.dispose();
        renderer.dispose();
        return results;
    });
    for (const { region, mode, centre, edge } of samples) {
        expect(centre, region + ' ' + mode).toBeGreaterThan(5);
        expect(centre).toBeLessThan(140);
        expect(
            Math.abs(centre - edge),
            region + ' ' + mode
        ).toBeLessThanOrEqual(1);
    }
});
