import { surfaceTag } from './surfaceFeatures.js';
// Paint, near ribbons and lanes must agree even when the source omits width.
export const ROAD_BLEND_START = 0.69;
// Ground images already contain the local lighting. Lambert road ribbons
// use the corresponding unlit albedo so they meet that paint in daylight.
export const DRY_ROAD_PAINT = '#60676a';
export const LOCAL_ROAD_ALBEDO = 0x777872;
export const CITY_ROAD_ALBEDO = 0x929798;
/** @param {{width?:number}} f */
export const roadWidth = (f) => f.width || 5;
/** @param {{width?:number,surface?:string}} f @param {boolean} [dry] */
export function roadPaint(f, dry = false) {
    const material = surfaceTag(f.surface);
    if (material === 'soil') return '#b6a482';
    if (material === 'grass') return '#a2ac79';
    return dry ? DRY_ROAD_PAINT : roadWidth(f) >= 5 ? '#767773' : '#a69f8e';
}
/** @param {import('./geography.js').GeoFeature} f
 * @param {import('./geography.js').Geography} world */
export function roadKind(f, world) {
    if (
        world.quays?.replaced.has(f.id) ||
        (world.versailles &&
            f.points.every(([x, z]) => world.versailles?.local(x, z)))
    )
        return;
    if (['path', 'footway', 'steps', 'cycleway'].includes(f.class || '')) {
        if (
            f.class === 'steps' ||
            world.data.supplementalStreets ||
            world.data.landscape !== 'arid'
        )
            return;
        return 'path';
    }
    const material = surfaceTag(f.surface);
    return material === 'soil' || material === 'grass' ? material : 'road';
}
