import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { fallPosition, smokeDistance, smokeTime } from './wrecks.js';
import { setAnchor } from '../rendering/localOrigin.js';
import * as T from 'three';
import { BOMB_LIFETIME, createImpacts } from '../effects/impacts.js';

const fade = T.MathUtils.smoothstep;
const limit = 1024;
const trailLife = 1.4;
const samples = 48;
const puffSpacing = 0.48;

/** A single batch of soft quads for vapour, luminous exhaust and airborne
 * fragments. Stretch vapour between actual samples to survive missed frames.
 * @param {T.Scene} scene @param {T.Camera} camera */
function sprites(scene, camera) {
    const geometry = new T.BufferGeometry();
    const position = new T.BufferAttribute(
        new Float32Array(limit * 12),
        3
    ).setUsage(T.DynamicDrawUsage);
    const color = new T.BufferAttribute(
        new Float32Array(limit * 16),
        4
    ).setUsage(T.DynamicDrawUsage);
    const uv = new T.BufferAttribute(new Float32Array(limit * 8), 2).setUsage(
        T.DynamicDrawUsage
    );
    const indices = [];
    for (let i = 0; i < limit * 4; i += 4)
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setAttribute('uv', uv);
    geometry.setIndex(indices);
    // Atlas rows hold soft/rough particles and shaded soot.
    // Bake the density and lighting once, outside the render loop.
    const noise = new ImprovedNoise();
    const data = new Uint8Array(128 * 128 * 4).fill(255);
    for (let i = 0; i < 4096; i++) {
        const x = (i % 64) - 31.5,
            y = Math.floor(i / 64) - 31.5;
        const n =
            noise.noise(x / 9, y / 9, 1.3) +
            0.48 * noise.noise(x / 4, y / 4, 2.1) +
            0.24 * noise.noise(x / 1.6, y / 1.6, 4.7);
        const offset = ((i % 64) + Math.floor(i / 64) * 128) * 4 + 3;
        const d = Math.hypot(x, y);
        data[offset] = Math.round(255 * (1 - fade(d, 2, 31)));
        data[offset + 256] = Math.round(
            255 * (1 - fade(d, 16, 31)) * fade(1 - d / 30 + n, -0.2, 0.85)
        );
        for (let j = 0; j < 2; j++) {
            const z = 3.7 * j + 0.45;
            const billow = noise.noise(x / 14, y / 14, z);
            const detail = noise.noise(x / 5, y / 5, z) + n * 0.46;
            const density = 1 - d / 29 + billow * 0.5 + detail * 0.23;
            const light = 0.38 + y / 140 + 0.22 * billow + 0.18 * detail;
            const texel = offset + 64 * 128 * 4 + j * 256;
            data[texel] = Math.round(
                255 * (1 - fade(d, 22, 31)) * fade(density, 0.04, 0.83)
            );
            data.fill(
                Math.max(0, Math.min(255, light * 255)),
                texel - 3,
                texel
            );
        }
    }
    const map = new T.DataTexture(data, 128, 128);
    map.magFilter = map.minFilter = T.LinearFilter;
    map.needsUpdate = true;
    const material = new T.MeshBasicMaterial({
        transparent: true,
        vertexColors: true,
        depthWrite: false,
        map,
        side: T.DoubleSide
    });
    material.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'Gulf · trails and airborne bursts';
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    let count = 0,
        rough = false;
    const right = new T.Vector3(),
        up = new T.Vector3();
    const a = new T.Vector3(),
        b = new T.Vector3(),
        normal = new T.Vector3(),
        direction = new T.Vector3();
    /** @param {T.Vector3} p @param {T.Vector3} q @param {number} r @param {number} red @param {number} green @param {number} blue @param {number} alpha */
    function paint(
        p,
        q,
        r,
        red,
        green,
        blue,
        alpha,
        atNozzle = false,
        tipRadius = 0,
        flat = false,
        tile = rough ? 1 : 0,
        angle = 0
    ) {
        if (count >= limit || alpha < 0.003) return;
        const i = count++ * 4;
        if (flat) {
            a.set(p.x, p.y, p.z - r);
            b.set(p.x, p.y, p.z + r);
            normal.set(r, 0, 0);
        } else if (p === q) {
            const c = Math.cos(angle) * r,
                s = Math.sin(angle) * r;
            a.copy(p).addScaledVector(up, -c).addScaledVector(right, s);
            b.copy(p).addScaledVector(up, c).addScaledVector(right, -s);
            normal.copy(right).multiplyScalar(c).addScaledVector(up, s);
        } else {
            direction.subVectors(q, p);
            const length = direction.length();
            if (length < 0.001) {
                count--;
                return;
            }
            direction.divideScalar(length);
            normal
                .subVectors(camera.position, p)
                .cross(direction)
                .normalize()
                .multiplyScalar(r);
            // Exhaust has a fixed length and taper. Only smoke and debris
            // need overlap between samples.
            const pad = tipRadius ? 0 : length * 0.48 + r;
            // Overlap neighbouring samples, but never project the first
            // segment past the nozzle. At speed that can put tens of metres
            // of smoke ahead of the missile in the follow camera.
            a.copy(p).addScaledVector(direction, atNozzle ? 0 : -pad);
            b.copy(q).addScaledVector(direction, pad);
        }
        const u = (tile % 2) * 0.5,
            v = tile >= 2 ? 0.5 : 0;
        uv.setXY(i, u, v)
            .setXY(i + 1, u + 0.5, v)
            .setXY(i + 2, u + 0.5, v + 0.5)
            .setXY(i + 3, u, v + 0.5);
        a.sub(mesh.position);
        b.sub(mesh.position);
        position.setXYZ(i, a.x - normal.x, a.y - normal.y, a.z - normal.z);
        position.setXYZ(i + 1, a.x + normal.x, a.y + normal.y, a.z + normal.z);
        if (tipRadius) normal.multiplyScalar(tipRadius / r);
        position.setXYZ(i + 2, b.x + normal.x, b.y + normal.y, b.z + normal.z);
        position.setXYZ(i + 3, b.x - normal.x, b.y - normal.y, b.z - normal.z);
        for (let j = i; j < i + 4; j++)
            color.setXYZW(
                j,
                red,
                green,
                blue,
                tipRadius && j >= i + 2 ? 0 : alpha
            );
    }
    return {
        paint,
        /** @param {T.Vector3} p @param {number} r @param {number} shade
         * @param {number} opacity @param {number} variant @param {number} angle */
        soot(p, r, shade, opacity, variant, angle) {
            paint(
                p,
                p,
                r,
                shade,
                shade * 0.94,
                shade * 0.9,
                opacity,
                false,
                0,
                false,
                2 + variant,
                angle
            );
        },
        smokeMask() {
            rough = true;
        },
        /** @param {T.Vector3} p @param {number} r @param {number} alpha */
        foam(p, r, alpha) {
            paint(p, p, r, 0.62, 0.83, 0.93, alpha, false, 0, true);
        },
        count: () => count,
        begin() {
            count = 0;
            rough = false;
            mesh.visible = false;
            setAnchor(mesh.position, camera.position);
            right.setFromMatrixColumn(camera.matrixWorld, 0);
            up.setFromMatrixColumn(camera.matrixWorld, 1);
        },
        end() {
            if (!count) return;
            mesh.visible = true;
            geometry.setDrawRange(0, count * 6);
            for (const attr of [position, color, uv]) {
                attr.clearUpdateRanges();
                attr.addUpdateRange(0, count * 4 * attr.itemSize);
                attr.needsUpdate = true;
            }
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
            map.dispose();
        }
    };
}

