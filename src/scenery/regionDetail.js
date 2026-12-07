import { CLOSE_BUILDING_RANGES } from './closeBuildingDetail.js';
/** Tehran's dense city uses bounded building detail; other regions are unchanged. */
export const TEHRAN_BUILDING_RANGES = Object.freeze({
    low: 3000,
    balanced: 6000,
    high: 10000
});

/** @param {import('three').MeshLambertMaterial} material
 * @param {boolean} [streamed] */
export function addRegionDistanceFade(material, streamed = false) {
    const range = { value: TEHRAN_BUILDING_RANGES.high };
    material.userData.regionDetailRange = range;
    const clock = { value: 0 };
    if (streamed) {
        material.userData.buildingClock = clock;
        material.userData.buildingAltitudeMix = { value: 1 };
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
        shader.vertexShader =
            'varying float vRegionDistance;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            streamed
                ? `#include <project_vertex>
                vRegionDistance = length((modelMatrix * vec4(transformed, 1.0)).xz - cameraPosition.xz);
                vBuildingArrival = smoothstep(0.0, 0.8, buildingClock - buildingBorn);`
                : '#include <project_vertex>\nvRegionDistance = length(mvPosition.xyz);'
        );
        shader.fragmentShader =
            'uniform float regionDetailRange; varying float vRegionDistance;\n' +
            shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            `#include <alphatest_fragment>
            float coverage = 1.0 - smoothstep(regionDetailRange * 0.75, regionDetailRange, vRegionDistance);
            ${streamed ? 'coverage *= vBuildingArrival * buildingAltitudeMix;' : ''}
            float stipple = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (coverage <= stipple) discard;`
        );
    };
    material.customProgramCacheKey = () =>
        key + (streamed ? '-stream-arrival-v1' : '-region-distance-v1');
}

/** @param {import('three').Group} terrain
 * @param {import('three').Vector3} position @param {string} quality @param {number} [time] */
export function updateRegionDetail(terrain, position, quality, time) {
    terrain.userData.updateNeighbourhoods?.(position, quality, time);
    const range =
        TEHRAN_BUILDING_RANGES[
            /** @type {keyof typeof TEHRAN_BUILDING_RANGES} */ (quality)
        ] || TEHRAN_BUILDING_RANGES.high;
    for (const child of terrain.children) {
        if (child.name !== 'Buildings · spatial batch') continue;
        const mesh =
            /** @type {import('three').Mesh<import('three').BufferGeometry, import('three').MeshLambertMaterial>} */ (
                child
            );
        const uniform = mesh.material.userData.regionDetailRange;
        if (!uniform) continue;
        uniform.value = range;
        const close = mesh.material.userData.closeBuildingRange;
        if (close)
            close.value =
                quality === 'low'
                    ? CLOSE_BUILDING_RANGES.low
                    : CLOSE_BUILDING_RANGES[
                          quality === 'balanced' ? 'balanced' : 'high'
                      ];
        const sphere = mesh.geometry.boundingSphere;
        if (!sphere) continue;
        const distance = sphere.center.distanceTo(position) - sphere.radius;
        mesh.visible = distance < range;
        mesh.castShadow = quality !== 'low' && distance < 1500;
    }
}
