import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createParisJet } from '../../src/aircraft/parisJets.js';
import { TIME_OF_DAY } from '../../src/rendering/timeOfDay.js';

const $ = (id) => document.getElementById(id);
const buttons = [...document.querySelectorAll('[data-mode]')];
const stage = $('stage'),
    status = $('status');
const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.1, 300);
const controls = new OrbitControls(camera, stage);
controls.enablePan = false;
controls.minDistance = 2;
controls.maxDistance = 100;
controls.autoRotateSpeed = 1.25;
controls.addEventListener('start', () => {
    orbit(false);
    $('view').value = 'free';
});
const day = TIME_OF_DAY.day;
const sun = new T.DirectionalLight();
const fill = new T.HemisphereLight();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
    left: -9,
    right: 9,
    top: 9,
    bottom: -9,
    near: 0.1,
    far: 240
});
sun.shadow.normalBias = 0.012;
sun.shadow.bias = -0.00015;
// Each renderer owns its shadow texture. WebGL can dispose a shared map
// while the WebGPU effects pipeline still has it bound.
const gpuSun = sun.clone();
scene.add(fill, sun.target, gpuSun.target);
const views = {
    quarter: [0.74, 0.082, -1, 18.35],
    side: [0, 0.035, -1, 18.3],
    front: [1, 0.013, 0, 13.2],
    rear: [-1, 0.09, 0, 14.4],
    top: [0, 1, -0.0001, 18.6],
    belly: [0, -1, -0.0001, 18.6],
    cockpit: [0.3, 0.19, -1, 5.75]
};
let mode,
    renderer,
    pipeline,
    activeModel,
    initialFrame,
    last = 0,
    frames = 0,
    since = 0,
    request = 0;
let skyPromise, glbPromise, game, gpuPromise, webgl;
const loads = new Map();
let roll = -0.39;
let submitted = false;
const rendererOptions = { antialias: true, alpha: false };
const effects = $('effects').querySelector('input');

function fit() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (renderer) {
        renderer.setPixelRatio(Math.min(2, devicePixelRatio));
        renderer.setSize(innerWidth, innerHeight);
    }
    const view = $('view').value;
    if (views[view]) pose(view);
}
function pose(view) {
    const [x, y, z, span] = views[view];
    roll = view === 'quarter' ? -0.39 : 0;
    if (activeModel) activeModel.rotation.x = roll;
    const aspect = camera.aspect;
    const visibleHeight = Math.max(
        span / aspect,
        view === 'cockpit'
            ? 4.1
            : view === 'quarter'
              ? 10.8
              : view === 'side'
                ? 10.5
                : ['rear', 'front'].includes(view)
                  ? 11
                  : 18.5
    );
    const dist = visibleHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    controls.target.set(
        ...(view === 'cockpit' ? [3.5, 2, 0] : [0, 1.84, Math.sin(roll) * 1.55])
    );
    camera.position.set(x, y, z).setLength(dist).add(controls.target);
    controls.update();
}
function orbit(on) {
    controls.autoRotate = on;
    $('play').setAttribute('aria-pressed', String(on));
    $('play')
        .querySelector('path')
        .setAttribute('d', on ? 'M8 5v14M16 5v14' : 'M7 4v16l13-8z');
    if (on) $('view').value = 'free';
}
function reset() {
    orbit(false);
    $('view').value = 'quarter';
    pose('quarter');
}
function clean() {
    const hidden = document.body.classList.toggle('clean');
    $('hide').setAttribute(
        'aria-label',
        hidden ? 'Show controls' : 'Hide controls'
    );
}
function statsReset() {
    since = performance.now();
    frames = 0;
    $('fps').textContent = '—';
}
function draw() {
    if (mode === 'D' && effects.checked) pipeline.render();
    else renderer.render(scene, camera);
}
function animate(time) {
    requestAnimationFrame(animate);
    if (!mode || document.hidden) return;
    controls.update(Math.min(0.05, (time - last) / 1000));
    last = time;
    draw();
    // Wait for the browser to present the submitted frame before sampling.
    if (initialFrame && !submitted) {
        submitted = true;
        return;
    }
    if (initialFrame) {
        const ms = Math.round(performance.now() - initialFrame);
        loads.set(mode, ms);
        initialFrame = 0;
        $('load').textContent = ms + ' ms';
        statsReset();
    }
    if (time <= since) return;
    frames++;
    if (time - since >= 750) {
        $('fps').textContent = Math.round((1000 * frames) / (time - since));
        since = time;
        frames = 0;
    }
}

