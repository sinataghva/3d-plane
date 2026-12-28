import * as THREE from 'three';
import { createCloudField, cloudDensity } from './cloudField.js';
import {
    TRANSPARENT_LAYERS,
    transparentLayer,
    transparentOrder
} from '../rendering/transparency.js';

/** Regional cloud banks, distributed independently of the airfield.
 * @param {number} [seed]
 */
export function createCloudLayout(seed = 417) {
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const span = 28000;
    const puffs = [];
    for (let row = 0; row < 14; row++) {
        for (let col = 0; col < 14; col++) {
            const x = ((col + random()) / 14 - 0.5) * span;
            const z = ((row + random()) / 14 - 0.5) * span;
            const y = 420 + random() * 480;
            const breadth = 450 + random() * 650;
            const depth = 180 + random() * 300;
            const angle = random() * Math.PI * 2;
            const count = 10 + Math.floor(random() * 8);
            for (let i = 0; i < count; i++) {
                const a = (random() - 0.5) * breadth;
                const b = (random() - 0.5) * depth;
                const radius = breadth * (0.16 + random() * 0.17);
                // A shared flat base with taller billows toward the center.
                const rise =
                    (1 - (Math.abs(a) / breadth) * 2) * (45 + random() * 150);
                puffs.push({
                    x: x + a * Math.cos(angle) - b * Math.sin(angle),
                    z: z + a * Math.sin(angle) + b * Math.cos(angle),
                    y: y + rise,
                    width: radius * 2,
                    height: radius * (0.9 + random() * 0.55),
                    opacity: 0.52 + random() * 0.28,
                    variant: Math.floor(random() * 4)
                });
            }
        }
    }
    // Sparse high, stretched cloud banks add variation above the cumulus layer.
    for (let i = 0; i < 48; i++) {
        puffs.push({
            x: (random() - 0.5) * span,
            z: (random() - 0.5) * span,
            y: 1150 + random() * 450,
            width: 900 + random() * 1200,
            height: 100 + random() * 130,
            opacity: 0.25 + random() * 0.15,
            variant: Math.floor(random() * 4)
        });
    }
    return { span, puffs };
}

/** Atmosphere selection is independent of the region and its terrain.
 * @param {THREE.Scene} scene @param {THREE.WebGLRenderer} renderer
 * @param {THREE.PerspectiveCamera} camera @param {boolean} compact */
export async function addWeatherClouds(scene, renderer, camera, compact) {
    if (scene.userData.gpu) {
        const { cloudVolume } = await import('./cloudVolume.js');
        // SceneContext exposes the common renderer as WebGLRenderer.
        const gpu = /** @type {import('three/webgpu').WebGPURenderer} */ (
            /** @type {unknown} */ (renderer)
        );
        return cloudVolume(scene, gpu, camera, compact);
    }
    return addClouds(scene, createCloudTexture(), createCloudField());
}

// Stable jittered candidates for the WebGL renderer. Sample the shared
// weather volume only for visible candidates, after wrapping on the wind.
function createWeatherLayout() {
    const span = 28000,
        cells = 72,
        puffs = [];
    let seed = 381;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < cells; i++)
        for (let j = 0; j < cells; j++)
            for (let k = 0; k < 2; k++) {
                puffs.push({
                    x: ((i + random()) / cells - 0.5) * span,
                    z: ((j + random()) / cells - 0.5) * span,
                    y: 0.095 + 0.38 * k + 0.35 * random(),
                    width: 640 + 350 * random(),
                    height: 240 + 180 * random(),
                    opacity: 0.82,
                    variant: Math.floor(random() * 4)
                });
            }
    return { span, puffs };
}

