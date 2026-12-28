import { Matrix4, ShaderChunk } from 'three';

// WebGLRenderer already sends a CPU-composed modelViewMatrix, including
// instances. Its sun receiver still projects a float32 world position. Use
// the same view-space input as the WebGPU receiver for that one lookup.
// Keep the original shadow chunk (including point/spot lights) everywhere
// else. Do not edit the process-wide ShaderChunk or the light's matrix.
const sunChunk = ShaderChunk.shadowmap_vertex.replace(
    'directionalShadowMatrix[ i ] * shadowWorldPosition',
    'sunFromView * mvPosition + directionalShadowMatrix[ i ] * vec4(shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0.0)'
);

/** @param {import('three').WebGLRenderer} renderer
 * @param {import('three').DirectionalLight} sun */
export function installWebGLPrecision(renderer, sun) {
    const projection = new Matrix4();
    const seen = new WeakSet();
    const draw = renderer.renderBufferDirect;
    let frame = -1;
    /** @type {import('three').Camera | undefined} */
    let previous;
    // The flight has one shadow-casting directional light. Hook the direct
    // draw after shadow updates and before first program selection, including
    // streamed meshes. No additional scene walk or copies of static buffers.
    renderer.renderBufferDirect = function (
        camera,
        scene,
        geometry,
        material,
        object,
        group
    ) {
        if (camera !== sun.shadow.camera && !('isShaderMaterial' in material)) {
            if (previous !== camera || frame !== renderer.info.render.frame) {
                previous = camera;
                frame = renderer.info.render.frame;
                projection.multiplyMatrices(
                    sun.shadow.matrix,
                    camera.matrixWorld
                );
            }
            if (!seen.has(material)) {
                seen.add(material);
                const compile = material.onBeforeCompile;
                const key = material.customProgramCacheKey();
                material.customProgramCacheKey = () => key + '-sun-view';
                material.onBeforeCompile = function (shader, backend) {
                    compile.call(this, shader, backend);
                    if (
                        !shader.vertexShader.includes(
                            '#include <shadowmap_vertex>'
                        )
                    )
                        return;
                    shader.uniforms.sunFromView = { value: projection };
                    shader.vertexShader =
                        'uniform mat4 sunFromView;\n' +
                        shader.vertexShader.replace(
                            '#include <shadowmap_vertex>',
                            sunChunk
                        );
                };
            }
        }
        draw.call(this, camera, scene, geometry, material, object, group);
    };
}
