import { gardenTrees } from './parisGardenTrees.js';
import { Group, MathUtils } from 'three';
import { Batch, layeredModel } from './parisArchitecture.js';

const stone = 0xc6b69e,
    trim = 0xeadcc3,
    shade = 0x998e7c,
    bronze = 0x40584f;
const sides = [-1, 1];
const yaw = -0.491,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
const cx = 1205,
    cz = 1418;

/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {number} h */
function monument(base, mid, near, h) {
    // Equestrian statue on the island, facing Place Dauphine.
    const x = -25,
        z = 29.3;
    base.box(-20, h - 4, 30, 18.3, 4, 22, stone);
    base.box(-20, h, 30, 18.3, 0.24, 22, trim);
    base.box(x, h + 0.24, z, 7, 0.6, 4.6, shade);
    base.box(x, h + 0.84, z, 5.75, 3.54, 3.45, stone);
    base.box(x, h + 4.38, z, 6.12, 0.51, 3.95, trim);
    for (const sign of sides) {
        mid.box(x, h + 1.47, z + sign * 1.76, 3.8, 2.1, 0.17, bronze);
        for (const offset of sides)
            mid.bar(
                [x + offset * 1.39, h + 4.89, z + sign * 0.44],
                [x + offset, h + 6.65, z + sign * 0.44],
                0.37,
                bronze
            );
    }
    base.bar([x - 1.6, h + 6.67, z], [x + 1.4, h + 6.67, z], 1.66, bronze);
    base.bar([x + 1.14, h + 6.67, z], [x + 1.97, h + 8.05, z], 1.09, bronze);
    mid.bar([x + 1.95, h + 8.13, z], [x + 2.7, h + 7.82, z], 0.78, bronze);
    mid.bar([x - 1.4, h + 6.91, z], [x - 2.27, h + 5.23, z], 0.46, bronze);
    base.column(x, h + 7.1, z, 0.48, 1.64, bronze);
    mid.column(x, h + 8.74, z, 0.34, 0.62, bronze);
    near.bar([x, h + 8.17, z], [x + 1.31, h + 7.86, z], 0.28, bronze);
    near.bar([x + 1.31, h + 7.86, z], [x + 1.34, h + 9.32, z], 0.14, bronze);
}

// Keep the low garden inside the two shorelines. The mapped tip tapers
// from a 43 m wide terrace to a point under the willow at the river fork.
/** @param {Batch} base @param {Batch} mid @param {Batch} near
 * @param {(x:number,z:number)=>number} ground @param {number} landing */
function islandGarden(base, mid, near, ground, landing) {
    const { tree, random, dispose } = gardenTrees(base, ground, 200452259);
    const center = (/** @type {number} */ x) => 30 + 0.045 * x;
    const width = (/** @type {number} */ x) => 2.6 + (x + 145) * 0.145;
    const p = (/** @type {number} */ x, /** @type {number} */ offset) => {
        const z = center(x) + offset;
        return [x, ground(x, z) + 0.23, z];
    };
    for (let i = 0; i < 24; i++) {
        const a = -149 + 5 * i,
            b = a + 5;
        for (const sign of sides) {
            const u = sign * width(a),
                v = sign * width(b);
            base.quad(p(a, 0), p(a, u), p(b, v), p(b, 0), 0x6a814b);
            mid.quad(
                p(a, u),
                p(a, u + sign * 1.6),
                p(b, v + sign * 1.6),
                p(b, v),
                0xbdae92
            );
            if (i % 2 === 1 && i > 1) {
                const x = a + random() * 3;
                tree(
                    x,
                    center(x) + sign * (width(x) - 2.5),
                    0.72 + random() * 0.29
                );
            }
        }
        if (i > 10 && i < 21) {
            const u = 1.6 + random() * 2;
            tree(a, center(a) + (i % 2 ? u : -u), 0.62);
        }
    }
    tree(-149, center(-149), 0.94);
    dispose();
    // Broad steps lead down from the statue terrace to the riverside path.
    const bottom = ground(-35, 30) + 0.27;
    for (let i = 0; i < 10; i++)
        near.box(
            -34.9 + i * 0.6,
            bottom - 0.5,
            30,
            0.61,
            0.5 + ((landing + 0.24 - bottom) * (i + 1)) / 10,
            5.6,
            trim
        );
}

