import { unlitFacadeSeed } from './closeBuildingDetail.js';

const plaster = [0xc5b6a2, 0xd4cabb, 0xb9ae9d, 0xcbbfae, 0xc4bfb4, 0xd0bea7];
const slate = [0x616974, 0x777e84, 0x81858a, 0x666970, 0x737576];
const tile = [0x965f4a, 0x9c6e57, 0x855b4f, 0x87584a, 0xa1735c, 0x7d6159];
const utility = [0x96948d, 0xa19e96, 0x828789, 0xb4afa4];

/** The regional importer stores roof:shape as roof. Unmarked residences
 * use estimates only on modest footprints, with slate around Versailles.
 * @param {import('./geography.js').GeoFeature} f
 * @param {number} x @param {number} z @param {number} area @param {boolean} luxeuil */
export function regionalBuildingStyle(f, x, z, area, luxeuil) {
    const seed = -unlitFacadeSeed(f.id);
    const shape = f.roof || f.roofShape;
    const height = f.height || 8;
    const house =
        !f.aeroway &&
        !f.palace &&
        [
            '',
            'yes',
            'house',
            'detached',
            'semidetached_house',
            'villa',
            'apartments',
            'residential',
            'terrace',
            'hotel'
        ].includes(f.buildingType || '');
    const versailles =
        !luxeuil && ((x - 3400) / 1100) ** 2 + ((z - 740) / 850) ** 2 < 1;
    const mansard =
        house &&
        !luxeuil &&
        height >= 8 &&
        height <= 27 &&
        area < 1900 &&
        (shape === 'mansard' ||
            (!shape && versailles && height >= 11 && area >= 100));
    const small =
        house && height >= 5 && height <= 14 && area >= 38 && area < 430;
    const barn =
        luxeuil &&
        !f.aeroway &&
        ['barn', 'farm_auxiliary', 'farm'].includes(f.buildingType || '') &&
        area < 1500;
    const pitch =
        (small || barn) &&
        !mansard &&
        !f.holes.length &&
        (!shape || shape === 'gabled' || shape === 'hipped')
            ? shape || (seed % (luxeuil ? 4 : 2) === 0 ? 'hipped' : 'gabled')
            : '';
    const windows = house && area < 1800;
    const roofs = barn
        ? tile
        : !windows || shape === 'flat'
          ? utility
          : mansard || versailles || seed % (luxeuil ? 6 : 3) === 0
            ? slate
            : tile;
    const walls = windows ? plaster : utility;
    return {
        wall: walls[seed % walls.length],
        roof: roofs[Math.floor(seed / 7) % roofs.length],
        windows,
        mansard,
        pitch,
        district: 1 + 0.065 * Math.sin(x * 0.006 + z * 0.004)
    };
}

/** A ridge joining the midpoints of the short ends stays inside a convex
 * footprint. Pull both ends in for hips. Reject skew, courtyards and wings.
 * @param {number[][]} ring @param {string} shape @param {number} height */
export function planRidge(ring, shape, height) {
    if (ring.length !== 4 || (shape !== 'gabled' && shape !== 'hipped'))
        return null;
    const lengths = ring.map(([x, z], i) =>
        Math.hypot(ring[(i + 1) % 4][0] - x, ring[(i + 1) % 4][1] - z)
    );
    const longest = Math.max(...lengths);
    if (Math.min(...lengths) < 4 || longest > 64) return null;
    for (let i = 0; i < 4; i++) {
        const a = ring[i],
            b = ring[(i + 1) % 4],
            c = ring[(i + 2) % 4];
        const dot =
            (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]);
        if (Math.abs(dot) > 0.22 * lengths[i] * lengths[(i + 1) % 4])
            return null;
    }
    const start = lengths.indexOf(longest);
    const corners = ring.map((_, i) => ring[(start + i) % 4]);
    const [a, b, c, d] = corners;
    const width = (lengths[(start + 1) % 4] + lengths[(start + 3) % 4]) / 2;
    const rise = Math.min(height - 3.2, 3.6, width * 0.29);
    const hip =
        shape === 'hipped' ? Math.min(0.38, (width * 0.42) / longest) : 0;
    /** @param {number} t */
    const ridge = (t) =>
        a.map((v, i) => ((v + d[i]) * (1 - t) + (b[i] + c[i]) * t) / 2);
    return { corners, rise, hip, near: ridge(hip), far: ridge(1 - hip) };
}

/** Keep all six triangles in the existing building batch. The ridge reaches
 * the previously mapped top, so flight clearance above the house is unchanged.
 * @param {NonNullable<ReturnType<typeof planRidge>>} plan @param {number} eave
 * @param {import('three').Color} roof @param {import('three').Color} wall
 * @param {(a:number[],b:number[],c:number[],color:import('three').Color)=>void} tri */
export function appendRidge(plan, eave, roof, wall, tri) {
    const [a, b, c, d] = plan.corners.map(([x, z]) => [x, eave, z]);
    const p = [plan.near[0], eave + plan.rise, plan.near[1]];
    const q = [plan.far[0], eave + plan.rise, plan.far[1]];
    const end = plan.hip ? roof : wall;
    tri(a, b, q, roof);
    tri(a, q, p, roof);
    tri(b, c, q, end);
    tri(c, d, p, roof);
    tri(c, p, q, roof);
    tri(d, a, p, end);
}
