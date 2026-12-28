import { CLEAR_FACTOR } from './visibility.js';
import {
    Color,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    ShaderMaterial,
    Vector3
} from 'three';
import { TIME_OF_DAY, TIME_MODES, timeOfDay } from './timeOfDay.js';

const { smoothstep, clamp, lerp } = MathUtils;

/** @typedef {ReturnType<typeof import('./atmosphere.js').createAtmosphere>} Atmosphere */
/** @typedef {{hour:number, dusk:number, night:number, cover:number, haze:number, rain:number, base:number, depth:number}} Weather */

// Build linear-light keys once. Regional horizon colours and visibility come
// from the same palettes as fixed-time flights.
/** @param {Atmosphere} atmosphere @param {boolean} originalLight */
function lightingKeys(atmosphere, originalLight) {
    const keys = TIME_MODES.map((mode, index) => {
        const preset = TIME_OF_DAY[mode];
        const day = mode === 'day' && !originalLight;
        const afternoon = mode === 'afternoon';
        const offset = day
            ? new Vector3(-58, 90, 54)
            : new Vector3().fromArray(preset.offset);
        const direction =
            day || afternoon
                ? offset.clone()
                : mode === 'day'
                  ? new Vector3(1800, 940, -2300)
                  : new Vector3(2300, 270, -2000);
        return {
            ...atmosphere.palette(mode),
            direct: new Color(day ? 0xffe6c6 : preset.sun),
            power: day
                ? 3.06
                : preset.intensity * (originalLight || afternoon ? 1 : 1.18),
            light: new Color(preset.skyLight),
            ground: new Color(preset.groundLight),
            ambient: day
                ? 1.02
                : preset.ambient *
                  (originalLight || afternoon
                      ? 1
                      : mode === 'sunset'
                        ? 0.88
                        : 0.93),
            env: [0.76, 0.62, 0.39, 0.085][index],
            yaw: index < 2 ? -0.6 : 1.55,
            exposure: day ? 0.98 : preset.exposure,
            offset,
            direction: direction.normalize(),
            sprite: new Color(
                afternoon ? 0xffefcf : mode === 'day' ? 0xffffff : preset.sun
            ),
            cloud: new Color(preset.clouds),
            ridge: new Color(
                index < 2 ? 0xffffff : index === 2 ? 0xe9b9aa : 0x314463
            )
        };
    });
    // The sun has dropped below the horizon, but the sky still provides
    // diffuse light before the much darker night preset takes over.
    keys.splice(3, 0, {
        horizon: new Color(0x756278),
        middle: new Color(0x3c5177),
        zenith: new Color(0x162747),
        density: (keys[2].density + keys[3].density) / 2,
        direct: new Color(0xffba8b),
        power: 0.49,
        light: new Color(0x92abd7),
        ground: new Color(0x4e424f),
        ambient: 0.58,
        env: 0.22,
        yaw: 1.55,
        exposure: 0.96,
        offset: new Vector3(112, 19, -83),
        direction: new Vector3(112, -12, -83).normalize(),
        sprite: new Color(0xff904d),
        cloud: new Color(0x9a8b9d),
        ridge: new Color(0x7d7483)
    });
    return keys;
}

// Interpolating Cartesian positions can send the sun straight overhead
// when two bearings are nearly opposite. Follow the shorter azimuth arc.
/** @param {Vector3} a @param {Vector3} b @param {number} f @param {Vector3} out */
function arc(a, b, f, out) {
    if (f === 0) return out.copy(a);
    if (f === 1) return out.copy(b);
    const start = Math.atan2(a.z, a.x),
        delta = Math.atan2(b.z, b.x) - start;
    const theta = start + Math.atan2(Math.sin(delta), Math.cos(delta)) * f;
    const radius = lerp(Math.hypot(a.x, a.z), Math.hypot(b.x, b.z), f);
    return out.set(
        radius * Math.cos(theta),
        lerp(a.y, b.y, f),
        radius * Math.sin(theta)
    );
}

