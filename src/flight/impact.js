import {
    getVerticalSpeed,
    usesMetricSpeed,
    ROBIN_METERS_PER_TICK
} from './flightMetrics.js';

/** Read motion before the collision response clears it. Units are metres/second.
 * @param {import('./physics.js').PlaneState} state */
export function impactMotion(state) {
    return {
        speed:
            Math.abs(state.speed) *
            60 *
            (usesMetricSpeed(state.aircraft) ? 1 : ROBIN_METERS_PER_TICK),
        sink: Math.max(0, -getVerticalSpeed(state) * 60),
        heading: state.yawAngle,
        bank: state.rollAngle,
        pitch: state.pitchAngle
    };
}
/** @param {ReturnType<typeof impactMotion>} motion @param {string} surface @param {boolean} light */
export function impactSeverity({ speed, sink, bank, pitch }, surface, light) {
    // Artistic thresholds. A fast, shallow belly slide keeps the fuselage whole.
    const strike = Math.max(
        Math.abs(Math.sin(bank)),
        Math.max(0, -Math.sin(pitch))
    );
    const severity = Math.max(
        speed / (light ? 56 : 155),
        sink / (light ? 10 : 19),
        strike * 1.35,
        surface === 'building' ? speed / (light ? 26 : 65) : 0
    );
    return severity >= 1 ? 2 : severity >= 0.59 ? 1 : 0;
}
/** @param {import('../scenery/geography.js').Geography} world
 * @param {{x:number,y:number,z:number}} p @param {string} [reason] */
export function impactSurface(world, p, reason) {
    const floor = world.height(p.x, p.z);
    const obstacle =
        world.obstacle(p.x, p.z, p.y) || world.obstacle(p.x, p.z, floor);
    if (reason === 'building' || reason === 'water') return reason;
    if (obstacle) return obstacle;
    return world.onRunway(p.x, p.z) ? 'runway' : 'ground';
}
