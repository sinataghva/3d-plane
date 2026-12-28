import { expect, test, vi } from 'vitest';
import {
    Camera,
    Color,
    DirectionalLight,
    HemisphereLight,
    Mesh,
    MeshBasicMaterial,
    Scene,
    ShaderMaterial,
    Sprite,
    Vector3
} from 'three';
import { createAtmosphere } from './atmosphere.js';
import { createWeatherLighting } from './weatherLighting.js';
import { TIME_MODES, TIME_OF_DAY } from './timeOfDay.js';
import { WEATHER } from '../flight/weather.js';

function setup(region = 'tehran', originalLight = false) {
    const atmosphere = createAtmosphere(region);
    const scene = new Scene(),
        camera = new Camera();
    scene.fog = atmosphere.fog;
    const windows = { value: 0 },
        cloudTint = { value: new Color() };
    const buildings = new Mesh(undefined, new MeshBasicMaterial());
    buildings.material.userData.townNightIntensity = windows;
    const clouds = new Mesh(
        undefined,
        new ShaderMaterial({ uniforms: { cloudTint } })
    );
    scene.add(buildings, clouds);
    const options = {
        atmosphere,
        scene,
        camera,
        originalLight,
        sunOffset: new Vector3(),
        sunDirection: new Vector3(),
        sunSprite: new Sprite(),
        hemisphereLight: new HemisphereLight(),
        sun: () => source,
        renderer: { toneMappingExposure: 1, shadowMap: { needsUpdate: false } }
    };
    let source = new DirectionalLight();
    const lighting = createWeatherLighting(options);
    lighting.setTimeOfDay('day');
    return {
        ...options,
        ...lighting,
        windows,
        cloudTint,
        replaceLight() {
            source = new DirectionalLight();
        }
    };
}
const day = { ...WEATHER.scattered, hour: 0, dusk: 0, night: 0 };

test.each(['saint-cyr', 'luxeuil', 'paris', 'tehran'])(
    '%s keeps its regional lighting at each fixed time',
    (region) => {
        const {
            setTimeOfDay,
            scene,
            atmosphere,
            sun,
            windows,
            cloudTint,
            renderer,
            sunSprite
        } = setup(region);
        for (const [index, mode] of TIME_MODES.entries()) {
            setTimeOfDay(mode);
            expect(scene.userData.hour).toBe(index);
            expect(scene.userData.timeOfDay).toBe(mode);
            expect(atmosphere.fog.color).toBe(
                atmosphere.uniforms.horizon.value
            );
            expect(atmosphere.fog.color.getHex()).toBe(
                atmosphere.palette(mode).horizon.getHex()
            );
            expect(sun().intensity).toBeCloseTo(
                [3.06, 2.65, 1.77, 0.4956][index]
            );
            expect(scene.environmentIntensity).toBe(
                [0.76, 0.62, 0.39, 0.085][index]
            );
            expect(renderer.toneMappingExposure).toBe(
                [0.98, 1.016, 1, 0.85][index]
            );
            expect(sunSprite.visible).toBe(mode !== 'night');
            expect(windows.value).toBe([0, 0, 0.65, 1.4][index]);
            expect(cloudTint.value.getHex()).toBe(TIME_OF_DAY[mode].clouds);
        }
    }
);

test('twilight is reversible and does not rescan streamed scenery', () => {
    const {
        scene,
        updateAtmosphere,
        windows,
        atmosphere,
        sunDirection,
        sunSprite
    } = setup();
    const traverse = vi.spyOn(scene, 'traverse');
    const twilight = { ...day, hour: 2.5, dusk: 0.5, night: 0.5 };
    updateAtmosphere({ ...day, hour: 1.75, dusk: 0.84 });
    expect(windows.value).toBeGreaterThan(0);
    expect(windows.value).toBeLessThan(0.65);
    expect(scene.userData.runwayIntensity).toBeGreaterThan(0);
    expect(scene.userData.runwayIntensity).toBeLessThan(1);
    updateAtmosphere(twilight);
    expect(sunSprite.visible).toBe(false);
    expect(sunDirection.length()).toBeCloseTo(10000);
    expect(atmosphere.fog.color.getHex()).toBe(0x756278);
    const level = windows.value;
    updateAtmosphere({ ...day, hour: 3, night: 1 });
    expect(windows.value).toBeGreaterThan(level);
    updateAtmosphere(twilight);
    expect(windows.value).toBe(level);
    expect(atmosphere.fog.color.getHex()).toBe(0x756278);
    updateAtmosphere(day);
    expect(windows.value).toBe(0);
    expect(scene.userData.runwayIntensity).toBe(0);
    expect(traverse).not.toHaveBeenCalled();
});

