/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const limestone = 0xd6c6ab,
    trim = 0xefe3cd,
    bronze = 0x394844,
    patina = 0x526159,
    iron = 0x36403f;
const sides = [-1, 1];
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {(x:number,z:number)=>number} ground */
export function placeDuTrocadero(base, mid, near, ground) {
    const x = 2,
        z = -76,
        g = ground(x, z);
    // The circular carriageway is clipped by a straight crossing at the palais.
    const point = (
        /** @type {number} */ angle,
        /** @type {number} */ r,
        h = 0
    ) => {
        const u = x + r * Math.sin(angle),
            v = -87 - r * Math.cos(angle);
        return [u, ground(u, v) + h, v];
    };
    for (let i = -32; i < 32; i++) {
        const a = i * 0.067,
            b = a + 0.067;
        base.quad(
            point(a, 39, 0.32),
            point(a, 45, 0.32),
            point(b, 45, 0.32),
            point(b, 39, 0.32),
            limestone
        );
        mid.bar(point(a, 45, 0.42), point(b, 45, 0.42), 0.34, trim);
        mid.bar(point(a, 39, 0.48), point(b, 39, 0.48), 0.43, trim);
        if (i % 4 === 0) {
            const [u, h, v] = point(a, 42, 0.35);
            mid.column(u, h, v, 0.115, 4.7, iron);
            near.column(u, h, v, 0.32, 0.49, iron);
            near.revolve(
                u,
                v,
                [
                    [0.19, h + 4.5],
                    [0.38, h + 5.23],
                    [0.18, h + 5.34],
                    [0, h + 5.45]
                ],
                trim,
                6
            );
            const c = point(a + 0.06, 39.8, 0.87),
                d = point(a + 0.14, 39.8, 0.87);
            near.bar(c, d, 0.47, 0x806444);
            for (const p of [c, d])
                near.column(p[0], p[1] - 0.55, p[2], 0.14, 0.55, iron);
        }
    }
    base.column(x, g - 1, z, 14, 1.52, limestone, 40);
    mid.column(x, g + 0.52, z, 11, 0.12, 0xb7aa96, 40);
    mid.column(x, g + 0.64, z, 10.4, 0.08, 0xe1d6c1, 40);
    for (const s of sides) {
        // Flat paths meet the edge of the circular paving.
        base.quad(
            [x + s * 10.2, g + 0.45, z - 8.8],
            [x + s * 11.8, g + 0.45, z - 6.8],
            point(s * 1.17, 39, 0.32),
            point(s * 1.1, 39, 0.32),
            limestone
        );
        mid.box(x + s * 9, g - 1, z + 11, 1.68, 1.75, 16, limestone);
        mid.box(x + s * 9, g + 0.75, z + 11, 1.82, 0.24, 16, trim);
    }
    for (let i = 0; i < 5; i++)
        base.box(
            x,
            g + 0.7 + i * 0.22,
            z,
            8 - i * 0.8,
            0.22,
            10 - i * 0.8,
            trim
        );
    base.block(
        { x, z, w: 3.74, d: 6.14, angle: 0 },
        g + 1.8,
        4.43,
        limestone,
        3.15,
        5.6
    );
    mid.box(x, g + 6.23, z, 3.54, 0.35, 6.14, trim);
    mid.box(x, g + 6.58, z, 2.77, 0.27, 5.46, bronze);
    mid.box(x, g + 3.1, z + 2.99, 1.64, 1, 0.12, 0x837459);
    const y = g + 6.85;
    const at = (
        /** @type {number} */ a,
        /** @type {number} */ b,
        /** @type {number} */ c
    ) => [x + a, y + b, z + c];
    /** @param {Batch} batch @param {number} a @param {number} b @param {number} c @param {number} w @param {number} h @param {number} d */
    function oval(batch, a, b, c, w, h, d, color = bronze) {
        batch.revolve(
            x + a,
            z + c,
            [-1, -0.72, -0.34, 0.16, 0.68, 1].map((t) => [
                w * Math.sqrt(1 - t * t),
                y + b + h * t,
                d * Math.sqrt(1 - t * t)
            ]),
            color,
            10
        );
    }
    oval(base, 0, 2.31, -0.23, 0.77, 0.84, 1.81);
    oval(mid, 0, 2.39, -1.37, 0.79, 0.91, 0.85);
    oval(mid, 0, 2.49, 0.89, 0.72, 0.92, 0.79);
    base.bar(at(0, 2.47, 0.79), at(0, 3.99, 1.51), 0.94, bronze);
    oval(mid, 0, 3.41, 1.19, 0.51, 0.87, 0.61);
    oval(base, 0, 4.03, 1.79, 0.4, 0.47, 0.68);
    mid.bar(at(0, 4, 1.96), at(0, 3.54, 2.46), 0.51, bronze);
    oval(mid, 0, 3.53, 2.4, 0.29, 0.26, 0.35);
    mid.bar(at(0, 2.84, -1.8), at(0.16, 1.4, -2.36), 0.38, patina);
    mid.bar(at(0.16, 1.4, -2.36), at(-0.18, 0.38, -2.46), 0.31, patina);
    for (const s of sides) {
        near.bar(
            at(s * 0.21, 4.22, 1.55),
            at(s * 0.26, 4.75, 1.6),
            0.14,
            patina
        );
        for (const f of sides) {
            const raised = f === 1 && s === 1;
            const foot = f === 1 ? 1.19 + s * 0.49 : -1.45 + s * 0.56;
            const knee = at(
                0.49 * s,
                raised ? 1.48 : 0.98,
                f === 1 ? (raised ? 1.96 : 1.04) : -1.73
            );
            const ankle = at(0.48 * s, raised ? 0.7 : 0.15, foot);
            base.bar(at(0.49 * s, 2.42, f * 1.15), knee, 0.39, bronze);
            mid.bar(knee, ankle, 0.245, bronze);
            oval(
                near,
                0.48 * s,
                raised ? 0.67 : 0.14,
                foot + 0.09,
                0.19,
                0.16,
                0.27
            );
        }
        mid.bar(
            at(s * 0.48, 3.27, -0.32),
            at(s * 0.79, 2.56, 0.38),
            0.36,
            patina
        );
        mid.bar(
            at(s * 0.79, 2.56, 0.38),
            at(s * 0.77, 1.85, 0.21),
            0.27,
            bronze
        );
        mid.bar(
            at(s * 0.38, 4.46, -0.24),
            at(s * 0.51, 3.83, -0.06),
            0.255,
            patina
        );
        mid.bar(
            at(s * 0.51, 3.83, -0.06),
            at(s * 0.31, 3.74, 0.61),
            0.21,
            bronze
        );
        near.bar(
            at(s * 0.31, 3.74, 0.61),
            at(s * 0.34, 3.65, 2.29),
            0.052,
            0x293734
        );
    }
    base.revolve(
        x,
        z - 0.27,
        [
            [0.64, y + 2.85, 0.76],
            [0.41, y + 3.78, 0.42],
            [0.55, y + 4.54, 0.36],
            [0.21, y + 4.74, 0.23]
        ],
        patina,
        10
    );
    oval(base, 0, 4.98, -0.21, 0.294, 0.39, 0.33);
    mid.column(x, y + 5.24, z - 0.21, 0.377, 0.22, patina, 12);
    near.box(x, y + 5.21, z + 0.12, 0.5, 0.072, 0.33, bronze);
}
