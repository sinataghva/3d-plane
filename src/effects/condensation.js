import { setAnchor } from '../rendering/localOrigin.js';
import * as T from 'three';

/** @typedef {import('./weatherEffects.js').FlightState} FlightState */
/** @typedef {import('./weatherEffects.js').Weather} Weather */
const smooth = T.MathUtils.smoothstep;
const count = 128;
// Local wing edge, span and nozzle centres in the same frame as the flight mesh.
const profiles = {
    mirage: {
        tip: -4.18,
        height: 1,
        span: 4.55,
        wing: 1,
        root: 1.9,
        exit: -6.36,
        y: 1.54,
        z: 0
    },
    phantom: {
        tip: -5.32,
        height: 1.2,
        span: 5.82,
        wing: 0.65,
        root: 1.6,
        exit: -8.37,
        y: 0.9,
        z: 0.65
    },
    rafale: {
        tip: -4.88,
        height: 1.51,
        span: 5.4,
        wing: 1.55,
        root: 1.35,
        exit: -6.48,
        y: 1.46,
        z: 0.72
    }
};

/** One tile of feathered vapor, shared across both backends. */
function mistTexture() {
    const w = 128,
        h = 64,
        pixels = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
            const x = (i / w) * Math.PI * 2,
                e = (j / (h - 1)) * 2 - 1;
            const wave =
                0.1 * Math.sin(x * 5 + e * 2) +
                0.066 * Math.cos(x * 13 - e * 5) +
                0.043 * Math.sin(x * 26 + e * 9);
            const a =
                Math.exp(-5.4 * (e + wave) ** 2) *
                (1 - smooth(Math.abs(e), 0.76, 1));
            const k = (j * w + i) * 4;
            pixels[k] = pixels[k + 1] = pixels[k + 2] = 255;
            pixels[k + 3] = 255 * a * (0.85 + 0.14 * Math.sin(x * 7 + e * 2));
        }
    const map = new T.DataTexture(pixels, w, h);
    map.wrapS = T.RepeatWrapping;
    map.magFilter = map.minFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
}

/** One draw for both wings, their tip vortices and the cold exhaust.
 * @param {T.Scene} scene */