test('clear air extends visual range without expanding the local page window', () => {
    const { scene, atmosphere, updateAtmosphere } = setup('gulf');
    updateAtmosphere({ ...day, ...WEATHER.clear });
    expect(atmosphere.fog.density).toBeCloseTo(0.000022, 10);
    expect(scene.userData.groundDensity).toBeCloseTo(0.000165, 10);
    for (const preset of [WEATHER.haze, WEATHER.rain]) {
        updateAtmosphere({ ...day, ...preset });
        expect(atmosphere.fog.density).toBeCloseTo(
            scene.userData.groundDensity,
            10
        );
        expect(atmosphere.fog.density).toBeGreaterThan(0.000165);
    }
});
test('rain lowers visibility near the field and clears above the deck, including after a quality change', () => {
    const {
        camera,
        scene,
        updateAtmosphere,
        sun,
        replaceLight,
        atmosphere,
        sunSprite
    } = setup();
    const rain = { ...day, ...WEATHER.rain };
    const clearDensity = atmosphere.fog.density,
        clearPower = sun().intensity;
    replaceLight();
    updateAtmosphere(rain);
    const wet = atmosphere.fog.density;
    expect(wet).toBeGreaterThan(clearDensity);
    expect(sun().intensity).toBeLessThan(clearPower);
    expect(sunSprite.visible).toBe(false);
    expect(scene.userData.runwayIntensity).toBeGreaterThan(0);
    // Cloud fly-throughs add their own local fog after this pass.
    atmosphere.fog.density += 0.009;
    updateAtmosphere(rain);
    expect(atmosphere.fog.density).toBe(wet);
    camera.position.y = rain.base + rain.depth * 0.5;
    updateAtmosphere(rain);
    expect(atmosphere.fog.density).toBeLessThan(wet);
    expect(atmosphere.fog.density).toBeGreaterThan(clearDensity);
    camera.position.y = 2000;
    updateAtmosphere(rain);
    expect(atmosphere.fog.density).toBe(clearDensity);
    expect(sun().intensity).toBe(clearPower);
    expect(sunSprite.visible).toBe(true);
});

test('original lighting retains its day direction, intensity and exposure', () => {
    const { sunOffset, renderer, sun, hemisphereLight } = setup('paris', true);
    expect(sunOffset.toArray()).toEqual(TIME_OF_DAY.day.offset);
    expect(renderer.toneMappingExposure).toBe(TIME_OF_DAY.day.exposure);
    expect(sun().intensity).toBe(TIME_OF_DAY.day.intensity);
    expect(hemisphereLight.intensity).toBe(TIME_OF_DAY.day.ambient);
});

test('the Alborz and foreground ridges fade together and recover above a storm', () => {
    const { scene, camera, updateAtmosphere, setTimeOfDay } = setup();
    const mountain = new Mesh(undefined, new MeshBasicMaterial());
    mountain.name = 'Alborz with snow-capped Damavand';
    const ground = new Mesh(undefined, new MeshBasicMaterial());
    const ridgeLight = (ground.material.userData.ridgeLight = { value: 0 });
    scene.add(ground, mountain);
    setTimeOfDay('day');
    updateAtmosphere({ ...day, ...WEATHER.clear });
    expect(ridgeLight.value).toBe(1);
    updateAtmosphere({ ...day, ...WEATHER.overcast });
    expect(ridgeLight.value).toBeLessThan(0.5);
    expect(ridgeLight.value).toBe(mountain.material.opacity);
    updateAtmosphere({ ...day, ...WEATHER.rain });
    expect(ridgeLight.value).toBeLessThan(0.08);
    camera.position.y = 2000;
    updateAtmosphere({ ...day, ...WEATHER.rain });
    expect(ridgeLight.value).toBe(1);
    expect(mountain.material.opacity).toBe(1);
});
