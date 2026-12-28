import * as THREE from 'three';
import { distanceToLine } from '../scenery/surfaceFeatures.js';

/** @typedef {{x:number,y:number,z:number}} Position */
/** @typedef {(x:number,z:number)=>number} Height */
/** @typedef {{points:number[][],width:number,paved:boolean}} Lane */
/** @typedef {(lane:Lane,x:number,z:number)=>boolean} Clear */
const CELL = 2000;
const MAX_BATCHES = 12;

/** @param {Lane} lane @param {Position} p @param {Height} height */
function distance(lane, p, height) {
    const horizontal = distanceToLine(p.x, p.z, lane.points);
    return Math.hypot(horizontal, p.y - height(p.x, p.z));
}

function halo() {
    const size = 64;
    const values = new Uint8Array(size * size * 4).fill(255);
    for (let i = 0; i < size * size; i++) {
        const d =
            Math.hypot(
                (i % size) + 0.5 - size / 2,
                Math.floor(i / size) + 0.5 - size / 2
            ) /
            (size / 2);
        values[i * 4 + 3] = 255 * Math.max(0, 1 - d) ** 2.4;
    }
    const map = new THREE.DataTexture(values, size, size);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
}

/** Geometry follows mapped edges. Threshold colours describe direction,
 * not a surveyed lighting plan. @param {Lane} lane @param {Height} height
 * @param {Clear} clear @param {boolean} glow */