function makeMist(scene) {
    const n = (count + 1) * 2 * 4 + 32 * 2 * 8;
    const position = new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(
        T.DynamicDrawUsage
    );
    const uv = new T.BufferAttribute(new Float32Array(n * 2), 2).setUsage(
        T.DynamicDrawUsage
    );
    const color = new T.BufferAttribute(new Float32Array(n * 4), 4).setUsage(
        T.DynamicDrawUsage
    );
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setAttribute('uv', uv);
    const indices = new T.BufferAttribute(new Uint16Array(n * 3), 1).setUsage(
        T.DynamicDrawUsage
    );
    geometry.setIndex(indices);
    const map = mistTexture();
    const material = new T.MeshBasicMaterial({
        map,
        vertexColors: true,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'Jet condensation';
    mesh.userData.skipShore = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3.12;
    scene.add(mesh);
    const axis = new T.Vector3(),
        eye = new T.Vector3();
    let vertex = 0,
        index = 0,
        start = 0;
    return {
        mesh,
        /** @param {T.Camera} camera @param {number} night */
        begin(camera, night) {
            eye.copy(camera.position);
            setAnchor(mesh.position, eye);
            material.opacity = 1 - night * 0.76;
            vertex = index = start = 0;
        },
        strip() {
            start = vertex;
        },
        /** @param {T.Vector3} pos @param {T.Vector3} forward @param {number} width @param {number} opacity @param {number} u */
        point(pos, forward, width, opacity, u) {
            axis.subVectors(eye, pos)
                .cross(forward)
                .normalize()
                .multiplyScalar(width);
            const v = vertex;
            const x = pos.x - mesh.position.x,
                y = pos.y - mesh.position.y,
                z = pos.z - mesh.position.z;
            position.setXYZ(v, x - axis.x, y - axis.y, z - axis.z);
            position.setXYZ(v + 1, x + axis.x, y + axis.y, z + axis.z);
            uv.setXY(v, u, 0);
            uv.setXY(v + 1, u, 1);
            color.setXYZW(v, 0.91, 0.95, 1, opacity);
            color.setXYZW(v + 1, 1, 1, 1, opacity);
            if (v > start) {
                indices.setXYZ(index, v - 2, v, v - 1);
                indices.setXYZ(index + 3, v - 1, v, v + 1);
                index += 6;
            }
            vertex += 2;
        },
        finish() {
            geometry.setDrawRange(0, index);
            mesh.visible = index > 0;
            for (const a of [position, color, uv, indices])
                a.needsUpdate = true;
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
            map.dispose();
        }
    };
}

/** @param {T.Scene} scene @param {T.Group} plane @param {string} aircraft */
export function createCondensation(scene, plane, aircraft) {
    const p = profiles[/** @type {keyof typeof profiles} */ (aircraft)];
    if (!p) return;
    const path = Array.from({ length: count }, () => ({
        transform: new T.Matrix4(),
        time: 0,
        vapor: 0,
        ice: 0
    }));
    const pos = new T.Vector3(),
        forward = new T.Vector3(),
        previous = new T.Vector3();
    /** @type {ReturnType<typeof makeMist>|undefined} */
    let mist;
    let now = 0,
        index = 0,
        size = 0,
        lastIce = -Infinity,
        lastVapor = -Infinity,
        vapor = 0;
    return {
        /** @param {number} dt @param {T.Camera} camera @param {Weather} weather @param {FlightState} state @param {boolean} cockpit */
        update(dt, camera, weather, state, cockpit) {
            now += dt;
            if (mist) mist.mesh.visible = false;
            if (
                !state.isAirborne ||
                state.isCrashed ||
                previous.distanceToSquared(plane.position) >
                    Math.max(45, dt * 720) ** 2
            ) {
                size = 0;
                vapor = 0;
                lastIce = lastVapor = -Infinity;
            }
            previous.copy(plane.position);
            if (!state.isAirborne || state.isCrashed) return;
            // Illustrative temperature lapse rate with a cold upper layer. Bank
            // alone never causes mist: use actual positive G from jet physics.
            const y = state.position.y,
                speed = state.speed * 60,
                temp = Math.max(-56, 15 - (6.5 * y) / 1000);
            const target =
                smooth(weather.waterRH, 0.76, 0.95) *
                smooth(state.gForce ?? 1, 1.3, 4) *
                smooth(speed, 70, 130) *
                (1 - smooth(y, 2800, 5700));
            vapor += (target - vapor) * (1 - Math.exp(-dt * 12));
            const ice =
                (1 - smooth(temp, -48, -36)) *
                smooth(weather.iceRH, 0.87, 1.06) *
                smooth(speed, 40, 90) *
                smooth(state.enginePower ?? state.thrust, 0.1, 0.48);
            if (ice > 0.003) lastIce = now;
            if (vapor > 0.003) lastVapor = now;
            if (!size && ice < 0.003 && vapor < 0.003) return;
            plane.updateWorldMatrix(true, false);
            if (!size || now - path[index].time >= 1 / 60 - 1e-5) {
                index = (index + 1) % count;
                const sample = path[index];
                sample.transform.copy(plane.matrixWorld);
                sample.time = now;
                sample.vapor = vapor;
                sample.ice = ice;
                size = Math.min(count, size + 1);
            }
            while (size) {
                const sample = path[(index - size + 1 + count) % count];
                if (
                    (sample.ice > 0.003 && now - sample.time < 2) ||
                    (sample.vapor > 0.003 && now - sample.time < 0.19)
                )
                    break;
                size--;
            }
            if (
                !size ||
                cockpit ||
                !plane.visible ||
                camera.position.distanceToSquared(plane.position) > 1600 ** 2
            )
                return;
            mist ??= makeMist(scene);
            mist.begin(camera, weather.night);
            for (const sign of [-1, 1]) {
                if (vapor > 0.003) {
                    forward.set(1, 0, 0).transformDirection(plane.matrixWorld);
                    for (let m = 0; m < 4; m++) {
                        mist.strip();
                        for (let j = 0; j < 32; j++) {
                            const q = j / 31,
                                x = p.root - q * 9.5 - 0.55 * m,
                                z =
                                    sign *
                                    p.span *
                                    (0.21 + 0.096 * m + q * (0.37 - 0.056 * m)),
                                s = x * 1.3 + now * 17 + m;
                            const swell = Math.sin(q * Math.PI);
                            pos.set(
                                x,
                                p.wing +
                                    0.11 +
                                    0.35 * swell +
                                    0.053 * Math.sin(s + sign),
                                z
                            ).applyMatrix4(plane.matrixWorld);
                            mist.point(
                                pos,
                                forward,
                                (0.36 + 0.61 * swell) *
                                    (1 + 0.12 * Math.sin(s)),
                                0.176 *
                                    vapor *
                                    smooth(q, 0.02, 0.28) *
                                    (1 - smooth(q, 0.31, 1)),
                                s * 0.043
                            );
                        }
                    }
                }
                for (const cold of [false, true]) {
                    const lifetime = cold ? 2 : 0.19;
                    if (now - (cold ? lastIce : lastVapor) >= lifetime)
                        continue;
                    mist.strip();
                    for (let j = 0; j <= size; j++) {
                        const sample = path[(index - j + 1 + count) % count];
                        const age = j ? now - sample.time : 0;
                        if (age > lifetime) break;
                        if (j && age === 0) continue;
                        const transform = j
                            ? sample.transform
                            : plane.matrixWorld;
                        forward.set(1, 0, 0).transformDirection(transform);
                        if (cold) {
                            const width = 1.5 + age * 5;
                            const s = (now - age) * 15 + sign;
                            pos.set(
                                p.exit,
                                p.y,
                                sign *
                                    (p.z +
                                        smooth(age, 0.03, 0.24) *
                                            (1.75 + age * 1.1))
                            ).applyMatrix4(transform);
                            pos.y +=
                                width *
                                    (0.11 * Math.sin(s) +
                                        0.05 * Math.cos(s * 2.7)) -
                                age * 3;
                            const alpha =
                                (j ? sample.ice : ice) *
                                smooth(age, 0.025, 0.13) *
                                (1 - smooth(age, 1.2, 2));
                            mist.point(
                                pos,
                                forward,
                                width * (1 + 0.11 * Math.sin(s)),
                                0.88 * alpha,
                                s * 0.15
                            );
                        } else {
                            pos.set(
                                p.tip,
                                p.height,
                                p.span * sign
                            ).applyMatrix4(transform);
                            const alpha =
                                (j ? sample.vapor : vapor) *
                                (1 - smooth(age, 0.01, 0.18));
                            mist.point(
                                pos,
                                forward,
                                0.06 + 0.94 * age,
                                0.29 * alpha,
                                (now - age) * 3.3
                            );
                        }
                    }
                }
            }
            mist.finish();
        },
        dispose() {
            mist?.dispose();
        }
    };
}
