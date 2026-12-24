import * as T from 'three';
import { createCondensation } from './condensation.js';

/** @typedef {{rain:number,base:number,night:number,iceRH:number,waterRH:number}} Weather */
/** @typedef {import('../flight/physics.js').PlaneState} FlightState */

const COUNT = 1600;
const SPAN = 36;
const smooth = T.MathUtils.smoothstep;
/** @param {number} v */
function wrap(v) {
    return v - SPAN * Math.floor(v / SPAN + 0.5);
}

/** A camera-local volume of world-space drops. Only the motion blur, not
 * the rainfall itself, changes with the observer's relative velocity.
 * @param {T.Scene} scene */
function createRain(scene) {
    let seed = 147;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const drops = Float32Array.from({ length: COUNT * 4 }, random);
    const geometry = new T.BufferGeometry();
    const position = new T.BufferAttribute(
        new Float32Array(COUNT * 6),
        3
    ).setUsage(T.DynamicDrawUsage);
    const color = new T.BufferAttribute(
        new Float32Array(COUNT * 8),
        4
    ).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    const material = new T.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        fog: false
    });
    const mesh = new T.LineSegments(geometry, material);
    mesh.name = 'Rain';
    mesh.userData.skipShore = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    scene.add(mesh);
    const previous = new T.Vector3(),
        velocity = new T.Vector3(),
        direction = new T.Vector3();
    let time = 0;
    return {
        /** @param {number} dt @param {T.Camera} camera @param {number} amount @param {boolean} cockpit */
        update(dt, camera, amount, cockpit) {
            time += dt;
            const eye = camera.position;
            if (dt > 0 && time > dt) {
                velocity.subVectors(eye, previous).divideScalar(dt);
                if (velocity.lengthSq() > 700 ** 2) velocity.setScalar(0);
            }
            previous.copy(eye);
            mesh.visible = amount > 0.002;
            if (!mesh.visible) return;
            camera.getWorldDirection(direction);
            mesh.position.copy(eye);
            const shutter = Math.min(
                0.012,
                1.4 / Math.max(1, velocity.length())
            );
            let j = 0;
            for (let i = 0; i < drops.length; i += 4) {
                const k = drops[i + 3],
                    fall = 10 + 5 * k;
                const x = wrap(drops[i] * SPAN + time * 6 - eye.x);
                const y = wrap(drops[i + 1] * SPAN - time * fall - eye.y);
                const z = wrap(drops[i + 2] * SPAN + time * 2 - eye.z);
                const depth =
                    x * direction.x + y * direction.y + z * direction.z;
                if (depth < 1.6 || depth > 17) continue;
                const length = shutter * (0.34 + 0.66 * k);
                const dx = length * (6 - velocity.x);
                const dy = -length * (fall + velocity.y);
                const dz = length * (2 - velocity.z);
                // A long streak on a fast pass must also end outside the cockpit.
                const nearDepth =
                    depth +
                    Math.min(
                        0,
                        dx * direction.x + dy * direction.y + dz * direction.z
                    );
                if (nearDepth < 1.6) continue;
                const gain = Math.min(
                    1,
                    (nearDepth - 1.6) * 0.6,
                    (17 - depth) * 0.3,
                    (18 - Math.max(Math.abs(x), Math.abs(y), Math.abs(z))) *
                        0.55
                );
                const alpha =
                    (0.11 + 0.28 * k) * gain * amount * (cockpit ? 0.92 : 0.82);
                position.setXYZ(j, x, y, z);
                position.setXYZ(j + 1, x + dx, y + dy, z + dz);
                color.setXYZW(j, 0.84, 0.91, 1, alpha);
                color.setXYZW(j + 1, 0.75, 0.9, 1, alpha * 0.05);
                j += 2;
            }
            geometry.setDrawRange(0, j);
            position.needsUpdate = color.needsUpdate = true;
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
        }
    };
}

/** @param {T.Scene} scene @param {T.Group} airplane @param {{aircraft:string}} mission */
export function createWeatherEffects(scene, airplane, mission) {
    const jet = createCondensation(scene, airplane, mission.aircraft);
    /** @type {ReturnType<typeof createRain>|undefined} */
    let rain;
    return {
        /** @param {number} delta @param {T.Camera} camera @param {Weather} weather @param {FlightState} state @param {boolean} cockpit */
        update(delta, camera, weather, state, cockpit) {
            const amount =
                weather.rain *
                smooth(weather.base + 80 - camera.position.y, 0, 150) *
                (1 - 0.69 * weather.night);
            if (amount > 0.002) rain ??= createRain(scene);
            rain?.update(delta, camera, amount, cockpit);
            jet?.update(delta, camera, weather, state, cockpit);
        },
        dispose() {
            rain?.dispose();
            jet?.dispose();
        }
    };
}
