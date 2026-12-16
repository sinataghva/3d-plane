import { createParisAtmosphere, parisShadowRadius } from './parisAtmosphere.js';
import { TIME_OF_DAY, timeOfDay } from './timeOfDay.js';
import * as THREE from 'three';
import { getRenderQuality } from './renderQuality.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * @typedef {object} SceneContext
 * @property {THREE.Scene} scene
 * @property {THREE.PerspectiveCamera} camera
 * @property {THREE.WebGLRenderer} renderer
 * @property {OrbitControls} controls
 */

/**
 * @returns {THREE.CanvasTexture | THREE.Color}
 */
function createSkyBackground(colors = TIME_OF_DAY.day.sky) {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;

    const context = canvas.getContext('2d');
    if (!context) {
        return new THREE.Color(0xd8ecff);
    }

    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(0.48, colors[1]);
    gradient.addColorStop(0.72, colors[2]);
    gradient.addColorStop(1, colors[3]);

    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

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
 * @param {{ container: HTMLElement, parisGround?: (x:number,z:number)=>number }} args
 * @returns {SceneContext}
 */
export function createScene({ container, parisGround }) {
    const scene = new THREE.Scene();
    const atmosphere = parisGround ? createParisAtmosphere() : null;
    if (atmosphere) scene.add(atmosphere.sky);
    scene.fog = atmosphere?.fog ?? new THREE.Fog(0xd9edf7, 2400, 12000);
    const sunSprite = createSunSprite();
    scene.add(sunSprite);

    const camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        18000
    );
    camera.position.set(10, 5, -120);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);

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
    const sunOffset = new THREE.Vector3(70, 110, -80);
    const sunDirection = new THREE.Vector3();
    scene.userData.followSun = (
        /** @type {THREE.Vector3} */ position,
        /** @type {THREE.Vector3} */ cameraPosition = camera.position
    ) => {
        let scale = 1;
        if (parisGround) {
            const radius = parisShadowRadius(
                position.y - parisGround(position.x, position.z)
            );
            const shadow = directionalLight.shadow;
            const lens = shadow.camera;
            scale = radius / 140;
            if (lens.right !== radius) {
                lens.left = lens.bottom = -radius;
                lens.top = lens.right = radius;
                lens.far = 280 * scale;
                lens.updateProjectionMatrix();
                shadow.normalBias = 0.18 * scale;
            }
        }
        directionalLight.position
            .copy(position)
            .addScaledVector(sunOffset, scale);
        directionalLight.target.position.copy(position);
        // The sprite represents the distant sky, so translation cannot change
        // its bearing or apparent size. Keep the light's shadow anchor separate.
        sunSprite.position.copy(cameraPosition).add(sunDirection);
    };

    scene.userData.setTimeOfDay = (/** @type {unknown} */ value) => {
        const mode = timeOfDay(value),
            preset = TIME_OF_DAY[mode];
        if (!atmosphere) {
            if (scene.background instanceof THREE.Texture)
                scene.background.dispose();
            scene.background = createSkyBackground(preset.sky);
            scene.fog?.color.setHex(preset.fog);
        }
        hemisphereLight.color.setHex(preset.skyLight);
        hemisphereLight.groundColor.setHex(
            atmosphere?.setTime(mode) ?? preset.groundLight
        );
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
        sunSprite.position.copy(camera.position).add(sunDirection);
        sunSprite.material.color.setHex(mode === 'day' ? 0xffffff : preset.sun);
        renderer.toneMappingExposure = preset.exposure;
        scene.userData.timeOfDay = mode;
        scene.traverse((object) => {
            if (
                object instanceof THREE.Mesh &&
                !Array.isArray(object.material) &&
                object.material.userData.townNightIntensity
            )
                object.material.userData.townNightIntensity.value =
                    mode === 'day' ? 0 : mode === 'sunset' ? 0.65 : 1.4;
            if (object.name === 'Decorative runway night lights')
                object.visible = mode !== 'day';
            if (
                object.name === 'Alborz with snow-capped Damavand' &&
                object instanceof THREE.Mesh &&
                object.material instanceof THREE.MeshBasicMaterial
            )
                object.material.color.setHex(
                    mode === 'day'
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
    if (params.has('visual')) selectedTime = timeOfDay(params.get('time'));
    scene.userData.setTimeOfDay(selectedTime);
    if (timeSelect instanceof HTMLSelectElement) {
        timeSelect.value = selectedTime;
        timeSelect.addEventListener('change', () => {
            const mode = timeOfDay(timeSelect.value);
            scene.userData.setTimeOfDay(mode);
            try {
                localStorage.setItem('plane-time-of-day', mode);
            } catch {
                /* Optional persistence. */
            }
        });
    }

    const qualitySelect = document.getElementById('graphics-quality');
    // A phone's 2x framebuffer and 2048px shadow map consume substantial GPU
    // memory, which can cause iOS to discard the standalone web process.
    let quality = matchMedia('(pointer: coarse) and (max-width: 900px)').matches
        ? 'balanced'
        : 'high';
    try {
        const saved = localStorage.getItem('plane-graphics-quality');
        if (saved && ['low', 'balanced', 'high'].includes(saved))
            quality = saved;
    } catch {
        /* Storage may be disabled. */
    }
    // Keep screenshot fixtures independent of a user's persisted graphics setting.
    if (new URLSearchParams(location.search).has('visual')) quality = 'high';
    const applyQuality = () => {
        const settings = getRenderQuality(quality, window.devicePixelRatio);
        scene.userData.quality = quality;
        renderer.setPixelRatio(settings.pixelRatio);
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
            directionalLight.shadow.map?.dispose();
            directionalLight.shadow.map = null;
            directionalLight.shadow.mapSize.set(
                settings.shadowSize,
                settings.shadowSize
            );
        }
        renderer.shadowMap.needsUpdate = true;
    };
    applyQuality();
    if (qualitySelect instanceof HTMLSelectElement) {
        qualitySelect.value = quality;
        qualitySelect.addEventListener('change', () => {
            quality = qualitySelect.value;
            applyQuality();
            try {
                localStorage.setItem('plane-graphics-quality', quality);
            } catch {
                /* Optional persistence. */
            }
        });
    }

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
    resize();

    return { scene, camera, renderer, controls };
}
