import {
    scenerySpeed,
    getVerticalSpeed,
    INTERNAL_VERTICAL_SPEED_TO_MS
} from '../flight/flightMetrics.js';

/** The rim represents 36 seconds of horizontal flight between the taxi and cruise limits.
 * @param {import('../flight/physics.js').PlaneState} state
 * @param {string} [airfield] */
export function miniSpan(state, airfield) {
    const robin = state.aircraft === 'cessna';
    const speed = scenerySpeed(state);
    const climb = getVerticalSpeed(state) * INTERNAL_VERTICAL_SPEED_TO_MS;
    const horizontal = Math.sqrt(Math.max(0, speed * speed - climb * climb));
    return Math.max(
        robin ? 1800 : 4000,
        Math.min(
            robin ? 5000 : airfield?.includes('LFSX') ? 20000 : 24000,
            72 * horizontal
        )
    );
}

// Exact critically damped step. Keep velocity when the aircraft changes speed.
export function createMiniZoom() {
    let span = 0,
        velocity = 0,
        last = 0;
    /** @param {number} target @param {number} now */
    return (target, now) => {
        const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
        last = now;
        if (!span) return (span = target);
        const offset = span - target,
            omega = 4.8,
            delta = (velocity + omega * offset) * dt,
            decay = Math.exp(-omega * dt);
        velocity = (velocity - omega * delta) * decay;
        span = target + (offset + delta) * decay;
        if (Math.abs(span - target) < 0.2 && Math.abs(velocity) < 1) {
            span = target;
            velocity = 0;
        }
        return span;
    };
}
