import { Matrix4, Vector2, Vector3 } from 'three';
import * as tsl from 'three/tsl';

const N = /** @type {any} */ (tsl);

// Compose the view after applying batch-local instance/skin deformations.
// Only change the object-to-view input. Keep Three's instance normal handling,
// world-space queries and renderer-wide highPrecision flag untouched. WebGL
// already calculates this same product in WebGLRenderer.renderObject.
/** @param {any} renderer */
export function installViewPrecision(renderer) {
    renderer.contextNode.value.modelViewMatrix = N.highpModelViewMatrix;
}

// Convert a view-space point to a world-aligned displacement (w = 0).
// The camera's chart translation never participates in this multiplication.
export const fromEye = N.cameraWorldMatrix.mul(N.vec4(N.positionView, 0)).xyz;

/** A stored world projection can be older than the current camera. Compose
 * it with the current eye in double precision before projecting view points.
 * @param {Matrix4} projection */
export function projectView(projection) {
    const matrix = N.uniform(new Matrix4()).onRenderUpdate(
        (/** @type {any} */ { camera }, /** @type {any} */ self) =>
            self.value.multiplyMatrices(projection, camera.matrixWorld)
    );
    return matrix.mul(N.vec4(N.positionView, 1));
}

// Repeating textures use a small varying and a wrapped phase. Wrapping the
// phase only (never the varying) preserves derivatives and filtering.
/** @param {number} scale @param {number} [xx] @param {number} [xz]
 * @param {number} [zx] @param {number} [zz] */
export function texturePhase(scale, xx = 1, xz = 0, zx = 0, zz = 1) {
    const phase = N.uniform(new Vector2()).onRenderUpdate(
        (/** @type {any} */ { camera }, /** @type {any} */ self) => {
            const m = camera.matrixWorld.elements;
            return self.value.set(
                ((m[12] * xx + m[14] * xz) * scale) % 1,
                ((m[12] * zx + m[14] * zz) * scale) % 1
            );
        }
    );
    const p = fromEye.xz;
    return N.vec2(p.x.mul(xx).add(p.y.mul(xz)), p.x.mul(zx).add(p.y.mul(zz)))
        .mul(scale)
        .add(phase);
}

// Directional light only. Preserve Three's clipping, depth bias and PCF.
// The standard world-position lookup loses precision on both shadow edges
// and normal bias. Combine the two matrices before the Float32 upload.
/** @param {any} light @param {WeakSet<object>} raised @param {any} offset */
export function sunShadow(light, raised, offset) {
    // Three r184 derives a directional light's direction by subtracting its
    // target from its position in the shader. Encode this pair relative to
    // the target. Leave both scene poses intact for the light camera.
    const target = new Vector3();
    N.lightPosition(light).onRenderUpdate(
        (/** @type {any} */ _, /** @type {any} */ self) =>
            self.value
                .setFromMatrixPosition(light.matrixWorld)
                .sub(target.setFromMatrixPosition(light.target.matrixWorld))
    );
    N.lightTargetPosition(light).onRenderUpdate(
        (/** @type {any} */ _, /** @type {any} */ self) =>
            self.value.set(0, 0, 0)
    );
    const node = N.shadow(light);
    // The shore pass hides the aircraft and runs before the flight view.
    // Let it sample the last complete shadow map. Updating here would use
    // this frame's one sun pass without the aircraft on every mirror refresh.
    const updateShadow = node.updateBefore.bind(node);
    node.updateBefore = (/** @type {any} */ frame) => {
        if (!frame.camera.userData.shorePass) updateShadow(frame);
    };
    const original = node.setupShadowCoord.bind(node);
    const shadow = light.shadow;
    const projection = projectView(shadow.matrix);
    const direction = N.uniform(shadow.matrix);
    const bias = N.uniform(0).onRenderUpdate(() => shadow.normalBias);
    // ShadowNode caches the graph across receivers. Resolve the optional
    // surface offset when each material builds its own shader.
    const delta = N.Fn((/** @type {any} */ builder) => {
        const normal = N.normalWorld;
        const d = normal.mul(bias);
        return raised.has(builder.material)
            ? d.add(offset.mul(N.smoothstep(0.72, 0.96, normal.y.abs())))
            : d;
    })();
    node.setupShadowCoord = (/** @type {any} */ builder) =>
        original(builder, projection.add(direction.mul(N.vec4(delta, 0))));
    return node;
}

// Ray marching in object space needs the eye before conversion to float.
/** @returns {any} */
export function localEye() {
    const inverse = new Matrix4();
    return N.uniform(new Vector3()).onObjectUpdate(
        (/** @type {any} */ { camera, object }, /** @type {any} */ self) =>
            self.value
                .setFromMatrixPosition(camera.matrixWorld)
                .applyMatrix4(inverse.copy(object.matrixWorld).invert())
    );
}

// Chart-aligned samplers need world phase, but their small local UVs should
// not be computed by subtracting two chart-scale floats.
/** @param {{x:number,y:number}} origin @param {number} [unit] */
export function windowXZ(origin, unit = 1) {
    const delta = N.uniform(new Vector2()).onRenderUpdate(
        (/** @type {any} */ { camera }, /** @type {any} */ self) => {
            const m = camera.matrixWorld.elements;
            return self.value.set(
                m[12] - origin.x * unit,
                m[14] - origin.y * unit
            );
        }
    );
    return fromEye.xz.add(delta);
}
