import { Color } from 'three';
const palette = [
    0x537745, 0x62844c, 0x466b44, 0x486e42, 0x68844d, 0x60824e, 0x517345,
    0x486b3f
].map((v) => new Color(v));
const dry = [0x697940, 0x596339, 0x718045, 0x44633f, 0x788948].map(
    (v) => new Color(v)
);
/** @param {number} x @param {number} z */
const seedAt = (x, z) =>
    (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
// Shared by the offline canopy rasterizer and the live 400 m cell cache.
// Each root gets its own sequence so unloading or reordering cells is harmless.
/** @param {import('./geography.js').Geography} world @param {number[]} cell @param {number} i @param {number} j @param {(x:number,z:number)=>boolean} inside @param {(x:number,y:number,z:number,h:number,w:number,a:number,key:number,kind:number,c:Color,shade:number,light:number)=>void} emit */
export function scatterTrees(world, cell, i, j, inside, emit) {
    let s = 0;
    const rand = () =>
        (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const colors = world.data.airfield?.includes('OIII') ? dry : palette;
    for (const code of cell) {
        const street = code >= 160000,
            p = code % 160000,
            x = i * 400 + (p % 400),
            z = j * 400 + Math.floor(p / 400);
        const y = world.height(x, z);
        if (
            world.onRunway(x, z) ||
            world.versailles?.local(x, z) ||
            world.obstacle(x, z, y + 0.5)
        )
            continue;
        const seed = seedAt(x, z),
            forest = !street && inside(x, z);
        s = seed;
        const h =
            (street ? 5.5 + (seed % 6) : 8 + (seed % 9)) * (forest ? 1.22 : 1);
        const variant = (seed >>> 9) & 3;
        const w =
            h *
            (street ? 0.64 : variant === 3 ? 0.62 : 1.04 + randBy(seed) * 0.23);

        /** @param {number} u @param {number} v @param {number} height @param {number} width @param {number} kind */
        function add(u, v, height, width, kind) {
            const tint = colors[Math.floor(rand() * colors.length)];
            let shade = 0.78 + rand() * 0.37;
            if (kind === 3) shade *= 0.86;

            const angle = seedAt(u, v) * 0.00011;
            const key = rand();
            emit(
                u,
                world.height(u, v) - 0.23,
                v,
                height,
                width,
                angle,
                key,
                kind,
                tint,
                shade,
                0.65 + 0.44 * rand()
            );
        }
        /** @param {number} v */
        function randBy(v) {
            return ((v >>> 4) % 127) / 127;
        }
        add(x, z, h, w, variant);
        if (forest) {
            const theta = rand() * 6.283;
            for (let t = 0; t < 2; t++) {
                const a = theta + t * (2.45 + 0.84 * rand()),
                    r = 6.8 + rand() * 3.8,
                    u = x + Math.sin(a) * r,
                    v = z + Math.cos(a) * r;
                if (
                    !inside(u, v) ||
                    world.obstacle(u, v, world.height(u, v) + 0.5)
                )
                    continue;
                const q = 0.59 + rand() * 0.36;
                add(u, v, h * q, w * q, variant);
            }
        }
    }
}