export function runwayGeometry(lane, height, clear, glow, ox = 0, oz = 0) {
    const { points, width, paved } = lane;
    const a = points[0],
        b = points[points.length - 1];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = (b[0] - a[0]) / length,
        v = (b[1] - a[1]) / length;
    /** @type {number[]} */ const positions = [];
    /** @type {number[]} */ const colors = [];
    /** @type {number[]} */ const uv = [];
    const white = [1, 0.9, 0.72],
        green = [0.14, 1, 0.48],
        red = [1, 0.045, 0.02];
    /** @param {number} t @param {number} offset @param {number} end */
    function lamp(t, offset, end = 0) {
        const x = a[0] + u * t - v * offset,
            z = a[1] + v * t + u * offset;
        if (!end && !clear(lane, x, z)) return;
        const y = height(x, z);
        // Opposite windings ensure a threshold never shows both colours.
        /** @param {number} half @param {number} bottom @param {number} top
         * @param {number[]} color @param {number} facing */
        function quad(half, bottom, top, color, facing = 1) {
            for (const i of [0, 1, 2, 0, 2, 3]) {
                const side = (i === 1 || i === 2 ? 1 : -1) * facing;
                positions.push(
                    x - ox - v * side * half,
                    y + (i >= 2 ? top : bottom),
                    z - oz + u * side * half
                );
                colors.push(...color);
                if (glow) uv.push(side * 0.5 + 0.5, i >= 2 ? 1 : 0);
            }
        }
        if (glow) {
            const r = paved ? 1.18 : 0.68;
            quad(r, 0.44 - r, 0.44 + r, end ? green : white, end || 1);
            quad(r, 0.44 - r, 0.44 + r, end ? red : white, -end || -1);
        } else {
            quad(0.12, 0.04, 0.42, [0.98, 0.54, 0.04]);
            quad(0.16, 0.42, 0.56, [0.9, 0.92, 1]);
        }
    }
    const count = Math.ceil(length / 58);
    for (let i = 0; i <= count; i++)
        for (const side of [-1, 1])
            lamp((length * i) / count, side * (width / 2 + 1.45));
    if (glow) {
        const halfCount = paved ? Math.max(2, Math.round(width / 12)) : 2;
        for (let i = -halfCount; i <= halfCount; i++) {
            const offset = (i * width) / (2 * halfCount);
            lamp(0, offset, 1);
            lamp(length, offset, -1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (glow)
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geometry;
}

/** @param {Height} height @param {Clear} clear */
export function createRunwayLights(height, clear) {
    const group = new THREE.Group();
    group.name = 'Runway fixtures';
    /** @type {Map<string,Set<Lane>>} */
    const cells = new Map();
    const map = halo();
    /** @typedef {Map<Lane,THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial|THREE.MeshLambertMaterial>>} Batches */
    /** @type {Batches} */ const fixtures = new Map();
    /** @type {Batches} */ const lights = new Map();
    /** @param {Batches} batches @param {Lane} lane */
    function release(batches, lane) {
        const mesh = batches.get(lane);
        if (!mesh) return;
        group.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        batches.delete(lane);
    }
    /** @param {Batches} batches @param {Lane} lane @param {number} d @param {boolean} glow */
    function show(batches, lane, d, glow, brightness = 1) {
        const far = glow ? 6500 : 1450;
        if (d > far + 250) {
            release(batches, lane);
            return;
        }
        let mesh = batches.get(lane);
        if (!mesh) {
            const material = glow
                ? new THREE.MeshBasicMaterial({
                      map,
                      vertexColors: true,
                      transparent: true,
                      blending: THREE.AdditiveBlending,
                      depthWrite: false,
                      toneMapped: false
                  })
                : new THREE.MeshLambertMaterial({
                      vertexColors: true,
                      side: THREE.DoubleSide,
                      transparent: true,
                      depthWrite: false
                  });
            const a = lane.points[0],
                b = lane.points[lane.points.length - 1],
                ox = (a[0] + b[0]) / 2,
                oz = (a[1] + b[1]) / 2;
            mesh = new THREE.Mesh(
                runwayGeometry(lane, height, clear, glow, ox, oz),
                material
            );
            mesh.position.set(ox, 0, oz);
            mesh.renderOrder = glow ? 2 : 1;
            mesh.receiveShadow = !glow;
            group.add(mesh);
            batches.set(lane, mesh);
        }
        mesh.material.opacity =
            brightness * (1 - THREE.MathUtils.smoothstep(d, 0.7 * far, far));
        mesh.visible = mesh.material.opacity > 0;
    }
    /** @type {Set<Lane>} */
    const nearby = new Set();
    let lastX = NaN,
        lastZ = NaN,
        lastDark = false;
    return {
        group,
        /** Register only a source reference per intersected coarse cell.
         * @param {Lane} lane */
        register(lane) {
            const a = lane.points[0],
                b = lane.points[lane.points.length - 1];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (length < 210) return;
            const steps = Math.ceil(length / CELL);
            for (let i = 0; i <= steps; i++) {
                const x = Math.floor(
                    THREE.MathUtils.lerp(a[0], b[0], i / steps) / CELL
                );
                const z = Math.floor(
                    THREE.MathUtils.lerp(a[1], b[1], i / steps) / CELL
                );
                const key = x + ',' + z;
                let cell = cells.get(key);
                if (!cell) cells.set(key, (cell = new Set()));
                cell.add(lane);
            }
        },
        /** @param {Position} p @param {string} time @param {number} [brightness] */
        update(
            p,
            time,
            brightness = time === 'sunset' || time === 'night' ? 1 : 0
        ) {
            const dark = brightness > 0;
            const x = Math.floor(p.x / CELL),
                z = Math.floor(p.z / CELL);
            if (x !== lastX || z !== lastZ || lastDark !== dark) {
                nearby.clear();
                const radius = dark ? 4 : 2;
                for (let i = x - radius; i <= x + radius; i++)
                    for (let j = z - radius; j <= z + radius; j++) {
                        for (const lane of cells.get(i + ',' + j) ?? [])
                            nearby.add(lane);
                    }
                lastX = x;
                lastZ = z;
                lastDark = dark;
            }
            const candidates = [];
            for (const lane of nearby) {
                if (!dark && !lane.paved) continue;
                const d = distance(lane, p, height);
                if (d < (dark ? 6750 : 1700)) candidates.push({ lane, d });
            }
            candidates.sort((a, b) => a.d - b.d);
            if (candidates.length > MAX_BATCHES)
                candidates.length = MAX_BATCHES;
            for (const batches of [fixtures, lights])
                for (const lane of batches.keys()) {
                    if (
                        (batches === lights && !dark) ||
                        !candidates.some((c) => c.lane === lane)
                    )
                        release(batches, lane);
                }
            for (const { lane, d } of candidates) {
                if (lane.paved) show(fixtures, lane, d, false);
                if (dark) show(lights, lane, d, true, brightness);
            }
        },
        dispose() {
            for (const batches of [fixtures, lights])
                for (const lane of batches.keys()) release(batches, lane);
            map.dispose();
            cells.clear();
            nearby.clear();
        }
    };
}