/** Four soft, irregular silhouettes, generated locally without image downloads. */
function createCloudTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cloud texture unavailable');
    let seed = 771;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (let variant = 0; variant < 4; variant++) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(variant * 256, 0, 256, 256);
        ctx.clip();
        for (let i = 0; i < 28; i++) {
            const x = variant * 256 + 128 + (random() - 0.5) * 105;
            const y = 128 + (random() - 0.5) * 74;
            const radius = 25 + random() * 46;
            const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
            gradient.addColorStop(0, 'rgba(255,255,255,.36)');
            gradient.addColorStop(0.45, 'rgba(255,255,255,.26)');
            gradient.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = gradient;
            ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }
        ctx.restore();
    }
    // Add coherent, fine density fluctuations inside each cloud silhouette.
    if (ctx.getImageData) {
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        // A sum of diagonal waves leaves a crosshatch on large, nearby
        // clouds. Bake seeded value noise at independent scales instead.
        for (const [step, amplitude] of [
            [48, 0.26],
            [22, 0.15],
            [10, 0.065],
            [5, 0.025]
        ]) {
            const stride = Math.ceil(canvas.width / step) + 1;
            const field = Float32Array.from(
                { length: stride * (Math.ceil(canvas.height / step) + 1) },
                () => (random() * 2 - 1) * amplitude
            );
            const ease = (/** @type {number} */ t) => t * t * (3 - 2 * t);
            for (let y = 0; y < canvas.height; y++) {
                const v = ease((y % step) / step);
                for (let x = 0; x < canvas.width; x++) {
                    const u = ease((x % step) / step);
                    const i =
                        Math.floor(y / step) * stride + Math.floor(x / step);
                    const a = field[i] + u * (field[i + 1] - field[i]);
                    const b =
                        field[i + stride] +
                        u * (field[i + stride + 1] - field[i + stride]);
                    image.data[(y * canvas.width + x) * 4 + 3] *=
                        1 + a + v * (b - a);
                }
            }
        }
        // Keep the atlas border transparent across mip transitions.
        for (let y = 0; y < 256; y++)
            for (let x = 0; x < canvas.width; x++) {
                const edge = Math.min(x % 256, 255 - (x % 256), y, 255 - y);
                image.data[(y * canvas.width + x) * 4 + 3] *=
                    THREE.MathUtils.smoothstep(edge, 3, 20);
            }
        ctx.putImageData(image, 0, 0);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return texture;
}

/** WebGPU keeps each puff in a fixed vertex slot. Only the sorted index
 * lists change as puffs move between smoke layers.
 * @param {ReturnType<typeof createCloudLayout>['puffs']} puffs */
function cloudVertices(puffs) {
    const centers = [],
        offsets = [],
        uv = [],
        opacity = [],
        variants = [];
    for (const p of puffs) {
        for (const [u, v] of [
            [0, 1],
            [1, 1],
            [0, 0],
            [1, 0]
        ]) {
            centers.push(p.x, p.y, p.z);
            offsets.push((u - 0.5) * p.width, (v - 0.5) * p.height);
            uv.push(u, v);
            opacity.push(p.opacity);
            variants.push(p.variant);
        }
    }
    return {
        position: new THREE.Float32BufferAttribute(centers, 3),
        cloudOffset: new THREE.Float32BufferAttribute(offsets, 2),
        uv: new THREE.Float32BufferAttribute(uv, 2),
        cloudOpacity: new THREE.Float32BufferAttribute(opacity, 1),
        cloudVariant: new THREE.Float32BufferAttribute(variants, 1)
    };
}

/** Soft billboards grouped by camera depth to blend with smoke.
 * Wind wrapping happens beyond the visible region.
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} [texture]
 * @param {Uint8Array} [field] Shared weather density for WebGL.
 */