async function startGPU() {
    if (!navigator.gpu)
        throw Error(
            'WebGPU requires a compatible browser on localhost or HTTPS.'
        );
    const [
        { WebGPURenderer, RenderPipeline },
        { pass, uv, vec4, renderOutput },
        { bloom },
        { ao },
        { fxaa }
    ] = await Promise.all([
        import('three/webgpu'),
        import('three/tsl'),
        import('three/addons/tsl/display/BloomNode.js'),
        import('three/addons/tsl/display/GTAONode.js'),
        import('three/addons/tsl/display/FXAANode.js')
    ]);
    const gpu = new WebGPURenderer(rendererOptions);
    await gpu.init();
    if (!gpu.backend.isWebGPUBackend) {
        gpu.dispose();
        throw Error('WebGPU unavailable. The other three views use WebGL 2.');
    }
    // Reconstruct normals from a single-sample depth texture. WebGPU
    // disallows querying a mip level on a multisampled depth attachment.
    const beauty = pass(scene, camera, { samples: 0 });
    const color = beauty.getTextureNode('output');
    const occlusion = ao(beauty.getTextureNode('depth'), null, camera);
    occlusion.radius.value = 0.42;
    occlusion.thickness.value = 0.65;
    occlusion.resolutionScale = 0.75;
    const contact = occlusion.getTextureNode().r.mul(0.7).add(0.3);
    const glare = bloom(color, 0.18, 0.32, 1.03);
    const edge = uv().sub(0.5).length().pow(2).mul(0.39).oneMinus();
    pipeline = new RenderPipeline(
        gpu,
        fxaa(
            renderOutput(
                vec4(color.rgb.mul(contact).add(glare.rgb).mul(edge), 1)
            )
        )
    );
    pipeline.outputColorTransform = false;
    return gpu;
}

async function select(next) {
    const token = ++request;
    const started = performance.now();
    status.hidden = false;
    status.textContent = 'Preparing ' + next + '…';
    try {
        const detailed = next === 'C' || next === 'D';
        const [device, sky, model] = await Promise.all([
            next === 'D'
                ? (gpuPromise ??= startGPU())
                : (webgl ??= new T.WebGLRenderer(rendererOptions)),
            (skyPromise ??= new T.TextureLoader()
                .loadAsync(new URL('./sky.webp', import.meta.url).href)
                .then((map) => {
                    map.mapping = T.EquirectangularReflectionMapping;
                    map.colorSpace = T.SRGBColorSpace;
                    return map;
                })),
            detailed
                ? (glbPromise ??= new GLTFLoader()
                      .loadAsync(new URL('./rafale.glb', import.meta.url).href)
                      .then((g) => g.scene))
                : (game ??= createParisJet('rafale').airplane)
        ]);
        if (token !== request) return;
        if (!detailed) model.userData.jetParts.gear.visible = false;
        if (activeModel) scene.remove(activeModel);
        activeModel = model;
        scene.add(model);
        // Keep the game model and the Blender export in the same aircraft frame.
        model.pivot = null;
        model.rotation.x = roll;
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = o.receiveShadow = !o.material.transparent;
            for (const m of [o.material].flat())
                if (m.map) m.map.anisotropy = 4;
        });
        scene.background = sky;
        scene.backgroundIntensity = 0.83;
        const baseline = next === 'A';
        scene.environment = baseline ? null : sky;
        scene.environmentIntensity = 0.75;
        const light = next === 'D' ? gpuSun : sun;
        scene.remove(sun, gpuSun);
        scene.add(light);
        light.color.setHex(baseline ? day.sun : 0xffe6c6);
        light.intensity = baseline ? day.intensity : 3.8;
        light.position.fromArray(baseline ? day.offset : [-60, 72, -22]);
        fill.color.setHex(day.skyLight);
        fill.groundColor.setHex(day.groundLight);
        fill.intensity = baseline ? day.ambient : 0.25;
        renderer = device;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = baseline ? day.exposure : 0.98;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFShadowMap;
        fit();
        stage.replaceChildren(renderer.domElement);
        mode = next;
        submitted = false;
        initialFrame = loads.has(mode) ? 0 : started;
        $('load').textContent = initialFrame ? '—' : loads.get(mode) + ' ms';
        $('backend').textContent = mode === 'D' ? 'WebGPU' : 'WebGL 2';
        $('effects').hidden = mode !== 'D';
        buttons.forEach((b) =>
            b.setAttribute('aria-pressed', String(b.dataset.mode === mode))
        );
        draw();
        status.hidden = true;
        statsReset();
        document.body.dataset.mode = mode;
        history.replaceState(null, '', '#' + mode);
    } catch (error) {
        if (token !== request) return;
        const message = error.message;
        if (next === 'D') {
            gpuPromise = null;
            if (!mode) await select('C');
        }
        status.hidden = false;
        status.textContent = message;
        setTimeout(() => {
            if (status.textContent === message && mode) status.hidden = true;
        }, 4500);
    }
}

buttons.forEach((b) => (b.onclick = () => select(b.dataset.mode)));
$('view').onchange = () => {
    orbit(false);
    pose($('view').value);
};
$('play').onclick = () => orbit(!controls.autoRotate);
$('hide').onclick = clean;
$('reset').onclick = reset;
effects.onchange = statsReset;
stage.addEventListener('click', () => {
    if (document.body.classList.contains('clean')) clean();
});
addEventListener('keydown', (e) => {
    if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target instanceof HTMLSelectElement
    )
        return;
    const key = e.key.toUpperCase();
    if (/^[ABCD]$/.test(key)) select(key);
    if (key === 'R') reset();
    if (key === 'H') clean();
    if (key === ' ' && e.target === document.body) {
        e.preventDefault();
        orbit(!controls.autoRotate);
    }
});
addEventListener('resize', fit);
document.addEventListener('visibilitychange', statsReset);
fit();
requestAnimationFrame(animate);
select(/^#[ABCD]$/.test(location.hash) ? location.hash.slice(1) : 'C');
