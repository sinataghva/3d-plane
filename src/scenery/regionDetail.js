import { batchDistanceSq } from './localBatch.js';
import { CLOSE_BUILDING_RANGES } from './closeBuildingDetail.js';
/** Outer limits for local building detail across regions. */
export const REGIONAL_BUILDING_RANGES = Object.freeze({
    low: 3000,
    balanced: 6000,
    high: 10000
});

// Keep both backends on the same arrival curve. At 200 m/s this
// leaves over two seconds to resolve local facades on High.
export const BUILDING_FADE_START = 0.58;
export const DISTRICT_ARRIVAL_SECONDS = 0.82;
export const BUILDING_ARRIVAL_SECONDS = 1.6;

/** @param {import('three').MeshLambertMaterial} material
 * @param {boolean} [streamed] @param {boolean} [district] */
export function addRegionDistanceFade(
    material,
    streamed = false,
    district = false
) {
    const range = { value: REGIONAL_BUILDING_RANGES.high };
    material.userData.regionDetailRange = range;
    const clock = { value: 0 };
    if (streamed) {
        material.userData.buildingClock = clock;
        material.userData.buildingAltitudeMix = { value: 1 };
    }
    if (district) {
        material.userData.blockRange = { value: 0 };
        material.userData.focalPixels = { value: 0 };
    }
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        shader.uniforms.regionDetailRange = range;
        if (streamed) {
            shader.uniforms.buildingClock = clock;
            shader.uniforms.buildingAltitudeMix =
                material.userData.buildingAltitudeMix;
            shader.vertexShader =
                'attribute float buildingBorn; uniform float buildingClock; varying float vBuildingArrival;\n' +
                shader.vertexShader;
            shader.fragmentShader =
                'uniform float buildingAltitudeMix; varying float vBuildingArrival;\n' +
                shader.fragmentShader;
        }
        if (district) {
            shader.uniforms.blockRange = material.userData.blockRange;
            shader.uniforms.focalPixels = material.userData.focalPixels;
            shader.vertexShader =
                'attribute float buildingSize, blockLoaded; varying vec2 vBlock;\n' +
                shader.vertexShader;
            shader.fragmentShader =
                'uniform float blockRange,focalPixels; varying vec2 vBlock;\n' +
                shader.fragmentShader;
        }
        shader.vertexShader =
            'varying float vRegionDistance;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            streamed
                ? `#include <project_vertex>
                vRegionDistance = length(mvPosition.xyz);
                ${district ? 'vBlock = vec2(buildingSize, smoothstep(0.,1.2,buildingClock-blockLoaded));' : ''}
                vBuildingArrival = smoothstep(0.0, ${BUILDING_ARRIVAL_SECONDS}, buildingClock - buildingBorn);`
                : '#include <project_vertex>\nvRegionDistance = length(mvPosition.xyz);'
        );
        shader.fragmentShader =
            'uniform float regionDetailRange; varying float vRegionDistance;\n' +
            shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            `#include <alphatest_fragment>
            float coverage = 1.0 - smoothstep(regionDetailRange * ${BUILDING_FADE_START}, regionDetailRange, vRegionDistance);
            ${streamed ? 'coverage *= vBuildingArrival * buildingAltitudeMix;' : ''}
            float stipple = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            ${
                district
                    ? `float projected = vBlock.x*focalPixels/max(1.,vRegionDistance);
            float distant = smoothstep(.55, 3.2, projected)*vBlock.y*(1.-smoothstep(.62*blockRange,blockRange,vRegionDistance));
            if (stipple < coverage || stipple >= distant) discard;`
                    : 'if (coverage <= stipple) discard;'
            }`
        );
    };
    material.customProgramCacheKey = () =>
        key +
        (district
            ? '-district'
            : streamed
              ? '-stream-arrival-v1'
              : '-region-distance-v1');
}

/** @param {import('three').Group} terrain
 * @param {import('three').Vector3} position @param {string} quality @param {number} [time] */
export function updateRegionDetail(terrain, position, quality, time) {
    terrain.userData.updateNeighbourhoods?.(position, quality, time);
    const range =
        REGIONAL_BUILDING_RANGES[
            /** @type {keyof typeof REGIONAL_BUILDING_RANGES} */ (quality)
        ] || REGIONAL_BUILDING_RANGES.high;
    const detail = CLOSE_BUILDING_RANGES[
        quality === 'low' ? 'low' : quality === 'balanced' ? 'balanced' : 'high'
    ].map((n) => n * (terrain.userData.detailScale ?? 1));
    for (const child of terrain.children) {
        if (child.name !== 'Buildings · spatial batch') continue;
        const mesh =
            /** @type {import('three').Mesh<import('three').BufferGeometry, import('three').MeshLambertMaterial>} */ (
                child
            );
        const uniform = mesh.material.userData.regionDetailRange;
        const close = mesh.material.userData.closeBuildingRange;
        if (close) close.value = detail;
        if (!uniform) continue;
        uniform.value = range;
        const sphere = mesh.geometry.boundingSphere;
        if (!sphere) continue;
        const distance =
            Math.sqrt(batchDistanceSq(sphere.center, mesh.position, position)) -
            sphere.radius;
        mesh.visible = distance < range;
        mesh.castShadow = quality !== 'low' && distance < 1500;
    }
}
