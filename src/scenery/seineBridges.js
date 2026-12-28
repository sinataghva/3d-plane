import { localBatch } from './localBatch.js';
import { elevatedMetro, railDeck } from './parisRailBridges.js';
import { createBridgeLandmark } from './parisBridgeLandmarks.js';
import * as THREE from 'three';

/** @typedef {[string,'road'|'rail'|'foot'|'mixed',number[][],number[][][]?]} Span */
/** @typedef {{x:number,z:number,y:number,nx:number,nz:number,w:number,depth:number, pier:boolean,arch:number}} Section */

/** Mapped centre positions and widths, with approximate clearances and pier spacing.
 * @param {Span[]} spans @param {(x:number,z:number)=>number} upper
 * @param {(x:number,z:number)=>number|undefined} water */
export function createSeineBridges(spans, upper, water) {
    const group = new THREE.Group();
    group.name = 'Seine bridge decks';
    const material = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide
    });
    /** @type {Map<string,{positions:number[],colors:number[]}>} */
    const regions = new Map();
    /** @type {Map<number,[Section,Section][]>} */
    const index = new Map();
    const stone = new THREE.Color(0xb9ac97),
        trim = new THREE.Color(0xd0c8b7),
        ballast = new THREE.Color(0x655e54),
        road = new THREE.Color(0x747474),
        steel = new THREE.Color(0x495751),
        walk = new THREE.Color(0xa69f94),
        under = new THREE.Color(0x625e55);
    /** @param {Section} s @param {number} offset @param {number} h @param {number} [along] */
    function point(s, offset, h, along = 0) {
        return [
            s.x + s.nx * offset + s.nz * along,
            s.y + h,
            s.z + s.nz * offset - s.nx * along
        ];
    }
    /** @type {NonNullable<ReturnType<typeof createBridgeLandmark>>[]} */
    const landmarks = [];
    /** @type {ReturnType<typeof railDeck>[]} */
    const tracks = [];
    const metroPaths = [];
    for (const [id, kind, path, lines] of spans) {
        const street = kind === 'road' || kind === 'mixed';
        const bercy = id === '183625692';
        const rouelle = id === '623828794';
        if (id === '62380199' || bercy) {
            const metro = elevatedMetro(!bercy, upper, material);
            metroPaths.push(metro.trainPath);
            group.add(metro.group);
            landmarks.push(metro);
            if (!bercy) continue;
        }
        const landmark = createBridgeLandmark(id, upper, material);
        if (landmark) {
            group.add(landmark.group);
            landmarks.push(landmark);
            continue;
        }
        const [cx, cz] = path[Math.floor(path.length / 2)];
        const key = Math.floor(cx / 2500) + ',' + Math.floor(cz / 2500);
        const batch = regions.get(key) ?? { positions: [], colors: [] };
        regions.set(key, batch);
        /** @param {THREE.Color} tint @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d */
        function quad(tint, a, b, c, d) {
            batch.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
            for (let i = 0; i < 6; i++)
                batch.colors.push(tint.r, tint.g, tint.b);
        }
        const last = path.length - 1;
        const distances = [0];
        for (let i = 1; i <= last; i++)
            distances.push(
                distances[i - 1] +
                    Math.hypot(
                        path[i][0] - path[i - 1][0],
                        path[i][1] - path[i - 1][1]
                    )
            );
        const length = distances[last];
        const bays = Math.max(1, Math.round(length / 53));
        const start = upper(path[0][0], path[0][1]),
            end = upper(path[last][0], path[last][1]);
        const masonry = street && length < 280;
        const sections = path.map(([x, z, width], i) => {
            const a = path[Math.max(0, i - 1)],
                b = path[Math.min(last, i + 1)];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const t = distances[i] / length;
            const rise = THREE.MathUtils.smoothstep(
                Math.min(distances[i], length - distances[i]),
                0,
                Math.min(length / 2, 58)
            );
            const level = water(x, z);
            const ground = upper(x, z);
            const grade = THREE.MathUtils.lerp(start, end, t);
            const y =
                0.16 +
                Math.max(
                    ground,
                    Math.min(grade, ground + 6),
                    level === undefined ? ground : level + 3
                ) +
                (length > 300 ? 7 : 4.6) * rise;
            const phase = (i * bays) / last;
            const pier = rouelle
                ? [6, 11, 16, 19, 28, 33].includes(i)
                : i > 0 &&
                  i < last &&
                  Math.round((Math.round(phase) * last) / bays) === i;
            return {
                x,
                z,
                y,
                nx: (a[1] - b[1]) / len,
                nz: (b[0] - a[0]) / len,
                w: width / 2,
                depth: masonry
                    ? 3.7 - 2.55 * (2 * (phase - Math.round(phase))) ** 2
                    : 1.55,
                arch:
                    rouelle && i >= 19 && i <= 28
                        ? 36 * ((i - 19) / 9) * (1 - (i - 19) / 9)
                        : 0,
                pier
            };
        });
        if (lines && !bercy) {
            const rails = railDeck(id, lines, sections, upper, material);
            tracks.push(rails);
            group.add(rails.group);
        }
        for (let i = 1; i <= last; i++) {
            const a = sections[i - 1],
                b = sections[i];
            const margin = Math.max(a.w, b.w) + 1;
            for (
                let gx = Math.floor((Math.min(a.x, b.x) - margin) / 200);
                gx <= Math.floor((Math.max(a.x, b.x) + margin) / 200);
                gx++
            )
                for (
                    let gz = Math.floor((Math.min(a.z, b.z) - margin) / 200);
                    gz <= Math.floor((Math.max(a.z, b.z) + margin) / 200);
                    gz++
                ) {
                    const cell = gx * 1024 + gz,
                        list = index.get(cell) || [];
                    list.push([a, b]);
                    index.set(cell, list);
                }
            /** @param {THREE.Color} color @param {number} l @param {number} r @param {number} h */
            const strip = (color, l, r, h) =>
                quad(
                    color,
                    point(a, l * a.w, h),
                    point(a, r * a.w, h),
                    point(b, r * b.w, h),
                    point(b, l * b.w, h)
                );
            strip(kind === 'foot' ? walk : street ? road : ballast, -1, 1, 0);
            quad(
                under,
                point(a, -a.w, -a.depth),
                point(b, -b.w, -b.depth),
                point(b, b.w, -b.depth),
                point(a, a.w, -a.depth)
            );
            if (kind === 'road' && a.w > 4) strip(trim, -0.009, 0.009, 0.035);
            for (const sign of [-1, 1]) {
                const u = sign * a.w,
                    v = sign * b.w;
                quad(
                    masonry ? stone : steel,
                    point(a, u, -a.depth),
                    point(a, u, 0),
                    point(b, v, 0),
                    point(b, v, -b.depth)
                );
                if (street) strip(walk, sign * 0.77, sign, 0.08);

                quad(
                    trim,
                    point(a, u, 0),
                    point(a, u, 0.28),
                    point(b, v, 0.28),
                    point(b, v, 0)
                );
                quad(
                    steel,
                    point(a, u, 0.28),
                    point(a, u, 1.05),
                    point(b, v, 1.05),
                    point(b, v, 0.28)
                );
                quad(
                    trim,
                    point(a, u, 1.05),
                    point(a, u - sign * 0.32, 1.05),
                    point(b, v - sign * 0.32, 1.05),
                    point(b, v, 1.05)
                );
            }
            if (!b.pier) continue;
            const low =
                Math.min(water(b.x, b.z) ?? upper(b.x, b.z), upper(b.x, b.z)) -
                b.y -
                1.5;
            const w = b.w + 0.38;
            const rim = [
                [-w, 0],
                [-w + 1.5, -1.7],
                [w - 1.5, -1.7],
                [w, 0],
                [w - 1.5, 1.7],
                [-w + 1.5, 1.7]
            ];
            for (let j = 0; j < rim.length; j++) {
                const [u, v] = rim[j],
                    [r, t] = rim[(j + 1) % rim.length];
                quad(
                    stone,
                    point(b, u, low, v),
                    point(b, r, low, t),
                    point(b, r, -0.6, t),
                    point(b, u, -0.6, v)
                );
            }
        }
    }
    for (const { positions, colors } of regions.values()) {
        const geometry = new THREE.BufferGeometry();
        const local = localBatch(positions);
        geometry.setAttribute(
            'position',
            new THREE.BufferAttribute(local.position, 3)
        );
        geometry.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(colors, 3)
        );
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(local.x, 0, local.z);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    return {
        mesh: group,
        metroPaths,
        /** @param {{x:number,y:number,z:number}} camera @param {string} quality */
        update(camera, quality) {
            for (const l of landmarks) l.update(camera, quality);
            for (const l of tracks) l.update(camera, quality);
        },
        /** @param {number} x @param {number} z @param {number} y @param {number} clearance */
        contains(x, z, y, clearance) {
            for (const l of landmarks)
                if (l.contains(x, z, y, clearance)) return true;
            const nearby = index.get(
                Math.floor(x / 200) * 1024 + Math.floor(z / 200)
            );
            if (!nearby) return false;
            for (const [a, b] of nearby) {
                const dx = b.x - a.x,
                    dz = b.z - a.z;
                const t = THREE.MathUtils.clamp(
                    ((x - a.x) * dx + (z - a.z) * dz) /
                        (dx * dx + dz * dz || 1),
                    0,
                    1
                );
                const h = THREE.MathUtils.lerp(a.y, b.y, t);
                if (y > h + 1.05 + clearance) {
                    const arch = THREE.MathUtils.lerp(a.arch, b.arch, t);
                    if (
                        arch > 0 &&
                        y <= h + arch + 1.6 + clearance &&
                        Math.abs(
                            Math.hypot(x - a.x - t * dx, z - a.z - t * dz) - 5.3
                        ) <
                            0.8 + clearance
                    )
                        return true;
                    continue;
                }
                const r = THREE.MathUtils.lerp(a.w, b.w, t);
                if (
                    Math.hypot(x - a.x - t * dx, z - a.z - t * dz) >
                    r + clearance
                )
                    continue;
                if (
                    y >=
                    h - THREE.MathUtils.lerp(a.depth, b.depth, t) - clearance
                )
                    return true;
                if (
                    (a.pier && t * Math.hypot(dx, dz) < 1.7 + clearance) ||
                    (b.pier && (1 - t) * Math.hypot(dx, dz) < 1.7 + clearance)
                )
                    return true;
            }
            return false;
        }
    };
}
