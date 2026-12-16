/** @typedef {import('./parisArchitecture.js').Batch} Batch */
const silver = 0xd4e1e3,
    steel = 0x78949e,
    bronze = 0xc79b75;
const blue = [0x527686, 0x6994a6, 0x84a8b7, 0xabc5d1];
const green = [0x386162, 0x4c7b80, 0x779fa4, 0x99b9bb];

// Each plan vertex carries the height of the roof at that corner. The same
// triangles form the sloping crowns and the upper limit for collisions.
/** @typedef {{plan:number[][],glass:number[],frame:number}} Facade */
/** @param {number[][]} plan */
function face(plan, glass = blue, frame = silver) {
    return { plan, glass, frame };
}
const d2 = Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12;
    return [28 * Math.cos(a), 15 * Math.sin(a) * (1 - 0.31 * Math.cos(a)), 164];
});
/** @type {Record<string,Facade[]>} */
const offices = {
    'tour-first': [
        face([
            [-32, -29, 152],
            [-8, -29, 164],
            [6, 0, 179],
            [-13, 12, 164],
            [-37, -10, 153]
        ]),
        face(
            [
                [-10, -29, 204],
                [26, -34, 225],
                [37, -20, 209],
                [10, 10, 187],
                [-8, 4, 190]
            ],
            green
        ),
        face(
            [
                [-13, 5, 178],
                [16, -6, 190],
                [27, 18, 169],
                [26, 34, 162],
                [4, 34, 165]
            ],
            blue
        )
    ],
    hekla: [
        face(
            [
                [-22, -38, 199],
                [-12, -36, 220],
                [22, -2, 196],
                [19, 19, 183],
                [-17, 38, 172],
                [-22, 13, 181]
            ],
            green,
            bronze
        )
    ],
    'saint-gobain': [
        face(
            [
                [-22, -19, 153],
                [22, -19, 160],
                [22, 19, 140],
                [-22, 19, 138]
            ],
            green
        ),
        face([
            [-21, -20, 177],
            [-3, -20, 165],
            [-3, 9, 161],
            [-21, 9, 173]
        ]),
        face([
            [1, -18, 146],
            [20, -18, 153],
            [20, 20, 167],
            [1, 20, 156]
        ])
    ],
    majunga: [
        face(
            [
                [-37, -17, 163],
                [-12, -17, 175],
                [-10, 16, 168],
                [-36, 14, 163]
            ],
            green
        ),
        face([
            [-13, -14, 188],
            [11, -17, 195],
            [13, 13, 186],
            [-12, 17, 185]
        ]),
        face(
            [
                [11, -17, 184],
                [32, -16, 177],
                [37, 17, 174],
                [11, 12, 181]
            ],
            green
        )
    ],
    'the-link': [
        face([
            [-53, -16, 231],
            [-41, -27, 238],
            [-7, -27, 242],
            [4, -9, 239],
            [-25, 21, 234],
            [-51, 27, 229]
        ]),
        face(
            [
                [7, -3, 172],
                [29, -26, 178],
                [42, -27, 177],
                [53, -10, 174],
                [17, 27, 169],
                [6, 22, 171]
            ],
            green
        )
    ],
    areva: [
        face(
            [
                [-21, -27, 184],
                [21, -27, 184],
                [21, 27, 184],
                [-21, 27, 184]
            ],
            [0x2d353d, 0x35404b, 0x3c4652, 0x475462],
            0x526372
        )
    ],
    coupole: [
        face(
            [
                [-25, -28, 159],
                [5, -44, 159],
                [16, -26, 159],
                [-16, -8, 159]
            ],
            green
        ),
        face([
            [-20, -12, 187],
            [17, -30, 187],
            [30, 1, 187],
            [-8, 21, 187]
        ]),
        face(
            [
                [-24, 4, 146],
                [11, -13, 146],
                [30, 30, 146],
                [14, 45, 146],
                [-12, 26, 146]
            ],
            green
        )
    ],
    'tour-d2': [face(d2)]
};
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function towerContains(id, x, y, z) {
    if (
        id === 'the-link' &&
        x >= -20 &&
        x <= 14 &&
        Math.abs(z - 6) <= 7 &&
        y >= 32 &&
        y <= 164
    )
        return true;
    if (id === 'tour-d2' && y > 164)
        return (x / 28) ** 2 + (z / 15) ** 2 + ((y - 164) / 11) ** 2 <= 1;
    return offices[id].some(({ plan }) => {
        const [a, b, h] = plan[0];
        for (let i = 2; i < plan.length; i++) {
            const [c, d, j] = plan[i - 1],
                [e, f, k] = plan[i];
            const det = (c - a) * (f - b) - (e - a) * (d - b);
            const u = ((x - a) * (f - b) - (z - b) * (e - a)) / det,
                v = ((z - b) * (c - a) - (x - a) * (d - b)) / det;
            if (
                u >= 0 &&
                v >= 0 &&
                u + v <= 1 &&
                y <= h + u * (j - h) + v * (k - h)
            )
                return true;
        }
        return false;
    });
}

