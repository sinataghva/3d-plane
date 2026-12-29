import * as tsl from 'three/tsl';
import { fromEye, texturePhase, windowXZ } from './viewPrecision.js';

const N = /** @type {any} */ (tsl);
const { texture, uniform, smoothstep, mix, vec2, vec3, float } = N;
const inverse = (/** @type {any} */ t) => float(1).sub(t);

/** Blue coverage on both sides of the seam uses the overview pigment.
 * @param {any} color */
function coverage(color) {
    return smoothstep(0.025, 0.121, color.g.sub(color.r)).mul(
        smoothstep(0.01, 0.13, color.b.sub(color.r))
    );
}

/** Carry just the grazing sky term through the coarse relief, without adding
 * textures or a mirror to that pass.
 * @param {any} mat @param {any} color @param {any} horizon */
export function oceanHorizon(mat, color, horizon) {
    const grazing = inverse(fromEye.normalize().y.abs()).pow(4);
    const strength = coverage(color).mul(grazing).mul(0.84);
    mat.colorNode = color.mul(inverse(strength));
    mat.emissiveNode = uniform(horizon.value).mul(strength);
}

/** Shade the existing sea triangles in place, including the terrain shadow
 * receiver. The mask and all surface motion use chart coordinates.
 * @param {any} mat @param {any} sea @param {Function} mirrors */
export function oceanSurface(mat, sea, mirrors) {
    const air = uniform(sea.weather),
        chop = air.x;
    const time = uniform(0).onRenderUpdate(() => sea.time.value);
    const land = mat.colorNode;
    const range = fromEye.xz.length();
    const st = windowXZ(sea.origin).div(3 * sea.span);
    const shore = texture(sea.mask, st);
    const local = inverse(smoothstep(2300, 3900, range));
    const valid = smoothstep(0.04, 0.37, shore.r.sub(0.5).abs()).mul(local);
    // Outside the 8 m mask, transition through the same coarse water
    // pigment as the geographic painter before reaching the relief mesh.
    const pigment = coverage(land);
    const water = mix(pigment, smoothstep(0.32, 0.68, shore.r), valid)
        .mul(
            inverse(smoothstep(0.7, 9, N.positionWorld.y.sub(sea.level).abs()))
        )
        .mul(inverse(smoothstep(5200, 14200, range)));
    oceanHorizon(mat, land, sea.sun.sky.horizon);
    const base = mat.colorNode,
        background = mat.emissiveNode;
    const bank = inverse(texture(sea.mask, st).level(4).r).mul(valid);
    const shallows = smoothstep(0.01, 0.48, bank);
    // Bend successive copies of the large swell in two directions. Anchor
    // the bends to the chart so the pattern stays put while climbing.
    const bend = texturePhase(1 / 690, 0.71, 0.82, -0.83, 0.33)
        .mul(2 * Math.PI)
        .sin()
        .mul(0.16);
    const swell = texture(
        sea.swell,
        texturePhase(1 / 264, 0.91, 0.41, -0.41, 0.91)
            .add(bend)
            .add(time.mul(vec2(0.012, 0.002)))
    );
    const waves = texture(
        sea.swell,
        texturePhase(1 / 59, 0.8, 0.6, -0.6, 0.8).add(
            time.mul(vec2(0.029, -0.006))
        )
    );
    const chopMap = texture(
        sea.swell,
        texturePhase(1 / 13, 0.97, -0.24, 0.24, 0.97).sub(
            time.mul(vec2(0.06, 0.018))
        )
    );
    const fine = chopMap.rg.sub(0.5);
    const wave = swell.rg
        .sub(0.5)
        .mul(0.69)
        .add(waves.rg.sub(0.5))
        .add(fine.mul(air.z.mul(0.35).add(0.45)));
    // Once hundreds of wave tiles fit in view, retain the broad sky
    // gradient and let the repeating crest pattern disappear.
    const detail = inverse(
        smoothstep(350, 1650, N.cameraPosition.y.sub(sea.level))
    ).mul(inverse(smoothstep(650, 5400, range)));
    const slope = wave.mul(chop.mul(0.25).add(0.265)).mul(detail);
    const normal = vec3(slope.x, 1, slope.y).normalize();
    const eye = fromEye.normalize();
    const reflected = N.reflect(eye, normal);
    const fresnel = inverse(normal.dot(eye.negate()).abs().saturate()).pow(4);
    const sky = sea.sun.sky;
    const h = reflected.y.max(0);
    const radiance = mix(
        mix(
            uniform(sky.horizon.value),
            uniform(sky.middle.value),
            smoothstep(0, 0.32, h)
        ),
        uniform(sky.zenith.value),
        smoothstep(0.18, 0.95, h)
    );
    const sheen = fresnel.mul(0.63).add(0.045);
    const sun = uniform(sea.sun.direction).normalize();
    const daylight = uniform(0).onRenderUpdate(
        () => sea.sun.sprite.material.opacity
    );
    const cosine = reflected.dot(sun).saturate();
    const footprint = N.fwidth(fromEye.xz).length();
    const broad = smoothstep(0.24, 4, footprint);
    const spec = cosine
        .pow(mix(620, 66, broad))
        .mul(mix(6, 0.4, broad))
        .add(cosine.pow(26).mul(0.13));
    const shine = radiance
        .mul(sheen)
        .add(uniform(sea.sun.sprite.material.color).mul(daylight).mul(spec));
    const crest = swell.b
        .mul(0.47)
        .add(waves.b.mul(0.53))
        .add(chopMap.a.sub(0.5).mul(0.24));
    const caps = smoothstep(0.694, 0.844, crest).mul(
        smoothstep(0.17, 0.95, chop).mul(detail)
    );
    const coast = smoothstep(
        0.04,
        0.48,
        inverse(texture(sea.mask, st).level(1).r)
    ).mul(valid);
    const foam = caps.add(coast.mul(smoothstep(0.18, 0.8, crest))).saturate();
    const tint = mix(
        vec3(0.012, 0.118, 0.165),
        vec3(0.042, 0.36, 0.33),
        shallows
    );
    mat.colorNode = mix(
        tint.mul(swell.b.sub(0.5).mul(0.36).mul(detail).add(1)),
        vec3(0.83, 0.94, 0.98),
        foam
    ).mul(inverse(sheen));
    mirrors(mat, sea.reflection, wave, fine, chop, fresnel, shine, true);
    mat.colorNode = mix(base, mat.colorNode, water);
    mat.emissiveNode = mix(background, mat.emissiveNode, water);
}
