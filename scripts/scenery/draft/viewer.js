// Dev-server entry only. No mission, aircraft, game loop or catalog entry.
import { Vector3 } from 'three';
import { createScene } from '../../../src/rendering/scene.js';
import { addWeatherClouds } from '../../../src/effects/clouds.js';
import { createWeather } from '../../../src/flight/weather.js';
import { loadCity } from '../../../src/scenery/cityStream.js';
import { sceneryBudget } from '../../../src/scenery/sceneryBudget.js';
import { ruralDetail } from '../../../src/scenery/ruralDetail.js';
import { createGeography } from '../../../src/scenery/geography.js';
import { createTerrain } from '../../../src/scenery/terrain.js';
import { createGroundTextureDetail } from '../../../src/scenery/groundTextureDetail.js';
import { createGroundDetail } from '../../../src/scenery/groundDetail.js';
import { prepareGroundSurface } from '../../../src/scenery/groundPages.js';
import { updateRegionDetail } from '../../../src/scenery/regionDetail.js';
import { createRoadStructures } from '../../../src/scenery/roadStructures.js';
import {
    detailScale,
    focalPixels
} from '../../../src/scenery/projectedDetail.js';
import { createGeographicCanvas } from '../../../src/map/cartography.js';
import { sceneryGrid } from '../../../src/scenery/spatial.js';

const query = new URLSearchParams(location.search);
const container = document.querySelector('main');
const heading = document.querySelector('header');
const footer = document.querySelector('footer');
const button = document.querySelector('button');
const slider = document.querySelector('input');
const light = document.querySelector('select');
const readout = document.querySelector('output');

// Anchor to the selected runway in metres, independent of chart bounds.
function route(world, camera) {
    const { x, z, yaw } = world.spawn;
    const dx = Math.cos(yaw),
        dz = -Math.sin(yaw);
    const length = Math.min(
        2800,
        Math.max(
            ...[world.runway.points[0], world.runway.points.at(-1)].map(
                ([u, v]) => Math.hypot(u - x, v - z)
            )
        )
    );
    const speed = length + 3000;
    return (t) => {
        const angle = 2 * Math.PI * t;
        const forward = -1500 + t * speed;
        const lateral = 115 * Math.sin(angle);
        const u = x + forward * dx - lateral * dz;
        const v = z + forward * dz + lateral * dx;
        const height = 54 + 1040 * ((1 + Math.cos(angle)) / 2) ** 2.4;
        const slope = (115 * 2 * Math.PI * Math.cos(angle)) / speed;
        camera.position.set(u, world.height(u, v) + height, v);
        camera.lookAt(
            u + dx - slope * dz,
            camera.position.y - 0.18 - height / 1600,
            v + dz + slope * dx
        );
        camera.rotateZ(-0.25 * Math.sin(angle));
        return height;
    };
}

