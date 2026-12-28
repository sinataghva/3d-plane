import { setAnchor } from '../rendering/localOrigin.js';
import * as T from 'three';
import { BOMB_LIFETIME, createImpacts } from '../effects/impacts.js';

const fade = T.MathUtils.smoothstep;
const limit = 1024;
const trailLife = 1.4;
const samples = 48;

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
    const uv = new T.BufferAttribute(new Float32Array(limit * 8), 2);
    const indices = [];
    for (let i = 0; i < limit * 4; i += 4) {
        uv.setXY(i, 0, 0)
            .setXY(i + 1, 1, 0)
            .setXY(i + 2, 1, 1)
            .setXY(i + 3, 0, 1);
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setAttribute('uv', uv);
    geometry.setIndex(indices);
    const data = new Uint8Array(64 * 64 * 4).fill(255);
    for (let i = 0; i < 4096; i++) {
        const x = (i % 64) - 31.5,
            y = Math.floor(i / 64) - 31.5;
        data[i * 4 + 3] = Math.round(255 * (1 - fade(Math.hypot(x, y), 2, 31)));
    }
    const map = new T.DataTexture(data, 64, 64);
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
    let count = 0;
    const right = new T.Vector3(),
        up = new T.Vector3();
    const a = new T.Vector3(),
        b = new T.Vector3(),
        normal = new T.Vector3(),
        direction = new T.Vector3();
    /** @param {T.Vector3} p @param {T.Vector3} q @param {number} r @param {number} red @param {number} green @param {number} blue @param {number} alpha */
    function paint(p, q, r, red, green, blue, alpha) {
        if (count >= limit || alpha < 0.003) return;
        const i = count++ * 4;
        if (p === q) {
            a.copy(p).addScaledVector(up, -r);
            b.copy(p).addScaledVector(up, r);
            normal.copy(right).multiplyScalar(r);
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
            const pad = length * 0.48 + r;
            a.copy(p).addScaledVector(direction, -pad);
            b.copy(q).addScaledVector(direction, pad);
        }
        a.sub(mesh.position);
        b.sub(mesh.position);
        position.setXYZ(i, a.x - normal.x, a.y - normal.y, a.z - normal.z);
        position.setXYZ(i + 1, a.x + normal.x, a.y + normal.y, a.z + normal.z);
        position.setXYZ(i + 2, b.x + normal.x, b.y + normal.y, b.z + normal.z);
        position.setXYZ(i + 3, b.x - normal.x, b.y - normal.y, b.z - normal.z);
        for (let j = i; j < i + 4; j++)
            color.setXYZW(j, red, green, blue, alpha);
    }
    return {
        paint,
        count: () => count,
        begin() {
            count = 0;
            mesh.visible = false;
            setAnchor(mesh.position, camera.position);
            right.setFromMatrixColumn(camera.matrixWorld, 0);
            up.setFromMatrixColumn(camera.matrixWorld, 1);
        },
        end() {
            if (!count) return;
            mesh.visible = true;
            geometry.setDrawRange(0, count * 6);
            for (const attr of [position, color]) {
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
        axis = new T.Vector3();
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
        if (time - t.last >= 1 / 32) {
            align(s);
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
            batch.paint(tail, latest.p, 0.55, 0.92, 0.94, 1, 0.35);
        const size = Math.min(
            9,
            Math.max(0.65, (1.9 * camera.position.distanceTo(tail)) / focal)
        );
        const flicker = reduced?.matches
            ? 1
            : 1 + 0.12 * Math.sin(time * 77 + s.id);
        p.copy(tail).addScaledVector(axis, -2.2 * flicker);
        batch.paint(tail, p, 0.28, 5, 1.8, 0.38, 1);
        q.copy(tail).addScaledVector(axis, -0.75);
        batch.paint(q, q, size * flicker, 5, 1.6, 0.12, 0.68);
        batch.paint(tail, tail, size * 0.5, 9, 7, 3, 1);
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
                    (1 - fade(age, 0.05, trailLife)) *
                    (reduced?.matches ? 0.27 : 0.53);
                batch.paint(current.p, older.p, size, 0.92, 0.94, 1, alpha);
            }
        }
    }
    /** @param {import('./types').Cue} cue @param {number} age @param {number} focal */
    function burst(cue, age, focal) {
        const distance = p.copy(cue).distanceTo(camera.position);
        // Keep a brief, readable flare out to the edge of the arcade lock.
        // Only nearby events need a cloud of individually moving fragments.
        const visibility = 1 - fade(distance, 15500, 17500);
        if (!visibility) return;
        const pixel = distance / Math.max(1, focal);
        const spread = 1 - Math.exp(-7 * age);
        const fire = 1 - fade(age, 0.14, 0.85);
        const count = reduced?.matches || pixel > 6 ? 5 : 12;
        const detail = 1 - fade(distance, 6000, 8500);
        const smokeAlpha = fade(age, 0, 0.55) * (1 - fade(age, 0.7, 3));
        for (let i = 0; i < count; i++) {
            const angle = cue.id + i * 2.4;
            const y = (i * 0.618 + 0.17) % 1;
            axis.set(Math.sin(angle), y * 2 - 1, Math.cos(angle));
            p.copy(cue).addScaledVector(axis, (6 + 8 * y) * spread);
            p.y += age * (3 + 4 * y);
            p.x += age * (2 + 2 * y);
            batch.paint(
                p,
                p,
                7 + age * 7 + y * 6,
                0.075 + 0.18 * y,
                0.068 + 0.16 * y,
                0.064 + 0.14 * y,
                smokeAlpha * visibility
            );
            batch.paint(
                p,
                p,
                (12 + 8 * y) * spread,
                3.8,
                0.31 + 0.53 * y,
                0.035,
                fire * visibility
            );
            if (!reduced?.matches && detail && age < 1.6) {
                p.copy(cue).addScaledVector(axis, age * (22 + 30 * y));
                p.y -= age * age * 6;
                q.copy(p).addScaledVector(axis, -3);
                batch.paint(
                    p,
                    q,
                    0.7 + 0.6 * y,
                    0.04,
                    0.027,
                    0.01,
                    detail * (1 - fade(age, 0.8, 1.6))
                );
                batch.paint(
                    p,
                    p,
                    Math.max(1.6, pixel),
                    6,
                    2,
                    0.18,
                    detail * fire
                );
            }
        }
        p.copy(cue);
        batch.paint(
            p,
            p,
            Math.max(21 + spread * 22, pixel * 6),
            6,
            2,
            0.25,
            visibility * 0.72 * fire
        );
        batch.paint(
            p,
            p,
            Math.max(12 + spread * 13, pixel * 2.5),
            8,
            7,
            4,
            visibility * (1 - fade(age, 0.12, 0.47))
        );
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
            for (let i = bursts.length - 1; i >= 0; i--) {
                const age = time - bursts[i].time;
                if (age >= 3) bursts.splice(i, 1);
                else burst(bursts[i], age, focal);
            }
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
