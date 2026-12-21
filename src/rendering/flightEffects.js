import { RenderPipeline } from 'three/webgpu';
import { pass, uv, vec4, renderOutput, smoothstep, mix } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

/** Only the primary camera uses the composite. Keep the range TV independent.
 * @param {any} renderer @param {import('three').Scene} scene @param {import('three').PerspectiveCamera} camera */
export function flightEffects(renderer, scene, camera) {
    const beauty = pass(scene, camera, { samples: 0 });
    const color = beauty.getTextureNode('output');
    const contact = ao(
        beauty.getTextureNode('depth'),
        /** @type {any} */ (null),
        camera
    );
    contact.radius.value = 1.68;
    contact.thickness.value = 1.1;
    // A metre-scale contact sample eventually covers less than one pixel.
    // Fade it before depth quantization creates screen-space bands on the ground.
    const occlusion = mix(
        contact.getTextureNode().r.mul(0.48).add(0.52),
        1,
        smoothstep(90, 260, beauty.getViewZNode().negate())
    );
    const glow = bloom(color, 0.14, 0.29, 1.15);
    const edge = uv().sub(0.5).length().pow(2).mul(0.29).oneMinus();
    const pipeline = new RenderPipeline(
        renderer,
        fxaa(
            renderOutput(
                vec4(color.rgb.mul(occlusion).add(glow.rgb).mul(edge), 1)
            )
        )
    );
    pipeline.outputColorTransform = false;
    return {
        render() {
            const ultra = scene.userData.tier === 'ultra';
            contact.resolutionScale = ultra ? 0.5 : 0.4;
            contact.samples.value = ultra ? 12 : 6;
            pipeline.render();
        },
        dispose() {
            pipeline.dispose();
            beauty.dispose();
            contact.dispose();
            glow.dispose();
        }
    };
}