async function start() {
    const id = query.get('id');
    if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id))
        throw Error('Supply a local draft ID with ?id=…');
    const root =
        import.meta.env.BASE_URL + 'note/region-drafts/' + id + '/current/';
    const read = async (file) => {
        const response = await fetch(root + file + '.json', {
            cache: 'no-store'
        });
        if (
            !response.ok ||
            !response.headers.get('content-type')?.includes('json')
        )
            throw Error('Missing local draft file · ' + file);
        return response.json();
    };
    const [{ recipe, departure, status }, dem] = await Promise.all([
        read('report'),
        read('elevation')
    ]);
    if (recipe.id !== id) throw Error('Mismatched draft identifier');
    const title = recipe.airport + ' · ' + recipe.icao + ' · Preview only';
    if (!departure || status !== 'compiled') {
        const data = await read('map');
        const map = createGeographicCanvas(
            { ...sceneryGrid(data, dem.size), data, dem },
            2048,
            true
        );
        container.append(map);
        heading.textContent =
            title + ' · Map only · ' + status + ' · ' + data.source;
        return;
    }
    const mobile = matchMedia('(pointer:coarse)').matches;
    const budget = sceneryBudget(mobile);
    const url = root + 'pack/' + id + '/';
    const [{ region }, rural] = await Promise.all([
        loadCity(url, mobile, budget, true),
        ruralDetail(url, true, budget)
    ]);
    const world = createGeography(region, dem, {
        ...departure,
        icao: recipe.icao
    });
    const { scene, camera, renderer, controls } = await createScene({
        container,
        mobileDisplay: mobile,
        region: id,
        groundHeight: world.height
    });
    controls.dispose();
    if (!scene.userData.gpu) throw Error('This review requires WebGPU.');
    const { quality, shadows } = scene.userData;
    camera.fov = 61;
    camera.near = 1;
    camera.updateProjectionMatrix();
    const position = route(world, camera);
    position(0);
    await prepareGroundSurface(region.city.surface, true, camera.position);
    const bridges = createRoadStructures(world);
    const terrain = createTerrain(
        world,
        rural.cells,
        mobile,
        false,
        rural,
        true,
        budget,
        undefined,
        shadows
    );
    const ground = terrain.children[0];
    bridges.attachTerrain(ground);
    const atlas = createGroundTextureDetail(
        world,
        ground.material,
        ground.userData.groundRelief,
        renderer,
        camera,
        scene
    );
    const roads = createGroundDetail(world);
    scene.add(terrain, bridges.group, roads.group, roads.runwayLights.group);
    scene.userData.runwayLights = roads.runwayLights;
    const clouds = await addWeatherClouds(scene, renderer, camera, mobile);
    const forward = new Vector3();
    const weather = Object.fromEntries(
        ['day', 'sunset', 'overcast'].map((mode) => [
            mode,
            createWeather({
                time: mode === 'sunset' ? 'sunset' : 'day',
                choice: mode === 'overcast' ? 'overcast' : 'scattered'
            }).update(0)
        ])
    );
    let progress = 0,
        playing = false,
        clock = 0,
        prev;
    function frame(t, mode, dt) {
        progress = Math.max(0, Math.min(1, t));
        const agl = position(progress);
        const p = camera.position;
        const px = focalPixels(camera, renderer.domElement);
        const scale = detailScale(px);
        const env = weather[mode];
        clock += dt;
        scene.userData.updateAtmosphere(env);
        scene.userData.followSun(p, p);
        clouds.update(0, camera, env);
        terrain.userData.detailScale = scale;
        terrain.userData.focalPixels = px;
        atlas.update(p, quality, dt);
        roads.update(p, quality, dt, 0, scale);
        updateRegionDetail(terrain, p, quality, clock);
        bridges.update(
            p,
            quality,
            scale,
            camera.getWorldDirection(forward),
            dt
        );
        const changed = bridges.consumeSurfaceChange();
        if (changed) atlas.invalidate(changed);
        rural.update(p, renderer, agl);
        terrain.userData.updateView(camera, px);
        scene.userData.draw();
        slider.value = progress;
        readout.value = Math.round(agl) + ' m AGL';
    }
    function play(value) {
        playing = value;
        button.textContent = playing ? 'Pause' : 'Play';
    }
    function tick(now) {
        if (playing) {
            const dt = Math.min(0.1, (now - prev) / 1000);
            frame(progress + dt / 24, light.value, dt);
            if (progress >= 1) play(false);
        }
        prev = now;
        requestAnimationFrame(tick);
    }
    button.onclick = () => {
        if (progress === 1) progress = 0;
        play(!playing);
    };
    slider.oninput = () => {
        play(false);
        frame(Number(slider.value), light.value, 0.05);
    };
    light.onchange = () => frame(progress, light.value, 0.05);
    addEventListener('resize', () => frame(progress, light.value, 0.05));
    heading.textContent = title + ' · WebGPU · ' + scene.userData.tier;
    document.querySelector('small').textContent =
        region.credits || region.source;
    heading.hidden = footer.hidden = query.get('clean') === '1';
    frame(0, 'day', 1 / 30);
    prev = performance.now();
    play(query.get('autoplay') !== '0');
    requestAnimationFrame(tick);
    window.preview = async (t, mode = 'day') => {
        play(false);
        light.value = mode;
        frame(t, mode, 1 / 30);
        return {
            backend: renderer.domElement.dataset.backend,
            tier: scene.userData.tier,
            position: camera.position.toArray(),
            ...budget.stats(),
            ...atlas.stats(),
            ...roads.stats(),
            ...terrain.userData.summary
        };
    };
}
start().catch((error) => {
    heading.hidden = false;
    heading.textContent = error.message;
    console.error(error);
});
