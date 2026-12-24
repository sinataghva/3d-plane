import * as THREE from 'three';
import {
    transparentLayer,
    transparentOrder
} from '../rendering/transparency.js';

const nozzle = new THREE.Vector3();

// Sort each active nozzle in the same camera-depth bands as clouds and
// smoke. This runs before Three builds its render list, with current matrices.
/** @param {THREE.Group} flame @param {THREE.Camera} camera */
export function orderJetPlumes(flame, camera) {
    if (!flame.visible) return;
    for (const plume of flame.children) {
        nozzle
            .setFromMatrixPosition(plume.matrixWorld)
            .applyMatrix4(camera.matrixWorldInverse);
        plume.renderOrder = transparentOrder(transparentLayer(-nozzle.z), true);
    }
}

// Project smooth ellipsoids along the view ray. This keeps the plume round
// end-on and soft in profile in one pass, without textures or ray marching.
const vertexShader = /* glsl */ `
varying vec3 local;
varying vec3 ray;
void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    // The aircraft has uniform scale. Transpose the view rotation to bring
    // the ray back into its frame. Local plume distance increases aft.
    vec3 direction = isOrthographic ? vec3(0.,0.,-1.) : view.xyz;
    ray = (direction * mat3(modelViewMatrix)) * vec3(-1.,1.,1.);
    local = position * vec3(-1.,1.,1.);
    gl_Position = projectionMatrix * view;
}
`;

const fragmentShader = /* glsl */ `
varying vec3 local;
varying vec3 ray;
uniform float power;
uniform float stretch;
uniform float pulse;
uniform float dark;

// In scaled coordinates the ellipsoid is a unit sphere. The nearest
// point on the forward ray gives a continuous falloff at every angle.
float glow(float center, float extent, float radius) {
    vec3 scale = vec3(1.0 / (extent * stretch), 1.0 / radius, 1.0 / radius);
    vec3 p = (local - vec3(center * stretch, 0., 0.)) * scale;
    vec3 d = ray * scale;
    float t = max(0., -dot(p,d) / dot(d,d));
    if (ray.x < 0.) t = min(t, local.x / -ray.x);
    p += d * t;
    float falloff = max(0., 1.0 - dot(p,p));
    return falloff * falloff;
}

void main() {
    float halo = glow(.28, 2.50, .76 + .22 * dark);
    float mantle = glow(.40, 2.58, .58);
    float trail = glow(1.52, 2.85, .36);
    float core = glow(.06, 1.62, .395);
    float knots = glow(1.25 + pulse, .54, .215)
                + .60 * glow(2.08 + pulse, .49, .165)
                + .28 * glow(2.81 + pulse, .42, .125);

    float heat = clamp(core * 1.6 + knots * .79, 0., 1.);
    vec3 colour = mix(vec3(.35,.21,1.), vec3(1.,.235,.066),
                      smoothstep(.04,.56,trail + core));
    colour = mix(colour, vec3(1.,.88,.56), heat);
    colour = mix(colour, vec3(1.,.995,.91), smoothstep(.52,.91,core));
    float density = (.21 + .22 * dark) * halo + .72 * mantle
                  + .72 * trail + .66 * core + .38 * knots;
    float opacity = clamp(density * (1. + .23 * dark), 0., 1.);
    gl_FragColor = vec4(colour, opacity * min(1.,power));
    #include <colorspace_fragment>
}
`;

/** A visual envelope only. The simulation still owns boost and thrust.
 * @param {THREE.Group} flame
 * @param {THREE.Vector3[]} [origins] Local nozzle positions within the flame group.
 * @param {number} [size] Uniform scale for the plume at each nozzle. */
export function createJetAfterburner(
    flame,
    origins = [new THREE.Vector3()],
    size = 1
) {
    const uniforms = {
        power: { value: 0 },
        stretch: { value: 1 },
        pulse: { value: 0 },
        dark: { value: 0 }
    };
    const material = new THREE.ShaderMaterial({
        name: 'Afterburner plume',
        uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        toneMapped: false
    });
    // Bounds include the longest ignition flare. Opaque aircraft geometry
    // occludes the effect. A hidden group incurs no draw when boost is off.
    const bounds = new THREE.BoxGeometry(5.5, 2, 2).translate(-2.75, 0, 0);
    // Share the envelope and GPU resources, but keep each plume anchored
    // at its own nozzle. Pulsation stretches the field inside these bounds.
    for (const origin of origins) {
        const mesh = new THREE.Mesh(bounds, material);
        mesh.position.copy(origin);
        mesh.scale.setScalar(size);
        mesh.onBeforeRender = (_renderer, scene) => {
            const mode = scene.userData.timeOfDay;
            uniforms.dark.value =
                scene.userData.afterburnerDark ??
                (mode === 'night' ? 1 : mode === 'sunset' ? 0.55 : 0);
        };
        flame.add(mesh);
    }
    let last = -Infinity,
        change = 0,
        active = false,
        level = 0,
        from = 0;
    /** @param {boolean} on @param {boolean} crashed @param {number} time */
    return (on, crashed, time) => {
        // Physics and rendering can sample the same frame with slightly
        // different timestamps. Start static views and resumed clocks settled.
        if (crashed || time - last > 0.35 || time < last - 0.1) {
            active = on && !crashed;
            level = from = active ? 1 : 0;
            change = time - 1;
        } else {
            time = Math.max(last, time);
            if (on !== active) {
                active = on;
                change = time;
                from = level;
            }
            const age = time - change;
            if (active) {
                const rise = THREE.MathUtils.smoothstep(age, 0, 0.1);
                const settle = THREE.MathUtils.smoothstep(age, 0.1, 0.24);
                level = from + (1 - from) * rise + 0.19 * rise * (1 - settle);
            } else {
                level = from * (1 - THREE.MathUtils.smoothstep(age, 0, 0.16));
            }
        }
        last = time;
        flame.visible = level > 0.001;
        if (!flame.visible) return;
        const shimmer =
            0.023 * Math.sin(time * 21) + 0.016 * Math.sin(time * 37);
        uniforms.power.value = level * (0.96 + shimmer);
        uniforms.stretch.value = (0.25 + 0.75 * level) * (1 + shimmer);
        uniforms.pulse.value = 0.054 * Math.sin(time * 17);
    };
}
