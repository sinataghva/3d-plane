import * as T from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import * as tsl from 'three/tsl';

const N = /** @type {any} */ (tsl);
const HEAT_LAYER = 25;

/** A small depth-tested patch behind the active nozzles. Copy just this
 * rectangle of the current linear colour buffer, before tone mapping.
 * @param {T.Scene} scene @param {T.WebGLRenderer} renderer
 * @param {T.PerspectiveCamera} camera @param {T.Group} flame
 * @param {import('../flight/physics.js').PlaneState} state
 * @param {{value:number}} clock Shared pausable effects clock */
export function engineHeat(scene, renderer, camera, flame, state, clock) {
    const image = new T.FramebufferTexture(384, 224);
    image.type = T.HalfFloatType;
    image.magFilter = image.minFilter = T.LinearFilter;
    const size = N.vec2(image.image.width, image.image.height);
    const origin = N.uniform(new T.Vector2()),
        start = N.uniform(new T.Vector2()),
        end = N.uniform(new T.Vector2());
    const time = N.uniform(0),
        gain = N.uniform(0),
        depth = N.uniform(0),
        haze = N.uniform(0);
    const pixel = N.screenCoordinate.xy;
    const axis = end.sub(start),
        delta = pixel.sub(start);
    const along = delta.dot(axis).div(axis.dot(axis).max(1));
    const radius = axis.length().mul(along.clamp().mul(0.19).add(0.08)).max(3);
    const edge = delta.sub(axis.mul(along)).length().div(radius);
    const weight = N.smoothstep(0, 0.1, along)
        .mul(N.smoothstep(0.32, 1, along).oneMinus())
        .mul(N.smoothstep(0, 1, edge).oneMinus());
    const cell = N.vec3(
        along.mul(18).sub(time.mul(5)),
        pixel.y.mul(0.062),
        time.mul(2)
    );
    const noise = N.vec2(
        N.mx_noise_float(cell),
        N.mx_noise_float(cell.mul(1.47).add(9))
    );
    const flow = noise.mul(weight).mul(gain);
    const coord = pixel.sub(origin).add(flow).div(size).clamp(0.001, 0.999);
    const colour = N.texture(image, coord).rgb;
    const m = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false
    });
    // Limit rasterization to the patch and fade at its edges, including at
    // extreme zoom or when the tail exits the viewport.
    const corners = origin.add(N.uv().mul(size)).div(N.screenSize);
    m.vertexNode = N.vec4(
        corners.mul(N.vec2(2, -2)).add(N.vec2(-1, 1)),
        depth,
        1
    );
    const margin = N.min(coord, coord.oneMinus());
    m.colorNode = N.mix(
        colour,
        N.vec3(0.08, 0.075, 0.07),
        weight.mul(haze).mul(noise.x.add(0.65).clamp())
    );
    m.opacityNode = N.smoothstep(0, 0.06, N.min(margin.x, margin.y)).mul(
        N.smoothstep(0, 0.045, weight)
    );
    const mesh = new T.Mesh(new T.PlaneGeometry(), m);
    m.side = T.DoubleSide;
    m.forceSinglePass = true;
    mesh.name = 'Jet exhaust refraction';
    mesh.userData.skipShore = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 10000;
    mesh.layers.set(HEAT_LAYER);
    camera.layers.enable(HEAT_LAYER);
    mesh.onBeforeRender = (r) => {
        r.copyFramebufferToTexture(image, origin.value);
    };
    scene.add(mesh);
    const a = new T.Vector3(),
        b = new T.Vector3(),
        v = new T.Vector3();
    return {
        update() {
            mesh.visible = false;
            const power = state.enginePower ?? 0;
            const { width: w, height: h } = renderer.domElement;
            if (
                state.isCrashed ||
                power < 0.08 ||
                !flame.parent?.visible ||
                !flame.children.length ||
                w < 384 ||
                h < 224
            )
                return;
            camera.updateMatrixWorld();
            flame.updateWorldMatrix(true, true);
            a.setScalar(0);
            for (const outlet of flame.children)
                a.add(v.setFromMatrixPosition(outlet.matrixWorld));
            a.divideScalar(flame.children.length);
            b.set(-1, 0.025, 0)
                .transformDirection(flame.matrixWorld)
                .multiplyScalar(10)
                .add(a);
            a.project(camera);
            b.project(camera);
            if (
                a.z < 0 ||
                a.z > 1 ||
                b.z < 0 ||
                b.z > 1 ||
                Math.abs(a.x) > 1.3 ||
                Math.abs(a.y) > 1.35
            )
                return;
            const from = start.value.set(
                (a.x + 1) * w * 0.5,
                (1 - a.y) * h * 0.5
            );
            const to = end.value.set((b.x + 1) * w * 0.5, (1 - b.y) * h * 0.5);
            const length = from.distanceTo(to);
            if (length < 11) return;
            origin.value.lerpVectors(from, to, 0.38);
            origin.value.x = Math.floor(
                T.MathUtils.clamp(origin.value.x - 192, 0, w - 384)
            );
            origin.value.y = Math.floor(
                T.MathUtils.clamp(origin.value.y - 112, 0, h - 224)
            );
            depth.value = a.z;
            time.value = clock.value;
            gain.value =
                Math.min(11, length * 0.046) *
                T.MathUtils.smoothstep(length, 11, 45) *
                (0.24 + 0.76 * power) *
                (state.afterburner ? 1.27 : 1);
            // A short, dark transient during spool-up on the Phantom only.
            haze.value =
                state.aircraft === 'phantom' && !state.afterburner
                    ? 0.32 *
                      T.MathUtils.smoothstep(state.thrust - power, 0.08, 0.28)
                    : 0;
            mesh.visible = true;
        },
        dispose() {
            camera.layers.disable(HEAT_LAYER);
            mesh.removeFromParent();
            mesh.geometry.dispose();
            m.dispose();
            image.dispose();
        }
    };
}