function track() {
    return {
        id: -1,
        next: 0,
        close: 0,
        last: -Infinity,
        points: Array.from({ length: samples }, () => ({
            p: new T.Vector3(),
            time: -Infinity
        }))
    };
}

/** @param {T.Scene} scene @param {T.Camera} camera */
export function createSalvos(scene, camera) {
    const ground = createImpacts(scene);
    const batch = sprites(scene, camera);
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    // One smoke history per aircraft and rail. A teammate firing from
    // the same station must not join its trail to the player's missile.
    const tracks = Array.from({ length: 6 * 8 }, track);
    /** @param {import('./types').Shot} shot */
    function history(shot) {
        const index = Number((shot.shooter ?? 'P6').slice(1)) - 1;
        return tracks[index * 8 + shot.station];
    }
    /** @type {import('./types').Cue[]} */
    const bursts = [];
    let lastId = -1,
        previous = 0;
    const p = new T.Vector3(),
        q = new T.Vector3(),
        tail = new T.Vector3(),
        axis = new T.Vector3(),
        across = new T.Vector3(),
        lift = new T.Vector3();
    function reset() {
        ground.clear();
        batch.begin();
        bursts.length = 0;
        previous = 0;
        lastId = -1;
        for (const t of tracks) t.id = -1;
    }

    /** @param {import('./types').Shot} s @param {number} time */
    function sampleTail(s, time) {
        const t = history(s);
        if (!t) return;
        if (t.id !== s.id) {
            t.id = s.id;
            t.next = 0;
            t.last = -Infinity;
            for (const sample of t.points) sample.time = -Infinity;
        }
        align(s);
        t.close = 1 - fade(camera.position.distanceTo(tail), 15, 55);
        if (time - t.last >= 1 / 32) {
            const sample = t.points[t.next];
            sample.p.copy(tail);
            t.last = sample.time = time;
            t.next = (t.next + 1) % samples;
        }
    }

    /** @param {import('./types').Shot} s */
    function align(s) {
        const c = Math.cos(s.pitch);
        axis.set(Math.cos(s.yaw) * c, Math.sin(s.pitch), -Math.sin(s.yaw) * c);
        tail.copy(s).addScaledVector(axis, -1.55);
    }

    /** @param {import('./types').Shot} s @param {number} time @param {number} focal */
    function plume(s, time, focal) {
        align(s);
        const t = history(s);
        if (!t) return;
        const latest = t.points[(t.next + samples - 1) % samples];
        if (t.last < time)
            batch.paint(
                tail,
                latest.p,
                0.55,
                0.92,
                0.94,
                1,
                0.35 * (1 - t.close),
                true
            );
        // The sampled bridge changes length every frame. Up close, replace
        // its visible part with a constant stretch of vapour at the nozzle.
        if (t.close) {
            p.copy(tail).addScaledVector(axis, -6);
            batch.paint(tail, p, 0.39, 0.92, 0.94, 1, 0.133 * t.close, true);
        }
        const size = T.MathUtils.clamp(
            (2.1 * camera.position.distanceTo(tail)) / focal,
            0.115,
            9
        );
        // Keep a small distant cue. Resolve the jet in depth only when
        // close enough to distinguish the nozzle from the surrounding gas.
        if (t.close < 1) {
            q.copy(tail).addScaledVector(axis, -1.25);
            batch.paint(
                tail,
                q,
                0.13,
                2.4,
                1.15,
                0.59,
                1 - t.close,
                true,
                0.11
            );
        }
        batch.paint(tail, tail, size, 3.2, 1.68, 0.79, 0.96);
        if (!t.close) return;

        closeExhaust(s, reduced?.matches ? 0 : time, t.close);
    }

    /** @param {import('./types').Shot} s @param {number} clock @param {number} strength */
    function closeExhaust(s, clock, strength) {
        // Soft cross sections build up the hot core along the missile
        // axis. Viewed from behind they overlap into a compact glow.
        for (let i = 0; i < 24; i++) {
            const u = i / 24;
            const x = u * 1.52;
            p.copy(tail).addScaledVector(axis, -x);
            const heat = Math.exp(-3.3 * u);
            const radius = 0.068 + 0.019 * Math.sin(x * 18) * heat + 0.025 * u;
            const intensity = (1 - fade(u, 0, 1)) * strength;
            if (i % 2 === 0)
                batch.paint(
                    p,
                    p,
                    0.2,
                    2.45,
                    0.46 + heat * 0.5,
                    0.16,
                    intensity * 0.069
                );
            batch.paint(
                p,
                p,
                radius,
                3.2,
                0.46 + heat * 1.86,
                0.105 + heat,
                intensity * (0.18 + heat * 0.64)
            );
        }
        // Gas rolls away from the core and mixes with the pale wake.
        // Fade at both ends of each cycle, independently of frame rate.
        across.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
        lift.crossVectors(axis, across);
        for (let i = 0; i < 24; i++) {
            const u = (i / 24 + clock * 1.76) % 1;
            const theta = i * 2.4 + u * 3 + s.id;
            const r = u * (0.095 + 0.07 * Math.sin(i * 5.2));
            const cool = fade(u, 0.18, 0.62);
            p.copy(tail)
                .addScaledVector(axis, -0.22 - u * 2.85)
                .addScaledVector(across, r * Math.cos(theta))
                .addScaledVector(lift, r * Math.sin(theta));
            batch.paint(
                p,
                p,
                0.12 + u * 0.24,
                1 - 0.25 * cool,
                0.34 + 0.43 * cool,
                0.095 + 0.7 * cool,
                strength *
                    (0.18 - cool * 0.096) *
                    fade(u, 0, 0.14) *
                    (1 - fade(u, 0.24, 1)),
                false,
                0,
                false,
                1,
                theta
            );
        }
    }

    /** @param {number} time @param {number} focal */
    function smoke(time, focal) {
        for (const t of tracks) {
            if (t.id < 0) continue;
            if (time - t.last >= trailLife) {
                t.id = -1;
                continue;
            }
            for (let i = 1; i < samples; i++) {
                const index = (t.next + samples - i) % samples;
                const current = t.points[index],
                    older = t.points[(index + samples - 1) % samples];
                const age = time - current.time;
                if (time - older.time >= trailLife) break;
                const size = Math.min(
                    5,
                    Math.max(
                        0.55 + age * 1.6,
                        camera.position.distanceTo(current.p) / focal
                    )
                );
                const alpha =
                    (1 - t.close * (1 - fade(age, 0.025, 0.055))) *
                    (1 - fade(age, 0.05, trailLife)) *
                    (reduced?.matches ? 0.27 : 0.53);
                batch.paint(
                    current.p,
                    older.p,
                    size,
                    0.92,
                    0.94,
                    1,
                    alpha,
                    i === 1
                );
            }
        }
    }
    // Keep the fireball local to the flash. Individual streaks outrun it
    // and cool before the slower, uneven smoke lobes disperse.
    /** @param {import('./types').Cue} cue @param {number} age @param {number} focal */
    function burst(cue, age, focal) {
        const distance = p.copy(cue).distanceTo(camera.position);
        const visibility = 1 - fade(distance, 15500, 17500);
        if (!visibility) return;
        const pixel = distance / Math.max(1, focal);
        const spread = 1 - Math.exp(-8 * age);
        const fire = 1 - fade(age, 0.045, 0.45);
        const count = reduced?.matches || pixel > 6 ? 5 : 12;
        const detail = 1 - fade(distance, 6000, 8500);
        const smoke = fade(age, 0, 0.23) * (1 - fade(age, 0.38, 2.8));
        for (let i = 0; i < count; i++) {
            const angle = cue.id + i * 2.4;
            const y = (i * 0.4721 + 0.17) % 1;
            axis.set(Math.sin(angle), y * 2 - 1, Math.cos(angle));
            p.copy(cue).addScaledVector(axis, (1.3 + 2.5 * y) * spread);
            p.y += age * (2 + 3 * y);
            p.x += age * 1.8;
            batch.paint(
                p,
                p,
                2.4 + age * 3 + y * 2,
                0.045 + 0.1 * y,
                0.038 + 0.092 * y,
                0.035 + 0.088 * y,
                smoke * visibility * 0.82
            );
            batch.paint(
                p,
                p,
                (2.3 + 2.6 * y) * spread,
                1.7,
                0.19 + 0.38 * y,
                0.04,
                fire * visibility * (0.4 + 0.48 * y)
            );
            if (reduced?.matches || !detail || age >= 1.35) continue;
            p.copy(cue).addScaledVector(axis, age * (17 + 27 * y));
            p.y -= age * age * 6;
            q.copy(p).addScaledVector(axis, -1.5);
            batch.paint(
                p,
                q,
                0.14 + 0.23 * y,
                0.034,
                0.029,
                0.022,
                detail * (1 - fade(age, 0.5, 1.35))
            );
            batch.paint(
                p,
                q,
                0.11 + 0.19 * y,
                2.5,
                1.1,
                0.21,
                detail * (1 - fade(age, 0.08, 0.55 + y * 0.2))
            );
        }
        p.copy(cue);
        batch.paint(
            p,
            p,
            Math.max(2.5 + spread * 2.5, pixel * 5),
            2,
            0.65,
            0.12,
            visibility * 0.34 * fire
        );
        batch.paint(
            p,
            p,
            Math.max(2.3 + spread * 1.1, pixel * 2.5),
            3,
            2,
            1.4,
            visibility * (1 - fade(age, 0.015, 0.105))
        );
    }

    /** @param {import('./types').Wreck} w */
    function contact(w) {
        const t = w.landed;
        const opacity = 1 - fade(t, 0.52, 2.35);
        if (!w.water) {
            for (let i = 0; i < 9; i++) {
                p.set(
                    w.x + Math.cos(i * 2.4) * t * 5,
                    w.y + t * (1 + (i % 3)),
                    w.z + Math.sin(i * 2.4) * t * 5
                );
                batch.paint(
                    p,
                    p,
                    1.7 + t * 3.2,
                    0.32,
                    0.24,
                    0.17,
                    0.55 * opacity
                );
            }
            return;
        }
        // Flat foam follows the water instead of slicing vertical sprites
        // through it. Scatter the spray on separate ballistic arcs.
        const radius = 0.6 + 4.3 * Math.sqrt(t);
        const count = reduced?.matches ? 12 : 32;
        p.set(w.x, w.y + 0.1, w.z);
        batch.foam(p, 1.28 * radius, 0.69 * opacity);
        for (let i = 0; i < count; i++) {
            const angle = (i * 2 * Math.PI) / count;
            const x = Math.cos(angle),
                z = Math.sin(angle);
            const k = (i * 0.618 + 0.29) % 1;
            const rim = radius * (0.9 + k * 0.15);
            p.set(w.x + x * rim, w.y + 0.1, w.z + z * rim);
            batch.foam(
                p,
                0.56 + k * 0.5 + radius * 0.12,
                opacity * (0.5 + k * 0.48)
            );
            const height = 0.25 + t * (7.5 + 9 * k) - 13 * t * t;
            if (height <= 0) continue;
            const r = (0.15 + t) * (1.3 + 4.8 * (1 - k));
            p.set(w.x + x * r, w.y + height, w.z + z * r);
            q.set(w.x + x * r * 0.56, w.y + 0.05, w.z + z * r * 0.56);
            batch.paint(
                q,
                p,
                0.42 + 0.51 * k,
                0.69,
                0.85,
                0.93,
                0.91 * opacity,
                true,
                0.28
            );
            batch.paint(p, p, 0.2 + 0.25 * k, 0.86, 0.94, 1, 0.54 * opacity);
            if (!reduced?.matches) {
                for (let j = 0; j < 3; j++) {
                    p.y += 0.12 + 0.12 * k;
                    p.x += x * 0.17;
                    p.z += z * 0.17;
                    batch.paint(
                        p,
                        p,
                        0.06 + 0.07 * k,
                        0.94,
                        0.96,
                        1,
                        0.82 * opacity
                    );
                }
            }
        }
    }

    const spin = new T.Euler(0, 0, 0, 'YZX');
    const wing = new T.Vector3();
    /** @param {import('./types').Wreck} w */
    function wreck(w) {
        const distance = p.copy(w).distanceTo(camera.position);
        if (distance > 6000) return;
        const since = Math.max(0, w.landed);
        wing.set(-0.42, 0, 0.66).applyEuler(spin.set(w.roll, w.yaw, w.pitch));
        // Round, overlapping puffs stay in the air as the wreck accelerates.
        // Thin out alternating samples as the plume widens, keeping the
        // survivors anchored to their original emission points.
        const end = smokeDistance(w);
        const coarse = reduced?.matches || distance > 900;
        let step = coarse ? 4 : 1;
        for (
            let i = Math.floor(end / (puffSpacing * step)) * step;
            i >= 0;
            i -= step
        ) {
            const behind = end - i * puffSpacing;
            const t = smokeTime(w, i * puffSpacing);
            const age = w.age - t + since;
            if (age > 1.65 || behind > 200) break;
            // Fade out every second puff before doubling the stride.
            let thinning = 0;
            if (i % 2) thinning = fade(behind, 14, 28);
            else if (i % 4) thinning = fade(behind, 36, 64);
            else if (i % 8) thinning = fade(behind, 86, 128);
            if (behind > 128 && i % 8 === 0) step = 8;
            else if (behind > 64 && i % 4 === 0 && step < 4) step = 4;
            else if (behind > 28 && i % 2 === 0 && step < 2) step = 2;
            const k = (i * 0.618 + w.shotId * 0.37) % 1;
            const phase = i * 0.36 + w.shotId;
            const spread =
                Math.sqrt(behind) * 0.17 + 0.023 * behind + age * 1.45;
            fallPosition(w, t, p);
            p.addScaledVector(wing, 1 - fade(behind, 0, 7));
            p.y += age * 3 + since * 3;
            p.x +=
                age * 1.8 + spread * (Math.sin(phase + age) * 0.35 + k - 0.5);
            p.z += spread * Math.cos(phase * 0.69 - age) * 0.55;
            const shade = 0.048 + 0.034 * k + 0.15 * age;
            const opacity =
                fade(behind, 0.35, 1.65) *
                (1 - thinning) *
                (1 - fade(age, 0.12, 1.65)) *
                (1 - fade(behind, 95, 200));
            batch.soot(
                p,
                (coarse ? 2.5 : 0.66) + spread * (0.96 + 0.52 * k),
                shade,
                opacity * 0.68,
                Math.floor(i * 0.71) % 2,
                k * 6.28 + (k - 0.5) * age * 2
            );
        }
        if (w.landed >= 0) {
            if (distance < 2500) contact(w);
            return;
        }
        wingFire(w, distance);
    }

    const root = new T.Vector3();
    /** @param {import('./types').Wreck} w @param {number} distance */
    function wingFire(w, distance) {
        // Keep the flame rooted in the rotating fracture. The hot gases
        // stream back along the actual fall path, independent of body roll.
        root.copy(w).add(wing);
        fallPosition(w, Math.max(0, w.age - 0.025), axis);
        axis.sub(w);
        axis.y += 0.15;
        axis.normalize();
        across.set(Math.sin(w.heading), 0, Math.cos(w.heading));
        lift.crossVectors(axis, across);
        const detail = reduced?.matches ? 0 : 1 - fade(distance, 90, 260);
        const t = reduced?.matches ? 0 : w.age;
        const phase = w.shotId * 2.4;
        const reach =
            2.06 +
            detail *
                (0.32 * Math.sin(9 * t + phase) +
                    0.19 * Math.sin(16 * t + 2 * phase));
        p.copy(root).addScaledVector(axis, 0.65);
        batch.paint(p, p, 1.02, 1.6, 0.102, 0.008, 0.14, false, 0, false, 0);
        q.copy(root).addScaledVector(axis, reach);
        batch.paint(root, q, 0.54, 1.6, 0.12, 0.008, 0.93, true, 0.26);
        if (detail) {
            // Propagate curls from the root to the tip. Adjacent lobes
            // overlap and cool from yellow to red as they enter the smoke.
            for (let strand = 0; strand < 3; strand++) {
                const f = phase + strand * 2.1;
                const length = reach * (0.95 + 0.2 * Math.sin(7 * t + f));
                for (let j = 5; j >= 0; j--) {
                    const u = j / 5;
                    const wave = 13 * t - u * 6 + f;
                    const curl = (0.1 + 0.21 * u) * Math.sin(wave);
                    p.copy(root)
                        .addScaledVector(axis, length * u)
                        .addScaledVector(across, curl + Math.sin(f) * 0.12)
                        .addScaledVector(
                            lift,
                            (0.13 + u * 0.15) * Math.cos(wave * 0.76)
                        );
                    q.copy(p).addScaledVector(axis, 0.99 + 0.11 * u);
                    const heat = (1 - u) ** 2;
                    const width =
                        (0.34 - 0.21 * u) * (1 + 0.19 * Math.sin(wave * 1.4));
                    batch.paint(
                        p,
                        q,
                        width,
                        1.7 + heat,
                        0.084 + 0.64 * heat,
                        0.007 + 0.084 * heat,
                        detail * (0.95 - 0.72 * u),
                        true,
                        width * 0.5
                    );
                }
            }
            // Small fragments peel away and fade before the next cycle.
            for (let i = 0; i < 6; i++) {
                const f = phase + i * 2.4;
                const u = (t * (1.8 + 0.26 * i) + 0.618 * i) % 1;
                p.copy(root)
                    .addScaledVector(axis, 0.55 + 3.8 * u)
                    .addScaledVector(across, (0.22 + u) * Math.cos(f))
                    .addScaledVector(lift, (0.22 + u) * Math.sin(f));
                q.copy(p).addScaledVector(axis, 0.22 + u * 0.25);
                batch.paint(
                    p,
                    q,
                    0.05,
                    2.5,
                    0.46,
                    0.04,
                    detail * fade(u, 0, 0.2) * (1 - fade(u, 0.35, 1)),
                    true,
                    0.025
                );
            }
        }
        q.copy(root).addScaledVector(axis, 1.28);
        batch.paint(root, q, 0.31, 2.6, 0.87, 0.15, 0.93, true, 0.12);
        batch.paint(root, root, 0.36, 2.2, 0.49, 0.046, 0.91);
    }

    return {
        /** @param {import('./types').Game} game @param {number} focal */
        update(game, focal) {
            const time = game.time;
            if (time < previous) reset();
            ground.advance(time - previous);
            previous = time;
            for (const e of game.events) {
                if (e.id <= lastId) continue;
                lastId = e.id;
                const age = time - e.time;
                if (e.kind === 'kill' && age < 3) {
                    if (bursts.length === 8) bursts.shift();
                    bursts.push({ ...e });
                }
                if (e.kind === 'impact' && age < BOMB_LIFETIME) {
                    ground.hit(p.copy(e), 'ground');
                    const site = ground.bombs[ground.bombs.length - 1];
                    site.age = age;
                    site.scale = 2.4;
                    site.seed = (e.id * 0.618) % 1;
                }
            }
            ground.render(camera, null);
            batch.begin();
            // A short afterglow above the dust helps the ground flash read
            // against pale sand. Reuse the trail batch at nearby sites only.
            for (const site of ground.bombs) {
                if (site.age >= 0.72 || reduced?.matches) continue;
                const distance = site.position.distanceTo(camera.position);
                const glow =
                    (1 - fade(distance, 5500, 8000)) *
                    (1 - fade(site.age, 0.08, 0.72));
                if (!glow) continue;
                p.copy(site.position);
                p.y += 8 + site.age * 20;
                batch.paint(
                    p,
                    p,
                    30 + 24 * site.age,
                    5,
                    1.05,
                    0.09,
                    0.58 * glow
                );
            }
            for (const s of game.shots) sampleTail(s, time);
            smoke(time, focal);
            for (const s of game.shots) plume(s, time, focal);
            batch.smokeMask();
            for (let i = bursts.length - 1; i >= 0; i--) {
                const age = time - bursts[i].time;
                if (age >= 3) bursts.splice(i, 1);
                else burst(bursts[i], age, focal);
            }
            for (const w of game.wrecks ?? []) wreck(w);
            batch.end();
        },
        warm() {
            batch.begin();
            p.set(0, -1000000, 0);
            batch.paint(p, p, 1, 1, 1, 1, 1);
            batch.end();
        },
        calls: () =>
            Number(batch.count() > 0) + Number(ground.bombs.length > 0),
        stats: () => ({
            trails: tracks.filter((t) => t.id >= 0).length,
            bursts: bursts.length,
            impacts: ground.bombs.length,
            particles: batch.count()
        }),
        reset,
        dispose() {
            ground.dispose();
            batch.dispose();
        }
    };
}
