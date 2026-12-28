import { MathUtils } from 'three';
import { detailScale } from './projectedDetail.js';

// Distances in metres at reference focal length, including camera altitude.
// Keep a small dead band while hovering at a transition. The middle mesh
// uses the complement of the same screen-door pattern as both neighbours.
export function shipDetail() {
    return { distance: Infinity, close: 0, middle: 0, far: 0 };
}

/** @param {ReturnType<typeof shipDetail>} state
 * @param {number} distance @param {number} scale */
export function updateDetail(state, distance, scale) {
    const d = distance / scale;
    const margin = Math.min(20, d * 0.006);
    const r = MathUtils.clamp(state.distance, d - margin, d + margin);
    state.distance = r;
    state.close = 1 - MathUtils.smoothstep(r, 900, 1550);
    const horizon = 1 - MathUtils.smoothstep(r, 16000, 24000);
    state.far = MathUtils.smoothstep(r, 3600, 5600) * horizon;
    state.middle = Math.max(0, horizon - state.close - state.far);
}

/** @param {number} pixels @param {boolean} standard */
export function shipScale(pixels, standard) {
    return detailScale(pixels) * (standard ? 0.85 : 1);
}
