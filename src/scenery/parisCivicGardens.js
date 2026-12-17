// Garden coordinates use the adjoining palace's axes. Subdivide long paths so
// the gravel follows the local terrain without flattening streets or quays.
/** @typedef {import('./parisArchitecture.js').Batch} Batch */
/** @typedef {(x:number,z:number)=>number} Ground */
const gravel = 0xbfb39d,
    grass = 0x7c8c58,
    hedge = 0x51683b,
    stone = 0xe6d9bf,
    water = 0x557f7d;
const sides = [-1, 1];
/** @param {string} id @param {Batch} base @param {Batch} mid @param {Batch} near @param {Ground} ground */
export function gardens(id, base, mid, near, ground) {
    const pt = (x = 0, z = 0, y = 0) => [x, ground(x, z) + y, z];
    function bed(x = 0, z = 0, w = 1, d = 1, tint = gravel, y = 0.47) {
        const m = Math.ceil(w / 14),
            n = Math.ceil(d / 14);
        for (let i = 0; i < m; i++)
            for (let j = 0; j < n; j++) {
                const a = x - w / 2 + (w * i) / m,
                    b = z - d / 2 + (d * j) / n;
                base.quad(
                    pt(a, b, y),
                    pt(a, b + d / n, y),
                    pt(a + w / m, b + d / n, y),
                    pt(a + w / m, b, y),
                    tint
                );
            }
    }
    function grove(x = 0, z = 0, count = 8, step = 9, r = 4) {
        for (let i = 0; i < count; i++) {
            const a = z + step * i,
                y = ground(x, a),
                height = r * (1.9 + 0.27 * Math.sin(i * 7 + x));
            mid.revolve(
                x,
                a,
                [
                    [r * 0.54, y + 2],
                    [r, y + height * 0.68],
                    [r * 0.75, y + height],
                    [0, y + height + 1]
                ],
                [0x62784a, 0x597341, 0x49623a, 0x536e45][i % 4],
                6
            );
            // A small inset shade keeps the canopy grounded beyond shadow range.
            const v = r * 0.7;
            mid.quad(
                pt(x - v, a - v, 0.59),
                pt(x - v, a + v, 0.59),
                pt(x + v, a + v, 0.59),
                pt(x + v, a - v, 0.59),
                0x526044
            );
            near.box(x, y, a, 0.64, 3, 0.64, 0x64523b);
        }
    }
    function lawn(x = 0, z = 0, w = 15, d = 24) {
        bed(x, z, w, d, hedge, 0.7);
        bed(x, z, w - 2.7, d - 2.7, grass, 0.88);
        for (const s of sides) {
            bed(x + s * (w / 2 - 2.7), z, 0.9, d - 5, 0xa48b65, 0.99);
            bed(x, z + s * (d / 2 - 2.7), w - 6, 0.9, 0xa48b65, 0.99);
        }
        for (const s of sides)
            for (const t of sides) {
                const a = x + s * (w / 2 - 2),
                    b = z + t * (d / 2 - 2);
                near.column(a, ground(a, b) + 0.8, b, 1.3, 1.7, hedge, 6);
            }
    }
    function basin(x = 0, z = 0, w = 10, d = 10, n = 16) {
        const ring = (i = 0, k = 0, y = 0) => {
            const a = ((i + 0.5) * Math.PI * 2) / n;
            return pt(x + (w + k) * Math.cos(a), z + (d + k) * Math.sin(a), y);
        };
        for (let i = 0; i < n; i++) {
            base.triangle(
                pt(x, z, 0.81),
                ring(i + 1, 0, 0.81),
                ring(i, 0, 0.81),
                water
            );
            mid.quad(
                ring(i, 0, 1.04),
                ring(i + 1, 0, 1.04),
                ring(i + 1, 1, 1.04),
                ring(i, 1, 1.04),
                stone
            );
            mid.quad(
                ring(i, 0, 0.7),
                ring(i + 1, 0, 0.7),
                ring(i + 1, 0, 1.04),
                ring(i, 0, 1.04),
                stone
            );
        }
    }
    switch (id) {
        case 'luxembourg':
            bed(13, 169, 156, 188);
            for (const s of sides)
                for (const t of sides) {
                    // Diagonal walks around the basin.
                    const a = 13 + s * 41,
                        b = 183 + t * 39;
                    mid.quad(
                        pt(a, b, 0.72),
                        pt(a - 12 * s, b, 0.72),
                        pt(a - 26 * s, b - 10 * t, 0.72),
                        pt(a, b - 25 * t, 0.72),
                        grass
                    );
                }
            for (const s of sides) {
                for (const z of [117, 245]) {
                    lawn(13 + 34 * s, z, 57, z === 117 ? 41 : 26);
                    for (let i = -1; i <= 1; i++)
                        near.column(
                            13 + 34 * s + i * 16,
                            ground(13 + 34 * s + i * 16, z) + 1,
                            z,
                            3.8,
                            0.28,
                            0xb38665,
                            10
                        );
                }
                lawn(13 + s * 58, 184, 19, 78);
                grove(13 + s * 80, 88, 18, 10, 5);
                grove(13 + s * 91, 93, 17, 10, 5.6);
            }
            // Trace the mapped Grand Bassin rather than moving its water contact.
            basin(13, 182.5, 26, 31, 8);
            for (const s of sides)
                for (let z = 91; z < 257; z += 12) {
                    const x = 13 + s * 72;
                    mid.box(x, ground(x, z), z, 1.8, 2.1, 1.8, stone);
                    near.column(x, ground(x, z) + 2, z, 0.49, 2.1, stone);
                }
            break;
        case 'palais-royal':
            bed(11, -175, 84, 219);
            for (const s of sides) {
                for (const t of sides) lawn(11 + s * 12, -175 + t * 55, 19, 75);
                grove(11 + s * 29, -273, 23, 9, 3.9);
                grove(11 + s * 37, -273, 23, 9, 3.9);
            }
            basin(11, -175, 12, 12, 24);
            bed(11, -10, 86, 45, 0xcac6ba);
            // Buren's striped columns vary in height across the Cour d'honneur.
            for (let i = -10; i <= 10; i++)
                for (let j = -5; j <= 5; j++) {
                    const x = 11 + i * 3.9,
                        z = -10 + j * 3.85,
                        h = 1.35 + Math.cos(i * 0.72) * Math.cos(j * 0.8),
                        y = ground(x, z) + 0.48;
                    mid.box(x, y, z, 0.72, h, 0.72, 0x45464a);
                    near.box(x, y, z, 0.29, h + 0.03, 0.79, stone);
                }
            break;
        case 'elysee':
            bed(-1, -14, 33, 45);
            bed(-3, 107, 48, 141);
            bed(-3, 107, 42, 134, grass, 0.71);
            // The southern park opens into a broader, irregular grove.
            for (let i = 0; i < 7; i++)
                grove(-44 + i * 12, 166 + Math.sin(i * 3) * 6, 3, 9, 5.5);
            for (const s of sides) {
                grove(-3 + s * 29, 67, 13, 9, 5);
                grove(-3 + s * 39, 78, 11, 10, 6);
                lawn(-3 + s * 12, 49, 15, 16);
                for (let i = 0; i < 4; i++)
                    grove(
                        -3 + s * (34 + Math.sin(i * 4) * 10),
                        70 + i * 22,
                        2,
                        7,
                        5.5
                    );
            }
            basin(-6, 190, 7, 6);
            break;
        case 'matignon':
            bed(3, 87, 46, 99);
            for (const s of sides) {
                lawn(3 + s * 10, 66, 16, 42);
                lawn(3 + s * 10, 113, 16, 36);
                grove(3 + s * 22, 46, 13, 8, 3.6);
            }
            break;
        case 'quai-orsay':
            bed(12, -5, 50, 94);
            for (const z of [-29, 16]) lawn(13, z, 41, 37);
            for (const s of sides) grove(13 + 25 * s, -47, 10, 9, 3.7);
            break;
        case 'bourbon':
            bed(15, 64, 52, 84);
            for (const s of sides) grove(16 + 24 * s, 31, 8, 9, 3.2);
            break;
        case 'ville':
            bed(-75, 0, 55, 115, 0xb9b2a1);
            for (let i = -5; i <= 5; i++)
                bed(-75, i * 9, 55, 0.6, 0x998e7b, 0.68);
            for (let i = -2; i <= 2; i++)
                bed(-75 + i * 9, 0, 0.6, 115, 0x998e7b, 0.68);
            for (const s of sides) {
                bed(-75, s * 51, 52, 2, 0xa49982, 0.75);
                basin(-71, s * 42, 8, 4);
            }
    }
}
