import { FADE_START, FADE_END, CLEAR_FACTOR } from './visibility.js';
import * as THREE from 'three';
import { TIME_OF_DAY } from './timeOfDay.js';

// Paris and Saint-Cyr share the temperate defaults. A region can tune a
// single time of day without replacing the sky shader or the lighting model.
/** @type {Record<string, Partial<Record<keyof typeof TIME_OF_DAY, {horizon: number, density: number}>>>} */
const regionalHaze = {
    luxeuil: {
        day: { horizon: 0xb0c6d6, density: 0.00013 },
        sunset: { horizon: 0xc99785, density: 0.000135 }
    },
    tehran: {
        day: { horizon: 0xc5bcb1, density: 0.000145 },
        sunset: { horizon: 0xc78c71, density: 0.00015 },
        night: { horizon: 0x202c40, density: 0.00014 }
    }
};

// Three uses forward depth for fog, so looking away from a landmark clears
// the haze. Interpolate view coordinates, then square per pixel so even large
// ground triangles get the right distance.
function installRadialFog() {
    const chunks = THREE.ShaderChunk;
    if (chunks.fog_vertex.includes('vFogPosition')) return;
    const varying = `
        #if defined(USE_FOG) && defined(FOG_EXP2)
            varying vec3 vFogPosition;
        #endif
    `;
    chunks.fog_pars_vertex += varying;
    chunks.fog_pars_fragment += varying;
    chunks.fog_vertex += `
        #if defined(USE_FOG) && defined(FOG_EXP2)
            vFogPosition = mvPosition.xyz;
        #endif
    `;
    chunks.fog_fragment = chunks.fog_fragment.replace(
        /float fogFactor = 1\.0 - exp\([^;]+;/,
        `float rangeM = length(vFogPosition);
        float extinction = fogDensity * rangeM;
        float fogFactor = mix(1.0 - exp(-extinction * extinction), 1.0,
            smoothstep(${FADE_START}.0, ${FADE_END}.0, rangeM));`
    );
}

// The horizon must follow the world, even in a steep bank. Project a box
// with camera rotation only and share its horizon colour with distant terrain.
/** @param {string} region */
export function createAtmosphere(region) {
    installRadialFog();
    const haze = regionalHaze[region];
    const day = haze?.day ?? TIME_OF_DAY.day;
    const fog = new THREE.FogExp2(day.horizon, day.density * CLEAR_FACTOR);
    const uniforms = {
        horizon: { value: fog.color },
        middle: { value: new THREE.Color(TIME_OF_DAY.day.middle) },
        zenith: { value: new THREE.Color(TIME_OF_DAY.day.zenith) }
    };
    const sky = new THREE.Mesh(
        new THREE.BoxGeometry(2, 2, 2),
        new THREE.ShaderMaterial({
            uniforms,
            side: THREE.BackSide,
            depthWrite: false,
            toneMapped: false,
            vertexShader: `
                varying vec3 direction;
                void main() {
                    direction = position;
                    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
                    gl_Position = p.xyww;
                }`,
            fragmentShader: `
                varying vec3 direction;
                uniform vec3 horizon, middle, zenith;
                void main() {
                    float h = max(0.0, normalize(direction).y);
                    vec3 sky = mix(horizon, middle, smoothstep(0.0, 0.32, h));
                    sky = mix(sky, zenith, smoothstep(0.18, 0.95, h));
                    gl_FragColor = vec4(sky, 1.0);
                    #include <colorspace_fragment>
                }`
        })
    );
    sky.name = 'World sky';
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    /** @param {keyof typeof TIME_OF_DAY} mode */
    function palette(mode) {
        const light = TIME_OF_DAY[mode];
        const air = mode === 'afternoon' ? day : (haze?.[mode] ?? light);
        const horizon = new THREE.Color(air.horizon);
        if (mode === 'afternoon') horizon.lerp(new THREE.Color(0xf4c799), 0.42);
        return {
            horizon,
            density: air.density,
            middle: new THREE.Color(light.middle),
            zenith: new THREE.Color(light.zenith)
        };
    }
    return {
        sky,
        fog,
        uniforms,
        palette,
        /** @param {keyof typeof TIME_OF_DAY} mode */
        setTime(mode) {
            const colors = palette(mode);
            fog.color.copy(colors.horizon);
            fog.density = colors.density * CLEAR_FACTOR;
            uniforms.middle.value.copy(colors.middle);
            uniforms.zenith.value.copy(colors.zenith);
        }
    };
}

// Keep the small, sharp footprint when taxiing. Expand both the lateral
// coverage and the light's depth range as the aircraft leaves the ground.
/** @param {number} altitude */
export function shadowRadius(altitude) {
    return 140 + 910 * THREE.MathUtils.smoothstep(altitude, 10, 340);
}

// PCF samples a radius in shadow-map texels. Grow the penumbra in metres,
// accounting for the changing map footprint. Limit the spread so that the
// fixed sample pattern stays dense even on lower resolution maps.
/** @param {number} altitude @param {number} texelMetres */
export function shadowSoftness(altitude, texelMetres) {
    const height = Math.max(0, altitude);
    return 1 + Math.min(1.65, (0.008 * height) / texelMetres);
}
