import { VIEW_FAR } from './visibility.js';
import { installWebGLPrecision } from './webglPrecision.js';
import {
    createAtmosphere,
    shadowRadius,
    shadowSoftness
} from './atmosphere.js';
import { timeOfDay } from './timeOfDay.js';
import { createWeatherLighting } from './weatherLighting.js';
import * as THREE from 'three';
import { getRenderQuality, flightPixelRatio } from './renderQuality.js';
import { flightQuality, MOBILE_SCALES } from './flightQuality.js';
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
 * @param {{ container: HTMLElement, mobileDisplay?: boolean, region: string, groundHeight: (x:number,z:number)=>number }} args
 * @returns {Promise<SceneContext>}
 */
export async function createScene({
    container,
    mobileDisplay = false,
    region,
    groundHeight
}) {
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
        VIEW_FAR
    );
    camera.position.set(10, 5, -120);

    const { renderer, gpu, legacy, shadows } = await flightBackend(() => {
        scene.userData.beforeRestart?.();
    });
    shadows?.installFog(scene);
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
            scene.userData.timeOfDay,
            scene.userData.runwayIntensity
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

    const directionalLight = new THREE.DirectionalLight(0xfff2c7, 1.75);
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
    if (!gpu) installWebGLPrecision(renderer, directionalLight);
    const sunOffset = new THREE.Vector3(70, 110, -80);
    const sunDirection = new THREE.Vector3();
    scene.userData.solar = {
        direction: sunDirection,
        sprite: sunSprite,
        sky: atmosphere.uniforms
    };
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
        shadows?.updateSkyline(sunOffset, directionalLight, hemisphereLight);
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

    const lighting = createWeatherLighting({
        atmosphere,
        scene,
        camera,
        renderer,
        originalLight,
        hemisphereLight,
        sunOffset,
        sunDirection,
        sunSprite,
        sun: () => directionalLight
    });
    scene.userData.setTimeOfDay = lighting.setTimeOfDay;
    scene.userData.updateAtmosphere = lighting.updateAtmosphere;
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
            if (scene.userData.transitionTime)
                scene.userData.transitionTime(mode);
            else scene.userData.setTimeOfDay(mode);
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
    const touch = mobileDisplay || matchMedia('(pointer: coarse)').matches;
    scene.userData.mobileDisplay = touch;
    const automatic = flightQuality(gpu, touch);
    const resolution = touch ? document.createElement('select') : null;
    const buffer = touch ? document.createElement('span') : null;
    if (resolution && buffer) {
        resolution.id = 'render-resolution';
        buffer.id = 'render-size';
        for (const scale of MOBILE_SCALES)
            resolution.add(new Option(scale + '×', String(scale)));
        resolution.value = String(automatic.resolution());
        const backend = document.createElement('span');
        backend.id = 'graphics-backend';
        backend.textContent = gpu ? 'WebGPU' : 'WebGL 2';
        qualitySelect?.after(backend, resolution, buffer);
    }
    const showSize = () => {
        const { width, height } = renderer.domElement;
        if (buffer) buffer.textContent = width + '×' + height;
    };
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
            flightPixelRatio(
                tier,
                settings.pixelRatio,
                window.devicePixelRatio,
                window.innerWidth * window.innerHeight,
                automatic.resolution()
            )
        );
        showSize();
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
            // ShadowNode resizes its own target before drawing on WebGPU.
            // Retain the light and depth texture identities so the receivers
            // keep their compiled graphs. WebGL needs a new render target.
            if (!gpu) {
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
    const changeResolution = () => {
        automatic.changeResolution(Number(resolution?.value));
        applyQuality();
    };
    resolution?.addEventListener('change', changeResolution);
    qualitySelect?.addEventListener('change', change);
    const size = new THREE.Vector2();
    const fitCanvas = () => {
        const rect = container.getBoundingClientRect();
        let width = rect.width || window.innerWidth;
        let height = rect.height || window.innerHeight;
        if (touch) {
            // During rotation 100dvh can still report the portrait height.
            // Keep the chase view inside the same viewport as the fixed HUD.
            width = Math.min(width, window.innerWidth);
            height = Math.min(height, window.innerHeight);
            if (!width || !height) return;
            renderer.getSize(size);
            if (
                size.x === width &&
                size.y === height &&
                camera.aspect === width / height
            )
                return;
        }
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        showSize();
    };
    const resize = () => {
        applyQuality();
        fitCanvas();
    };
    // The container can finish resizing after the last viewport event.
    const layout = touch ? new ResizeObserver(fitCanvas) : null;
    layout?.observe(container);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('pageshow', resize);
    scene.userData.detach = () => {
        layout?.disconnect();
        fx?.dispose();
        timeSelect?.removeEventListener('change', changeTime);
        qualitySelect?.removeEventListener('change', change);
        resolution?.removeEventListener('change', changeResolution);
        window.removeEventListener('resize', resize);
        window.visualViewport?.removeEventListener('resize', resize);
        window.removeEventListener('pageshow', resize);
    };
    resize();

    return { scene, camera, renderer, controls };
}