/**
 * @param {{atmosphere:Atmosphere,scene:import('three').Scene,camera:import('three').Camera,
 * renderer: {toneMappingExposure:number, shadowMap:{needsUpdate:boolean}},
 * originalLight:boolean, hemisphereLight:import('three').HemisphereLight,
 * sunOffset:Vector3,sunDirection:Vector3,sunSprite:import('three').Sprite,
 * sun:()=>import('three').DirectionalLight}} options
 */
export function createWeatherLighting({
    atmosphere,
    scene,
    camera,
    renderer,
    originalLight,
    hemisphereLight: fill,
    sunOffset,
    sunDirection,
    sunSprite,
    sun
}) {
    const { fog, uniforms: sky } = atmosphere;
    const keys = lightingKeys(atmosphere, originalLight);
    const data = scene.userData;
    const windows = /** @type {Set<{value:number}>} */ (new Set());
    const cloudTints = /** @type {Set<{value:Color}>} */ (new Set());
    /** @type {MeshBasicMaterial|undefined} */
    let ridge;
    /** @type {{value:number}|undefined} */
    let ridgeLight;
    const work = new Color(),
        skyFill = new Color(),
        fogGrey = new Color(),
        cloud = new Color();
    const cool = new Color(0xb9c9de),
        dark = new Color(0x192640),
        silver = new Color(0xb4bdc8),
        ink = new Color(0x1d2b42),
        smog = new Color(0xcec1ae);

    /** @param {Weather} weather */
    function updateAtmosphere(weather) {
        const h = clamp(weather.hour, 0, 3);
        const step = h <= 2 ? h : 2 + (h - 2) * 2;
        const i = Math.min(3, Math.floor(step));
        const a = keys[i],
            b = keys[i + 1],
            f = smoothstep(step, i, i + 1);
        const { night, dusk } = weather;
        const cover = smoothstep(weather.cover, 0.32, 1);
        const depth = Math.max(50, weather.depth);
        const low =
            1 -
            smoothstep(
                camera.position.y,
                weather.base + 0.05 * depth,
                weather.base + 1.05 * depth
            );
        const rain = clamp(weather.rain, 0, 1) * low;
        const grey = Math.max(cover * low, rain);
        const daylight = 1 - 0.3 * dusk - 0.18 * rain;
        const murk =
            clamp(weather.haze, 0, 1) *
            (1 -
                smoothstep(
                    camera.position.y,
                    250,
                    Math.max(251, weather.base + depth)
                ));

        // Low visibility lifts as the camera climbs above the weather.
        fogGrey.copy(silver).multiplyScalar(daylight).lerp(ink, night);
        skyFill.copy(cool).multiplyScalar(daylight).lerp(dark, night);
        const horizon = fog.color.copy(a.horizon).lerp(b.horizon, f);
        horizon
            .lerp(smog, 0.17 * murk * (1 - night))
            .lerp(fogGrey, grey * 0.93);
        sky.middle.value
            .copy(a.middle)
            .lerp(b.middle, f)
            .lerp(horizon, 0.21 * murk)
            .lerp(skyFill, grey * 0.9);
        sky.zenith.value
            .copy(a.zenith)
            .lerp(b.zenith, f)
            .lerp(horizon, 0.12 * murk)
            .lerp(skyFill.multiplyScalar(0.67), grey * 0.84);
        // Preserve the local page window and full-strength weather presets.
        // Only thin the clear-air contribution as the aircraft leaves the layer.
        const base = lerp(a.density, b.density, f);
        const weatherDensity = base * (murk * 2.7 + 0.6 * grey + rain * 2.95);
        data.groundDensity = base + weatherDensity;
        const layer = smoothstep(Math.max(murk, grey, rain), 0, 0.6);
        fog.density = lerp(base * CLEAR_FACTOR, base, layer) + weatherDensity;

        // followSun applies these vectors to the snapped shadow anchor and
        // sky sprite, independently of the aircraft's world position.
        arc(a.offset, b.offset, f, sunOffset);
        arc(a.direction, b.direction, f, sunDirection)
            .normalize()
            .multiplyScalar(10000);
        sunSprite.material.color.copy(a.sprite).lerp(b.sprite, f);
        sunSprite.material.opacity =
            0.92 *
            (1 - smoothstep(h, 2, 2.34)) *
            (1 - smoothstep(grey, 0.18, 0.82)) *
            (1 - 0.64 * murk);
        sunSprite.visible = sunSprite.material.opacity > 0.001;
        const direct = sun();
        direct.color
            .copy(a.direct)
            .lerp(b.direct, f)
            .lerp(skyFill, 0.35 * grey);
        direct.intensity =
            lerp(a.power, b.power, f) * (1 - 0.86 * grey) * (1 - 0.16 * murk);
        fill.color
            .copy(a.light)
            .lerp(b.light, f)
            .lerp(work.copy(cool).lerp(dark, night * 0.6), 0.54 * grey);
        fill.groundColor
            .copy(a.ground)
            .lerp(b.ground, f)
            .lerp(work.copy(fogGrey).multiplyScalar(0.42), 0.34 * grey);
        fill.intensity =
            lerp(a.ambient, b.ambient, f) * (1 + grey * (0.47 - 0.43 * night));
        if (!originalLight) {
            scene.environmentIntensity =
                lerp(a.env, b.env, f) * (1 - 0.17 * grey);
            scene.environmentRotation.y = lerp(a.yaw, b.yaw, f);
        }
        renderer.toneMappingExposure =
            lerp(a.exposure, b.exposure, f) * (1 - 0.034 * grey);
        if (ridge) {
            ridge.color.copy(a.ridge).lerp(b.ridge, f);
            ridge.opacity =
                (1 - 0.63 * grey) * (1 - 0.78 * murk) * (1 - 0.8 * rain);
        }
        if (ridgeLight) ridgeLight.value = ridge?.opacity ?? 0;
        cloud
            .copy(a.cloud)
            .lerp(b.cloud, f)
            .lerp(fogGrey, 0.64 * grey);
        for (const tint of cloudTints) tint.value.copy(cloud);
        const light =
            0.65 * smoothstep(h, 1.45, 2) + 0.75 * smoothstep(h, 2, 2.85);
        for (const state of windows) state.value = light;
        data.runwayIntensity = Math.max(
            smoothstep(h, 1.42, 2),
            smoothstep(rain, 0.05, 0.6) * 0.94,
            0.76 * smoothstep(murk, 0.35, 0.93)
        );
        data.afterburnerDark =
            0.55 * smoothstep(h, 1.35, 2) + 0.45 * smoothstep(h, 2, 3);
        data.hour = h;
        data.timeOfDay = TIME_MODES[Math.round(h)];
    }

    /** @param {unknown} value */
    function setTimeOfDay(value) {
        // Called once before and once after scenery creation. Streamed
        // districts reference the same uniforms as their parent material.
        windows.clear();
        cloudTints.clear();
        ridge = undefined;
        ridgeLight = undefined;
        scene.traverse((object) => {
            if (!(object instanceof Mesh) || Array.isArray(object.material))
                return;
            const material = object.material;
            const { townNightIntensity } = material.userData;
            if (material.userData.ridgeLight)
                ridgeLight = material.userData.ridgeLight;
            if (townNightIntensity) windows.add(townNightIntensity);
            if (
                object.name === 'Alborz with snow-capped Damavand' &&
                material instanceof MeshBasicMaterial
            )
                ridge = material;
            if (
                material instanceof ShaderMaterial &&
                material.uniforms.cloudTint
            )
                cloudTints.add(material.uniforms.cloudTint);
        });
        const mode = timeOfDay(value);
        updateAtmosphere({
            hour: TIME_MODES.indexOf(mode),
            dusk: mode === 'sunset' ? 1 : 0,
            night: mode === 'night' ? 1 : 0,
            cover: 0.32,
            haze: 0,
            rain: 0,
            base: 720,
            depth: 370
        });
        sunSprite.position.copy(camera.position).add(sunDirection);
        renderer.shadowMap.needsUpdate = true;
    }
    return { setTimeOfDay, updateAtmosphere };
}
