import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { anchor } from '../rendering/localOrigin.js';
import { wakeMap, wakeGeometry } from '../effects/shipWake.js';
import { createShipping, updateShipping } from './gulfShipping.js';
import { shipDetail, shipScale, updateDetail } from './shipDetail.js';

const { smoothstep } = T.MathUtils;
const paint = [0xffffff, 0xe0ebff, 0xffdbbd, 0xb6ebe2, 0xc0c1cb].map((c) =>
    new T.Color(c).multiplyScalar(1.38)
);
const sizes = [1, 0.94, 0.88, 0.97, 0.91];
// Model coordinates. The red lens sits on the port side, negative Z.
const lights = {
    tanker: [
        [-118, 50, 0],
        [144, 27, 0],
        [-164, 14, 0],
        [-111, 32, -29],
        [-111, 32, 29]
    ],
    container: [
        [-74.3, 53, 0],
        [140, 25, 0],
        [-148, 17, 0],
        [-71, 39, -23],
        [-71, 39, 23]
    ]
};
const lamp = [0xfff1ba, 0xfff1ba, 0xfff1ba, 0xff2821, 0x27ff81].map((c) =>
    new T.Color(c).multiplyScalar(3)
);

/** @param {T.BufferGeometry} geometry @param {T.Material} material @param {number} capacity */
function batch(geometry, material, capacity) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, paint[0]);
    mesh.count = 0;
    return mesh;
}

/** @param {T.BufferGeometry} geometry @param {number} count @param {number} lod */
function hull(geometry, count, lod) {
    const material = new T.MeshLambertMaterial({ vertexColors: true });
    const inverse = lod === 1;
    material.userData.shipDetail = { inverse };
    material.customProgramCacheKey = () => 'ship-' + lod;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'attribute float shipDetail; varying float coverage;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\n coverage=shipDetail;'
            );
        shader.fragmentShader =
            'varying float coverage;\n' +
            shader.fragmentShader.replace(
                '#include <alphatest_fragment>',
                `
            float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
            if (grain ${inverse ? '<' : '>='} coverage) discard;
        `
            );
    };
    const fade = new T.InstancedBufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute('shipDetail', fade);
    const mesh = batch(geometry, material, count);
    mesh.userData.skipShore = lod === 2;
    return { mesh, fade, inverse };
}

/** @param {string} kind @param {number} count */
async function load(kind, count) {
    const { scene } = await loadModel(
        import.meta.env.BASE_URL + 'maritime/' + kind + '.glb'
    );
    return [0, 1, 2].map((lod) => {
        const obj = scene.getObjectByName('LOD' + lod);
        if (!(obj instanceof T.Mesh) || !obj.geometry.attributes.color)
            throw Error('Missing ship detail ' + kind + lod);
        obj.material.dispose();
        const draw = hull(obj.geometry, count, lod);
        draw.mesh.name = kind + ' LOD' + lod;
        return draw;
    });
}

