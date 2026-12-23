import {
    createAtmosphere,
    shadowRadius,
    shadowSoftness
} from './atmosphere.js';
import { TIME_OF_DAY, timeOfDay } from './timeOfDay.js';
import * as THREE from 'three';
import { getRenderQuality } from './renderQuality.js';
import { flightQuality } from './flightQuality.js';
import { flightBackend } from './backend.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * @typedef {object} SceneContext
 * @property {THREE.Scene} scene
 * @property {THREE.PerspectiveCamera} camera
 * @property {THREE.WebGLRenderer} renderer
 * @property {OrbitControls} controls
 */

/**
 * @returns {THREE.Sprite}
 */
function createSunSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;

    const context = canvas.getContext('2d');
    if (!context) {
        const fallbackTexture = new THREE.Texture();
        return new THREE.Sprite(
            new THREE.SpriteMaterial({ map: fallbackTexture })
        );
    }

    const glow = context.createRadialGradient(64, 64, 8, 64, 64, 62);
    glow.addColorStop(0, 'rgba(255, 250, 214, 1)');
    glow.addColorStop(0.3, 'rgba(255, 224, 128, 0.82)');
    glow.addColorStop(0.68, 'rgba(255, 190, 84, 0.22)');
    glow.addColorStop(1, 'rgba(255, 190, 84, 0)');

    context.fillStyle = glow;
    context.fillRect(0, 0, canvas.width, canvas.height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const sunMaterial = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity: 0.92,
        depthTest: true,
        depthWrite: false,
        fog: false
    });
    const sun = new THREE.Sprite(sunMaterial);
    sun.scale.set(720, 720, 1);
    sun.renderOrder = -10;
    return sun;
}

/**
 * @param {{ container: HTMLElement, region: string, groundHeight: (x:number,z:number)=>number }} args
 * @returns {Promise<SceneContext>}
 */
