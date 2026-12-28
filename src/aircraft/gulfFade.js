// Reuse flightNodes' complementary masks on WebGPU. Match the same screen
// grain on WebGL so the two opaque surfaces never fight for a pixel.
/** @param {import('three').Material} material @param {boolean} gpu
 * @param {boolean} far @param {{value:number}} [change] Omit for parked instances. */
export function gulfFade(material, gpu, far, change) {
    material.userData.aircraftFade = { far, change };
    if (gpu) return;
    material.customProgramCacheKey = () =>
        'gulf-fade-' + (change ? 'rig-' : 'instance-') + far;
    material.onBeforeCompile = (shader) => {
        if (change) shader.uniforms.detailAmount = change;
        else {
            shader.vertexShader =
                'attribute float aircraftDetail; varying float detailAmount;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>\ndetailAmount = aircraftDetail;'
                );
        }
        shader.fragmentShader =
            (change ? 'uniform' : 'varying') +
            ' float detailAmount;\n' +
            shader.fragmentShader.replace(
                '#include <clipping_planes_fragment>',
                `#include <clipping_planes_fragment>
                 float grain = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
                 if (grain ${far ? '<' : '>='} detailAmount) discard;`
            );
    };
}
