import {
    limestone,
    marble,
    clay,
    slate,
    glass,
    lead,
    gravel,
    sides
} from './siteArchitecture.js';
/** @param {import('./siteArchitecture.js').SiteModel} m */
export function stationSite(m) {
    const { id, width: w, depth: d } = m.site,
        b = m.body,
        f = m.fine;
    // Divide long island platforms on sloping terrain into short bays.
    function platform(z = 0, length = 70, depth = 4, roof = 6) {
        const n = Math.ceil(length / 15),
            step = length / n;
        for (let i = 0; i < n; i++) {
            const x = step * (i + 0.5) - length / 2,
                y = m.ground(x, z);
            const top = y + roof;
            m.block(
                x,
                z,
                step,
                Math.min(3.8, depth * 0.64),
                y + 0.54,
                gravel,
                y - 1
            );
            m.block(x, z, step, depth, top, lead, top - 0.43);
            m.drum(x, z, 0.19, top - 0.4, slate, y, 6);
            f.box(x, top - 0.77, z, 0.24, 0.34, depth * 0.88, slate);
            for (const s of sides)
                f.box(
                    x,
                    top - 0.45,
                    z + depth * 0.494 * s,
                    step,
                    0.47,
                    0.12,
                    marble
                );
        }
    }
    if (id.startsWith('shed')) {
        platform(0, w, d, 7.3);
        return;
    }
    switch (id) {
        case 'montreuil':
        case 'rey-platform':
            m.block(0, 0, w, d, 8, lead, 7.3);
            for (const s of sides)
                for (let x = 6 - w / 2; x < w / 2; x += 14) {
                    f.bar([x, 7.2, s * d * 0.45], [x + 5, 8, 0], 0.25, marble);
                    if (id === 'rey-platform')
                        m.drum(
                            x,
                            s * 10,
                            0.17,
                            7.4,
                            slate,
                            m.ground(x, s * 10) - 1
                        );
                }
            break;
        case 'chantiers':
            m.house(0, -29, 150, 13, 12, 0, 0xc0ad8e);
            for (const x of [-55, 50]) {
                m.block(x, 11, 11, 69, 13, glass, 7.6);
                b.box(x, 13, 11, 12, 0.64, 70, limestone);
                for (let i = -16; i <= 44; i += 4)
                    for (const s of sides)
                        f.box(x + s * 5.56, 7.6, i, 0.21, 5.4, 0.31, marble);
            }
            m.block(0, -29, 48, 20, 17, limestone, 10);
            b.box(0, 12, -39.15, 44, 3.8, 0.46, glass);
            for (const z of [-1, 13.4, 28.5, 42.5]) platform(z, 161, 5.6, 6);
            break;
        case 'quentin':
            m.block(0, 0, w, d, 11, glass, 6.8);
            for (const s of sides) {
                b.box(0, 6.7, (s * d) / 2, w, 0.78, 0.4, clay);
                b.box(0, 11, (s * d) / 2, w, 0.61, 0.41, clay);
                for (let x = -48; x <= 44; x += 4)
                    f.bar(
                        [x, 7, (s * d) / 2],
                        [x + 4, 11, (s * d) / 2],
                        0.37,
                        clay
                    );
            }
            b.box(0, 11.02, 0, w, 0.22, d, lead);
            break;
        case 'bains':
        case 'cyr':
            m.house(
                0,
                0,
                w,
                d,
                6,
                3.6,
                id === 'bains' ? sandstoneColor : limestone
            );
            m.house(0, 0, 15, d + 1, 9, 3.8, limestone);
            for (const s of sides) b.box(5 * s, 9, 0, 1.35, 4, 1.3, clay);
            if (id === 'bains') platform(6.7, 69, 3.4, 5.3);
            else for (const z of [16, 29]) platform(z, 86, 4.7, 5.7);
            break;
        case 'gauche':
        case 'droite':
            m.house(0, -d * 0.29, w, d * 0.34, 10, 4, limestone);
            for (const s of sides)
                m.house(
                    s * w * 0.42,
                    d * 0.11,
                    w * 0.18,
                    d * 0.7,
                    6,
                    3.3,
                    limestone
                );
            m.block(0, 5, w * 0.66, d * 0.58, 9, lead, 8.5);
            for (let i = -2; i <= 2; i++)
                f.box(i * w * 0.12, 9, 6, 1.4, 0.28, d * 0.51, glass);
            break;
        case 'ahan':
            m.house(0, 0, 122, 21, 13, 0, 0xc8ad85);
            m.block(0, -2, 49, 22, 20, limestone);
            b.box(0, 2, -13, 43, 15, 0.5, glass);
            for (let x = -21; x <= 21; x += 4.2)
                b.box(x, 0, -13.6, 1.25, 18.3, 1.8, marble);
            b.box(0, 5, -15, 49, 1.15, 7, limestone);
            b.box(0, 19.7, -2, 50, 0.61, 23, marble);
            m.paving(0, -23, 98, 15);
            for (const s of sides)
                for (let i = 0; i < 5; i++)
                    m.tree(s * (33 + 6 * i), -27, 7, true);
            break;
        case 'west':
            for (const z of [-32, 33]) m.house(0, z, w, 15, 11, 0, limestone);
            m.block(0, 0, 31, 53, 13, glass, 7.8);
            b.box(0, 13, 0, 32, 0.75, 54, lead);
            break;
        default:
            throw new Error('Missing station model ' + id);
    }
}
const sandstoneColor = 0xd4a180;