/** @param {string} id */
export function tower(id) {
    /** @param {Batch} base @param {Batch} mid @param {Batch} near */
    return (base, mid, near) => {
        for (const { plan, glass, frame } of offices[id]) {
            const point = (/** @type {number[]} */ v) => [v[0], v[2], v[1]];
            for (let i = 2; i < plan.length; i++)
                base.triangle(
                    point(plan[0]),
                    point(plan[i - 1]),
                    point(plan[i]),
                    steel
                );
            for (const [i, a] of plan.entries()) {
                const b = plan[(i + 1) % plan.length],
                    dx = b[0] - a[0],
                    dz = b[1] - a[1],
                    length = Math.hypot(dx, dz);
                const edge = (
                    /** @type {number} */ t,
                    /** @type {number} */ y,
                    out = 0
                ) => [
                    a[0] + t * dx + (out * dz) / length,
                    y,
                    a[1] + t * dz - (out * dx) / length
                ];
                const top = (/** @type {number} */ t) =>
                    a[2] + t * (b[2] - a[2]);
                const count = id === 'tour-d2' ? 2 : 4;
                for (let j = 0; j < count; j++) {
                    const lo = (/** @type {number} */ t) =>
                            -4 + ((top(t) + 4) * j) / count,
                        hi = (/** @type {number} */ t) =>
                            -4 + ((top(t) + 4) * (j + 1)) / count;
                    base.quad(
                        edge(0, lo(0)),
                        edge(1, lo(1)),
                        edge(1, hi(1)),
                        edge(0, hi(0)),
                        glass[j === count - 1 ? 3 : j]
                    );
                }
                if (id !== 'tour-d2') {
                    mid.bar(edge(0, 0), point(a), 0.78, frame);
                    mid.bar(point(a), point(b), 1.25, frame);
                    const spacing = id === 'hekla' ? 3.4 : 5;
                    for (let s = spacing; s < length - 1; s += spacing) {
                        const t = s / length,
                            w = (id === 'hekla' ? 0.62 : 0.28) / length;
                        mid.quad(
                            edge(t, 1, 0.25),
                            edge(t + w, 1, 0.25),
                            edge(t + w, top(t + w), 0.25),
                            edge(t, top(t), 0.25),
                            frame
                        );
                    }
                }
                for (let y = 5; y < Math.min(a[2], b[2]) - 1; y += 3.85) {
                    const level = Math.round((y - 5) / 3.85) % 8 === 0;
                    (level ? mid : near).quad(
                        edge(0, y, 0.14),
                        edge(1, y, 0.14),
                        edge(1, y + (level ? 0.92 : 0.46), 0.14),
                        edge(0, y + (level ? 0.92 : 0.46), 0.14),
                        level ? steel : 0x3c5965
                    );
                }
            }
        }
        if (id === 'the-link') {
            base.box(-3, 32, 6, 34, 132, 14, 0x4c6972);
            for (let i = 0; i < 30; i++)
                mid.box(
                    -3,
                    32 + i * 4.45,
                    6,
                    35,
                    1.05,
                    15,
                    i % 3 ? steel : 0x829779
                );
        }
        if (id === 'tour-d2') {
            const ring = (/** @type {number} */ i, /** @type {number} */ j) => {
                const [x, z] = d2[(i + 24) % 24],
                    angle = (Math.max(0, j - 12) * Math.PI) / 6;
                return [
                    x * Math.cos(angle) * 1.018,
                    j <= 12 ? (j * 164) / 12 : 164 + 11 * Math.sin(angle),
                    z * Math.cos(angle) * 1.025
                ];
            };
            for (let i = 0; i < 24; i++)
                for (let j = 0; j < 15; j++) {
                    if (j >= 12)
                        base.quad(
                            ring(i, j),
                            ring(i + 1, j),
                            ring(i + 1, j + 1),
                            ring(i, j + 1),
                            blue[2]
                        );
                    if ((i + j) % 2 === 0)
                        for (const d of [-1, 1])
                            mid.bar(
                                ring(i, j),
                                ring(i + d, j + 1),
                                0.68,
                                silver
                            );
                }
        }
    };
}