export function addClouds(scene, texture = createCloudTexture(), field) {
    const { span, puffs } = field ? createWeatherLayout() : createCloudLayout();
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        uniforms: {
            cloudTint: { value: new THREE.Color(0xffffff) },
            cloudMap: { value: texture },
            windOffset: { value: new THREE.Vector2() },
            observer: { value: new THREE.Vector2() },
            span: { value: span }
        },
        vertexShader: `
            attribute float cloudOpacity;
            attribute float cloudVariant;
            uniform vec2 windOffset;
            uniform vec2 observer;
            uniform float span;
            varying vec2 cloudUv;
            varying float opacity;
            varying float distanceToCloud;
            varying float forwardDepth;
            void main() {
                vec3 center = instanceMatrix[3].xyz;
                center.xz = mod(center.xz + windOffset - observer + span * .5,span) - span * .5;
                vec4 viewCenter = modelViewMatrix * vec4(center,1.0);
                distanceToCloud = length(viewCenter.xyz);
                forwardDepth = -viewCenter.z;
                vec2 size = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
                viewCenter.xy += position.xy * size;
                gl_Position = projectionMatrix * viewCenter;
                cloudUv = vec2((uv.x + cloudVariant) / 4.0, uv.y);
                opacity = cloudOpacity;
            }`,
        fragmentShader: `
            uniform sampler2D cloudMap;
            uniform vec3 cloudTint;
            varying vec2 cloudUv;
            varying float opacity;
            varying float distanceToCloud;
            varying float forwardDepth;
            void main() {
                float alpha = texture2D(cloudMap,cloudUv).a * opacity;
                alpha *= smoothstep(15.0,165.0,forwardDepth);
                alpha *= 1.0-smoothstep(7500.0,12500.0,distanceToCloud);

                vec3 shade = mix(vec3(.65,.73,.80),vec3(1.0,.98,.94),smoothstep(.12,.82,cloudUv.y));
                gl_FragColor = vec4(shade * cloudTint,alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    const clouds = new THREE.Group();
    clouds.name = 'Regional wind-driven clouds';
    const vertices = scene.userData.gpu ? cloudVertices(puffs) : null;
    function createLayer() {
        if (vertices) {
            const geometry = new THREE.BufferGeometry();
            for (const [name, attr] of Object.entries(vertices))
                geometry.setAttribute(name, attr);
            geometry.setIndex(
                new THREE.BufferAttribute(
                    new Uint16Array(puffs.length * 6),
                    1
                ).setUsage(THREE.DynamicDrawUsage)
            );
            geometry.setDrawRange(0, 0);
            return new THREE.Mesh(geometry, material);
        }
        const geometry = new THREE.PlaneGeometry(1, 1);
        for (const name of ['cloudOpacity', 'cloudVariant'])
            geometry.setAttribute(
                name,
                new THREE.InstancedBufferAttribute(
                    new Float32Array(puffs.length),
                    1
                ).setUsage(THREE.DynamicDrawUsage)
            );
        const mesh = new THREE.InstancedMesh(geometry, material, puffs.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        return mesh;
    }
    // Bound instance storage for the denser WebGL field.
    const stride = field ? 16 : 1;
    const counts = new Uint32Array(TRANSPARENT_LAYERS / stride);
    const layers = Array.from({ length: counts.length }, (_, layer) => {
        const mesh = createLayer();
        mesh.frustumCulled = false;
        mesh.renderOrder = transparentOrder(layer * stride);
        clouds.add(mesh);
        return mesh;
    });
    scene.add(clouds);
    const point = new THREE.Vector3();
    const visible = /** @type {number[]} */ ([]);
    const depths = new Float64Array(puffs.length);
    const farFirst = (/** @type {number} */ a, /** @type {number} */ b) =>
        depths[b] - depths[a];
    const transform = new THREE.Object3D();
    const wrap = (/** @type {number} */ n) =>
        ((((n + span / 2) % span) + span) % span) - span / 2;
    let elapsed = 0;
    const mist = new THREE.Color();
    const heights = new Float32Array(puffs.length);
    const strengths = new Float32Array(puffs.length);
    return {
        dispose() {
            clouds.removeFromParent();
            for (const mesh of layers) {
                mesh.geometry.dispose();
                if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
            }
            material.dispose();
            texture.dispose();
        },
        /** @param {number} delta @param {THREE.Camera} camera @param {import('./cloudField.js').CloudWeather} [weather] */
        update(delta, camera, weather) {
            camera.updateMatrixWorld();
            const position = camera.position;
            elapsed += Math.max(0, Math.min(delta, 0.25));
            if (!field) elapsed %= span * 10;
            const east = elapsed * (field ? 4 : 3);
            material.uniforms.windOffset.value.set(wrap(east), wrap(-elapsed));
            clouds.visible = !weather || weather.cover > 0.001;
            if (!clouds.visible) return;
            if (field && weather && scene.fog instanceof THREE.FogExp2) {
                // Atmosphere resets both values before each frame. Keep the
                // whiteout continuous as the closest sprites fade away.
                const fog = cloudDensity(
                    field,
                    weather,
                    position.x - east,
                    position.y,
                    position.z + elapsed
                );
                scene.fog.color.lerp(
                    mist
                        .copy(material.uniforms.cloudTint.value)
                        .multiplyScalar(0.78),
                    fog
                );
                scene.fog.density += fog * 0.009;
            }
            // The shader yields a wrapped offset, never an absolute XZ. Keep
            // the same world phase as CPU culling without large float uniforms.
            clouds.position.set(position.x, 0, position.z);
            material.uniforms.observer.value.set(
                wrap(position.x),
                wrap(position.z)
            );
            counts.fill(0);
            // Cull before touching instance buffers. Keep the same back-to-front
            // order within and across batches as their depth boundaries move.
            const projection = camera.projectionMatrix.elements;
            const sx = Math.abs(projection[0]),
                sy = Math.abs(projection[5]);
            visible.length = 0;
            for (let i = 0; i < puffs.length; i++) {
                const p = puffs[i];
                const x = wrap(p.x + east - position.x) + position.x;
                const y =
                    field && weather ? weather.base + p.y * weather.depth : p.y;
                const z = wrap(p.z - elapsed - position.z) + position.z;
                point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
                const depth = -point.z;
                if (
                    depth <= 15 ||
                    point.lengthSq() > 13500 ** 2 ||
                    Math.abs(point.x * sx - projection[8] * depth) >
                        depth + p.width * sx * 0.55 ||
                    Math.abs(point.y * sy - projection[9] * depth) >
                        depth + p.height * sy * 0.55
                )
                    continue;
                const strength =
                    field && weather
                        ? cloudDensity(field, weather, x - east, y, z + elapsed)
                        : 1;
                if (strength < 0.01) continue;
                heights[i] = y;
                strengths[i] = strength * p.opacity;
                depths[i] = depth;
                visible.push(i);
            }
            visible.sort(farFirst);
            for (const i of visible) {
                const layer = Math.floor(transparentLayer(depths[i]) / stride);
                const mesh = layers[layer];
                const index = counts[layer]++;
                if (!(mesh instanceof THREE.InstancedMesh)) {
                    const dst = mesh.geometry.index?.array;
                    if (!dst) continue;
                    const j = 6 * index,
                        k = 4 * i;
                    dst[j] = k;
                    dst[j + 1] = k + 2;
                    dst[j + 2] = k + 1;
                    dst[j + 3] = k + 2;
                    dst[j + 4] = k + 3;
                    dst[j + 5] = k + 1;
                    continue;
                }
                const p = puffs[i];
                transform.position.set(p.x, heights[i], p.z);
                transform.scale.set(p.width, p.height, 1);
                transform.updateMatrix();
                mesh.setMatrixAt(index, transform.matrix);
                mesh.geometry.attributes.cloudOpacity.setX(index, strengths[i]);
                mesh.geometry.attributes.cloudVariant.setX(index, p.variant);
            }
            for (let layer = 0; layer < layers.length; layer++) {
                const mesh = layers[layer],
                    count = counts[layer];
                mesh.visible = count > 0;
                if (!(mesh instanceof THREE.InstancedMesh)) {
                    mesh.geometry.setDrawRange(0, count * 6);
                    if (count && mesh.geometry.index) {
                        const index = mesh.geometry.index;
                        index.clearUpdateRanges();
                        index.addUpdateRange(0, count * 6);
                        index.needsUpdate = true;
                    }
                    continue;
                }
                mesh.count = count;
                if (!mesh.visible) continue;
                for (const attribute of [
                    mesh.instanceMatrix,
                    mesh.geometry.attributes.cloudOpacity,
                    mesh.geometry.attributes.cloudVariant
                ]) {
                    if (!(attribute instanceof THREE.BufferAttribute)) continue;
                    attribute.clearUpdateRanges();
                    attribute.addUpdateRange(
                        0,
                        mesh.count * attribute.itemSize
                    );
                    attribute.needsUpdate = true;
                }
            }
        }
    };
}