/** @param {number} count @param {number} level */
export async function createShipTraffic(count, level) {
    const ships = createShipping(count);
    const details = ships.map(() => shipDetail());
    const [container, tanker] = await Promise.all([
        load('container', count),
        load('tanker', count)
    ]);
    const models = { container, tanker };
    const hulls = [...container, ...tanker];
    const group = new T.Group();
    group.name = 'Civilian shipping';
    const foam = wakeMap();
    const trails = batch(
        wakeGeometry(),
        new T.MeshBasicMaterial({
            map: foam,
            blending: T.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetUnits: -2
        }),
        count
    );
    trails.name = 'Bow waves and stern wash';
    trails.userData.skipShore = true;
    const lamps = batch(
        new T.IcosahedronGeometry(1),
        new T.MeshBasicMaterial({
            blending: T.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            toneMapped: false
        }),
        count * 5
    );
    lamps.name = 'Navigation lights';
    const batches = [...hulls.map((h) => h.mesh), trails, lamps];
    group.add(...batches);
    const matrix = new T.Matrix4(),
        local = new T.Matrix4(),
        colour = new T.Color();
    const triangles = hulls.map(
        ({ mesh: { geometry: g } }) =>
            (g.index?.count ?? g.attributes.position.count) / 3
    );
    const arrays = new Set();
    for (const mesh of batches) {
        const g = mesh.geometry;
        for (const a of [
            ...Object.values(g.attributes),
            g.index,
            mesh.instanceColor,
            mesh.instanceMatrix
        ])
            if (a) arrays.add(a.array.buffer);
    }
    const modelBytes = [...arrays].reduce(
        (n, a) => n + a.byteLength,
        foam.image.width * foam.image.height * 4
    );
    let elapsed = 0,
        first = true,
        visible = 0;
    return {
        group,
        ships,
        reset() {
            elapsed = 0;
            for (const state of details) state.distance = Infinity;
        },
        /** @param {number} dt */
        advance(dt) {
            elapsed += dt;
        },
        /** @param {T.Vector3} eye @param {number} pixels @param {boolean} standard @param {number} night */
        update(eye, pixels, standard, night) {
            const scale = shipScale(pixels, standard);
            updateShipping(ships, elapsed);
            group.position.set(anchor(eye.x), level, anchor(eye.z));
            for (const mesh of batches) mesh.count = 0;
            visible = 0;
            for (let i = 0; i < ships.length; i++) {
                const ship = ships[i],
                    state = details[i];
                const { x, z, yaw, id, kind } = ship;
                const d = Math.hypot(x - eye.x, level - eye.y, z - eye.z);
                updateDetail(state, d, scale);
                if (state.close + state.middle + state.far <= 0) continue;
                visible++;
                const size = sizes[id % sizes.length];
                matrix.makeRotationY(-yaw);
                matrix.scale(localScale.setScalar(size));
                matrix.setPosition(
                    x - group.position.x,
                    0,
                    z - group.position.z
                );
                const draws = models[kind];
                for (let j = 0; j < 3; j++) {
                    const density =
                        j === 0
                            ? state.close
                            : j === 1
                              ? state.middle
                              : state.far;
                    if (!density) continue;
                    const { mesh, fade, inverse } = draws[j];
                    mesh.setMatrixAt(mesh.count, matrix);
                    mesh.setColorAt(mesh.count, paint[(id * 3) % paint.length]);
                    fade.setX(mesh.count++, inverse ? 1 - density : density);
                }
                if (!ship.anchored && d < 6200 * scale) {
                    const stretch = kind === 'tanker' ? 1.1 : 1;
                    local.makeScale(stretch, 1, stretch);
                    trails.setMatrixAt(trails.count, local.premultiply(matrix));
                    const gain =
                        (1 - smoothstep(d / scale, 2400, 6200)) *
                        (1 - night * 0.93);
                    trails.setColorAt(
                        trails.count++,
                        colour.setRGB(0.37, 0.56, 0.63).multiplyScalar(gain)
                    );
                }
                if (night > 0.01 && d < 10000 * scale) {
                    const radius = Math.min(
                        13,
                        0.55 + (d / Math.max(250, pixels)) * 1.5
                    );
                    const gain =
                        night * (1 - smoothstep(d / scale, 5500, 10000));
                    for (let j = 0; j < 5; j++) {
                        if (ship.anchored && j > 1) continue;
                        const [a, b, c] = lights[kind][j];
                        local
                            .makeScale(radius, radius, radius)
                            .setPosition(a, b, c);
                        lamps.setMatrixAt(
                            lamps.count,
                            local.premultiply(matrix)
                        );
                        lamps.setColorAt(
                            lamps.count++,
                            colour.copy(lamp[j]).multiplyScalar(gain)
                        );
                    }
                }
            }
            for (const { fade, mesh } of hulls)
                if (mesh.count) fade.needsUpdate = true;
            for (const mesh of batches) {
                // Exercise each vertex layout under the initial loading screen.
                if (first && !mesh.count) {
                    mesh.setMatrixAt(0, local.makeTranslation(0, -90000, 0));
                    mesh.count = 1;
                }
                mesh.visible = mesh.count > 0;
                if (!mesh.visible) continue;
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
            first = false;
        },
        stats() {
            const lod = [0, 0, 0];
            let faces = 0;
            hulls.forEach(({ mesh }, i) => {
                lod[i % 3] += mesh.count;
                faces += mesh.count * triangles[i];
            });
            return {
                fleet: ships.length,
                shipSeconds: elapsed,
                shipsInRange: visible,
                shipLOD: lod,
                shipTriangles: faces,
                shipBytes: modelBytes,
                wakes: trails.count,
                shipLights: lamps.count
            };
        },
        dispose() {
            group.removeFromParent();
            for (const mesh of batches) {
                mesh.dispose();
                mesh.geometry.dispose();
                const material = /** @type {T.Material} */ (mesh.material);
                material.dispose();
            }
            foam.dispose();
        }
    };
}
const localScale = new T.Vector3();