export async function createScene({ container, region, groundHeight }) {
    const scene = new THREE.Scene();
    const atmosphere = createAtmosphere(region);
    scene.add(atmosphere.sky);
    scene.fog = atmosphere.fog;
    const sunSprite = createSunSprite();
    scene.add(sunSprite);

    const camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        18000
    );
    camera.position.set(10, 5, -120);

    const { renderer, gpu, legacy, shadows } = await flightBackend(() => {
        scene.userData.beforeRestart?.();
    });
    const originalLight =
        legacy ||
        new URLSearchParams(location.search).get('lighting') === 'original';
    Object.assign(scene.userData, { gpu, legacy, shadows });
    renderer.domElement.dataset.backend = gpu ? 'webgpu' : 'webgl2';
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);

    const fx =
        gpu && new URLSearchParams(location.search).get('effects') !== 'off'
            ? (await import('./flightEffects.js')).flightEffects(
                  renderer,
                  scene,
                  camera
              )
            : null;
    scene.userData.draw = () => {
        scene.userData.prepareDetails?.();
        scene.userData.runwayLights?.update(
            camera.position,
            scene.userData.timeOfDay
        );
        scene.userData.updateHeat?.();
        scene.userData.updateReflection?.();
        if (fx && scene.userData.tier !== 'standard') fx.render();
        else renderer.render(scene, camera);
    };
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 2;
    controls.maxDistance = 300;

    const hemisphereLight = new THREE.HemisphereLight(0xcfe8ff, 0x496238, 1.15);
    scene.add(hemisphereLight);

    let directionalLight = new THREE.DirectionalLight(0xfff2c7, 1.75);
    directionalLight.position.set(70, 110, -80);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    // Keep low-angle sunlight from producing self-shadow stripes on flat roofs.
    directionalLight.shadow.normalBias = 0.18;
    directionalLight.shadow.bias = -0.00005;
    directionalLight.shadow.camera.near = 1;
    directionalLight.shadow.camera.far = 280;
    directionalLight.shadow.camera.left = -140;
    directionalLight.shadow.camera.right = 140;
    directionalLight.shadow.camera.top = 140;
    directionalLight.shadow.camera.bottom = -140;
    scene.add(directionalLight, directionalLight.target);
    shadows?.attach(directionalLight, camera);
    const sunOffset = new THREE.Vector3(70, 110, -80);
    const sunDirection = new THREE.Vector3();
    scene.userData.followSun = (
        /** @type {THREE.Vector3} */ position,
        /** @type {THREE.Vector3} */ cameraPosition = camera.position
    ) => {
        const altitude = position.y - groundHeight(position.x, position.z);
        const radius = shadowRadius(altitude);
        const shadow = directionalLight.shadow;
        const lens = shadow.camera;
        const scale = radius / 140;
        if (lens.right !== radius) {
            lens.left = lens.bottom = -radius;
            lens.top = lens.right = radius;
            lens.far = 280 * scale;
            lens.updateProjectionMatrix();
            shadow.normalBias = 0.18 * scale;
        }
        const anchor = directionalLight.target.position.copy(position);
        const texel = (2 * radius) / shadow.mapSize.width;
        shadow.radius = shadowSoftness(altitude, texel);
        shadows?.update(sunOffset, texel, shadow.radius);
        shadow.intensity =
            1 - 0.26 * THREE.MathUtils.smoothstep(altitude, 4, 180);
        if (!originalLight) {
            anchor.divideScalar(texel).round().multiplyScalar(texel);
        }
        directionalLight.position
            .copy(anchor)
            .addScaledVector(sunOffset, scale);
        // The sprite represents the distant sky, so translation cannot change
        // its bearing or apparent size. Keep the light's shadow anchor separate.
        sunSprite.position.copy(cameraPosition).add(sunDirection);
    };

    scene.userData.setTimeOfDay = (/** @type {unknown} */ value) => {
        const mode = timeOfDay(value),
            preset = TIME_OF_DAY[mode];
        const afternoon = mode === 'afternoon';
        const daylight = mode === 'day' || afternoon;
        atmosphere.setTime(mode);
        hemisphereLight.color.setHex(preset.skyLight);
        hemisphereLight.groundColor.setHex(preset.groundLight);
        hemisphereLight.intensity = preset.ambient;
        directionalLight.color.setHex(preset.sun);
        directionalLight.intensity = preset.intensity;
        sunOffset.set(preset.offset[0], preset.offset[1], preset.offset[2]);
        sunSprite.visible = mode !== 'night';
        sunDirection
            .set(
                mode === 'day' ? 1800 : 2300,
                mode === 'day' ? 940 : 270,
                mode === 'day' ? -2300 : -2000
            )
            .normalize()
            .multiplyScalar(10000);
        if (afternoon)
            sunDirection.copy(sunOffset).normalize().multiplyScalar(10000);
        sunSprite.position.copy(camera.position).add(sunDirection);
        sunSprite.material.color.setHex(
            afternoon ? 0xffefcf : mode === 'day' ? 0xffffff : preset.sun
        );
        renderer.toneMappingExposure = preset.exposure;
        if (!originalLight) {
            const day = mode === 'day';
            scene.environmentIntensity = afternoon
                ? 0.62
                : day
                  ? 0.76
                  : mode === 'sunset'
                    ? 0.39
                    : 0.085;
            scene.environmentRotation.y = daylight ? -0.6 : 1.55;
            hemisphereLight.intensity = afternoon
                ? preset.ambient
                : day
                  ? 1.02
                  : preset.ambient * (mode === 'sunset' ? 0.88 : 0.93);
            directionalLight.intensity = afternoon
                ? preset.intensity
                : day
                  ? 3.06
                  : preset.intensity * 1.18;
            if (day) {
                directionalLight.color.setHex(0xffe6c6);
                sunOffset.set(-58, 90, 54);
                sunDirection.copy(sunOffset).normalize().multiplyScalar(10000);
                renderer.toneMappingExposure = 0.98;
            }
        }
        scene.userData.timeOfDay = mode;
        scene.traverse((object) => {
            if (
                object instanceof THREE.Mesh &&
                !Array.isArray(object.material) &&
                object.material.userData.townNightIntensity
            )
                object.material.userData.townNightIntensity.value = daylight
                    ? 0
                    : mode === 'sunset'
                      ? 0.65
                      : 1.4;
            if (
                object.name === 'Alborz with snow-capped Damavand' &&
                object instanceof THREE.Mesh &&
                object.material instanceof THREE.MeshBasicMaterial
            )
                object.material.color.setHex(
                    daylight
                        ? 0xffffff
                        : mode === 'sunset'
                          ? 0xe9b9aa
                          : 0x314463
                );
            if (
                object instanceof THREE.Mesh &&
                object.material instanceof THREE.ShaderMaterial &&
                object.material.uniforms.cloudTint
            )
                object.material.uniforms.cloudTint.value.setHex(preset.clouds);
        });
        renderer.shadowMap.needsUpdate = true;
    };
    const timeSelect = document.getElementById('time-of-day');
    let selectedTime = 'day';
    try {
        selectedTime = timeOfDay(localStorage.getItem('plane-time-of-day'));
    } catch {
        /* Optional persistence. */
    }
    const params = new URLSearchParams(location.search);
    if (params.has('visual') || params.has('time'))
        selectedTime = timeOfDay(params.get('time'));
    scene.userData.setTimeOfDay(selectedTime);
    const changeTime = () => {
        if (timeSelect instanceof HTMLSelectElement) {
            const mode = timeOfDay(timeSelect.value);
            scene.userData.setTimeOfDay(mode);
            try {
                localStorage.setItem('plane-time-of-day', mode);
            } catch {
                /* Optional persistence. */
            }
        }
    };
    if (timeSelect instanceof HTMLSelectElement) {
        timeSelect.value = selectedTime;
        timeSelect.addEventListener('change', changeTime);
    }

    const qualitySelect = document.getElementById('graphics-quality');
    const automatic = flightQuality(gpu);
    const applyQuality = () => {
        const tier = automatic.current();
        const quality =
            tier === 'ultra' || (legacy && tier === 'high')
                ? 'high'
                : tier === 'high'
                  ? 'balanced'
                  : 'low';
        const settings = getRenderQuality(quality, window.devicePixelRatio);
        if (!legacy) {
            settings.shadows = true;
            settings.shadowSize =
                tier === 'ultra' && gpu
                    ? 4096
                    : tier === 'standard'
                      ? 1024
                      : 2048;
        }
        scene.userData.quality = legacy
            ? quality
            : tier === 'standard'
              ? 'balanced'
              : 'high';
        scene.userData.tier = tier;
        renderer.domElement.dataset.quality = tier;
        renderer.setPixelRatio(
            Math.min(
                settings.pixelRatio,
                Math.sqrt(
                    (tier === 'ultra'
                        ? 8300000
                        : tier === 'high'
                          ? 4200000
                          : 2200000) /
                        (window.innerWidth * window.innerHeight)
                )
            )
        );
        if (qualitySelect instanceof HTMLSelectElement) {
            qualitySelect.value = automatic.choice();
            qualitySelect.options[0].textContent =
                automatic.choice() === 'auto'
                    ? 'Auto (' + tier[0].toUpperCase() + tier.slice(1) + ')'
                    : 'Auto';
            qualitySelect.title =
                (gpu ? 'WebGPU' : 'WebGL 2') +
                ' · ' +
                settings.shadowSize +
                ' px shadows';
        }
        if (renderer.shadowMap.enabled !== settings.shadows) {
            renderer.shadowMap.enabled = settings.shadows;
            scene.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                const materials = Array.isArray(object.material)
                    ? object.material
                    : [object.material];
                for (const material of materials) material.needsUpdate = true;
            });
        }
        if (directionalLight.shadow.mapSize.width !== settings.shadowSize) {
            // WebGPU bind groups keep references to their light's depth
            // texture. Give a new shadow size a fresh light and render target.
            if (gpu && directionalLight.shadow.map) {
                const previous = directionalLight;
                directionalLight = previous.clone();
                scene.remove(previous, previous.target);
                scene.add(directionalLight, directionalLight.target);
                previous.dispose();
            } else if (!gpu) {
                directionalLight.shadow.map?.dispose();
                directionalLight.shadow.map = null;
            }
            directionalLight.shadow.mapSize.set(
                settings.shadowSize,
                settings.shadowSize
            );
        }
        renderer.shadowMap.needsUpdate = true;
    };
    scene.userData.measure = (/** @type {number} */ ms, airborne = false) => {
        if (automatic.sample(ms, airborne)) applyQuality();
    };
    const change = () => {
        if (qualitySelect instanceof HTMLSelectElement) {
            automatic.change(qualitySelect.value);
            applyQuality();
        }
    };
    qualitySelect?.addEventListener('change', change);
    const resize = () => {
        applyQuality();
        const rect = renderer.domElement.parentElement?.getBoundingClientRect();
        const width = rect?.width || window.innerWidth;
        const height = rect?.height || window.innerHeight;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
    };
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('pageshow', resize);
    scene.userData.detach = () => {
        fx?.dispose();
        timeSelect?.removeEventListener('change', changeTime);
        qualitySelect?.removeEventListener('change', change);
        window.removeEventListener('resize', resize);
        window.visualViewport?.removeEventListener('resize', resize);
        window.removeEventListener('pageshow', resize);
    };
    resize();

    return { scene, camera, renderer, controls };
}
