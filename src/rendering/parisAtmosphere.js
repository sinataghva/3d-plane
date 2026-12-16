import * as THREE from 'three';
import { TIME_OF_DAY } from './timeOfDay.js';

const LIGHT = {
    day: {
        horizon: 0xa9bfd2,
        middle: 0x88b4de,
        zenith: 0x518ccd,
        density: 0.000165,
        bounce: 0x807971
    },
    sunset: {
        horizon: 0xc18f80,
        middle: 0x906f89,
        zenith: 0x394977,
        density: 0.000155,
        bounce: TIME_OF_DAY.sunset.groundLight
    },
    night: {
        horizon: TIME_OF_DAY.night.fog,
        middle: 0x101d38,
        zenith: 0x050c20,
        density: 0.000135,
        bounce: TIME_OF_DAY.night.groundLight
    }
};

// Three uses forward depth for fog, so looking away from a landmark clears
// the haze. Interpolate view coordinates, then square per pixel so even large
// ground triangles get the right distance. Only Paris uses exponential fog.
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
        'vFogDepth * vFogDepth',
        'dot(vFogPosition, vFogPosition)'
    );
}

// The horizon must follow the world, even in a steep bank. Project a box
// with camera rotation only and share its horizon colour with distant terrain.
export function createParisAtmosphere() {
    installRadialFog();
    const fog = new THREE.FogExp2(LIGHT.day.horizon, LIGHT.day.density);
    const uniforms = {
        horizon: { value: fog.color },
        middle: { value: new THREE.Color() },
        zenith: { value: new THREE.Color() }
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
    sky.name = 'Paris sky';
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    return {
        sky,
        fog,
        /** @param {keyof typeof LIGHT} mode */
        setTime(mode) {
            const light = LIGHT[mode];
            fog.color.setHex(light.horizon);
            fog.density = light.density;
            uniforms.middle.value.setHex(light.middle);
            uniforms.zenith.value.setHex(light.zenith);
            return light.bounce;
        }
    };
}

// Keep the small, sharp footprint when taxiing. Expand both the lateral
// coverage and the light's depth range as the aircraft leaves the ground.
/** @param {number} altitude */
export function parisShadowRadius(altitude) {
    return 140 + 910 * THREE.MathUtils.smoothstep(altitude, 10, 340);
}