/** Two OSM outlines, one continuous road over Île de la Cité. Coordinates are distances along its common axis.
 * @param {boolean} north @param {(x:number,z:number)=>number} upper
 * @param {import('three').MeshLambertMaterial} paint */
export function pontNeuf(north, upper, paint) {
    const group = new Group(),
        base = new Batch(),
        mid = new Batch(),
        near = new Batch();
    const origin = upper(cx, cz);
    group.position.set(cx, origin, cz);
    group.rotation.y = yaw;
    group.name = north ? 'Pont Neuf · Grand Bras' : 'Pont Neuf · Petit Bras';
    const start = north ? -140 : 30,
        end = north ? 30 : 134;
    const first = north ? -133 : 59,
        last = north ? 0 : 128,
        count = north ? 7 : 5;
    const pitch = (last - first) / count,
        half = pitch / 2 - 1.35;
    const centre = (/** @type {number} */ t) => -0.014 * t;
    const bank = north ? start : end;
    const bankHeight = upper(cx + s * bank, cz + c * bank) - origin + 0.25;
    const grade = (/** @type {number} */ t) => {
        const u = (t - 30) / (bank - 30);
        return (
            MathUtils.lerp(1.48, bankHeight, u) + 2.25 * Math.sin(u * Math.PI)
        );
    };
    const rise = north ? 4.7 : 3.88;
    const soffit = (/** @type {number} */ t, /** @type {number} */ center) => {
        const v = (t - center) / half;
        return grade(t) - 1.32 - rise * (1 - Math.sqrt(Math.max(0, 1 - v * v)));
    };
    const point = (
        /** @type {number} */ x,
        /** @type {number} */ y,
        /** @type {number} */ z
    ) => [x + centre(z), y, z];
    // Use the same elliptical curve for the masonry underside and clearance.
    for (let i = 0; i < count; i++) {
        const center = first + (i + 0.5) * pitch;
        for (let j = 0; j < 14; j++) {
            const a = center - half * Math.cos((j * Math.PI) / 14),
                b = center - half * Math.cos(((j + 1) * Math.PI) / 14);
            const h = soffit(a, center),
                k = soffit(b, center);
            base.quad(
                point(-11, h, a),
                point(11, h, a),
                point(11, k, b),
                point(-11, k, b),
                shade
            );
            for (const sign of sides) {
                const x = sign * 11;
                base.quad(
                    point(x, h, a),
                    point(x, k, b),
                    point(x, grade(b), b),
                    point(x, grade(a), a),
                    stone
                );
                const u = x + sign * 0.08;
                mid.quad(
                    point(u, h, a),
                    point(u, k, b),
                    point(u, k + 0.69, b),
                    point(u, h + 0.69, a),
                    j % 2 ? trim : 0xd9cbb3
                );
            }
        }
    }
    for (let i = 0; i <= count; i++) {
        const t = first + i * pitch,
            h = grade(t),
            x = centre(t);
        base.box(x, h - 14, t, 22, 13.93, 2.73, stone);
        if (i === 0 || i === count) continue;
        for (const sign of sides) {
            const u = x + sign * 10.83;
            base.column(u, h - 14, t, 1.52, 12.3, stone, 10);
            base.revolve(
                u,
                t,
                [
                    [1.5, h - 2],
                    [2.5, h - 0.53],
                    [2.5, h + 0.17],
                    [0, h + 0.17]
                ],
                stone,
                12
            );
            mid.revolve(
                u,
                t,
                [
                    [2.5, h + 0.17],
                    [2.5, h + 1.13],
                    [2.18, h + 1.13],
                    [2.18, h + 0.17]
                ],
                trim,
                12
            );
            near.column(u, h + 0.15, t, 0.14, 3.84, bronze, 6);
            near.column(u, h + 3.99, t, 0.36, 0.78, trim, 6);
        }
    }
    for (const [a, b] of [
        [start, first],
        [last, end]
    ]) {
        const t = (a + b) / 2;
        base.box(centre(t), grade(t) - 12, t, 22, 10.3, b - a, stone);
        for (const sign of sides) {
            const x = 11 * sign;
            base.quad(
                point(x, grade(a), a),
                point(x, grade(b), b),
                point(x, grade(b) - 5, b),
                point(x, grade(a) - 5, a),
                stone
            );
        }
    }
    const parts = Math.ceil((end - start) / 4);
    for (let i = 0; i < parts; i++) {
        const a = MathUtils.lerp(start, end, i / parts),
            b = MathUtils.lerp(start, end, (i + 1) / parts);
        const h = grade(a),
            k = grade(b);
        base.quad(
            point(-11, h, a),
            point(11, h, a),
            point(11, k, b),
            point(-11, k, b),
            0x6a6964
        );
        for (const sign of sides) {
            const x = 11 * sign;
            base.quad(
                point(x, h + 0.13, a),
                point(sign * 6.4, h + 0.13, a),
                point(sign * 6.4, k + 0.13, b),
                point(x, k + 0.13, b),
                0xb7ad9e
            );
            if (a > 6 && b < 54) continue;
            base.quad(
                point(x, h - 0.16, a),
                point(x, k - 0.16, b),
                point(x, k + 1.05, b),
                point(x, h + 1.05, a),
                stone
            );
            mid.quad(
                point(x, h + 1.05, a),
                point(x, k + 1.05, b),
                point(x - sign * 0.51, k + 1.05, b),
                point(x - sign * 0.51, h + 1.05, a),
                trim
            );
            mid.bar(point(x, h - 0.24, a), point(x, k - 0.24, b), 0.56, trim);
            for (const t of [a, (a + b) / 2])
                near.box(
                    centre(t) + x,
                    grade(t) - 0.9,
                    t,
                    0.6,
                    0.51,
                    0.51,
                    shade
                );
        }
    }
    if (north) {
        monument(base, mid, near, grade(30));
        islandGarden(
            base,
            mid,
            near,
            (x, z) => upper(cx + x * c + z * s, cz - x * s + z * c) - origin,
            grade(30)
        );
    }
    return {
        ...layeredModel(group, [base, mid, near], paint, 140),
        /** @param {number} wx @param {number} wz @param {number} wy @param {number} r */
        contains(wx, wz, wy, r) {
            const t = (wx - cx) * s + (wz - cz) * c,
                u = (wx - cx) * c - (wz - cz) * s,
                y = wy - origin;
            if (
                north &&
                Math.abs(u + 20) < 9.2 + r &&
                Math.abs(t - 30) < 11 + r
            ) {
                if (y <= grade(30) + 0.24 + r) return true;
                if (
                    Math.abs(u + 25) < 3.5 + r &&
                    Math.abs(t - 29.3) < 2.3 + r &&
                    y <= grade(30) + 9.4 + r
                )
                    return true;
            }
            const x = Math.abs(u - centre(t));
            if (t < start - r || t > end + r || x > 13.33 + r) return false;
            const pier = first + pitch * Math.round((t - first) / pitch);
            if (
                pier > first &&
                pier < last &&
                Math.hypot(t - pier, x - 10.83) < 2.5 + r &&
                y <= grade(pier) + 1.13 + r
            )
                return true;
            if (x > 11 + r || y > grade(t) + 1.05 + r) return false;
            if (t <= first || t >= last) return true;
            const center =
                first + (Math.floor((t - first) / pitch) + 0.5) * pitch;
            return (
                Math.abs(t - center) >= half - r || y >= soffit(t, center) - r
            );
        }
    };
}
