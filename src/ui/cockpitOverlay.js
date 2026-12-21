import { createPhantomPanel } from '../aircraft/phantomPanel.js';
import {
    usesMetricSpeed,
    getAltitude,
    INTERNAL_SPEED_TO_KMH
} from '../flight/flightMetrics.js';
/**
 * @typedef {import('../flight/physics.js').PlaneState} PlaneState
 * @typedef {import('../rendering/camera.js').CameraMode} CameraMode
 */

const RADIANS_TO_DEGREES = 180 / Math.PI;
const MAX_GAUGE_ROTATION = 135;
const MAX_AIRSPEED_KMH = 220;
const MAX_ALTITUDE_METERS = 220;

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/**
 * @param {HTMLElement} needle
 * @param {number} value
 * @param {number} maxValue
 */
function updateNeedle(needle, value, maxValue) {
    const progress = clamp(value / maxValue, 0, 1);
    const degrees = -MAX_GAUGE_ROTATION + progress * MAX_GAUGE_ROTATION * 2;
    needle.style.transform = `rotate(${degrees}deg)`;
}

export function createCockpitOverlay() {
    /** @type {ReturnType<typeof createPhantomPanel> | undefined} */
    let phantom;
    const overlay = document.getElementById('cockpit-overlay');
    const speedNeedle = document.getElementById('cockpit-speed-needle');
    const altitudeNeedle = document.getElementById('cockpit-altitude-needle');
    const horizon = document.getElementById('cockpit-horizon');

    if (
        !(overlay instanceof HTMLElement) ||
        !(speedNeedle instanceof HTMLElement) ||
        !(altitudeNeedle instanceof HTMLElement) ||
        !(horizon instanceof HTMLElement)
    ) {
        throw new Error('Missing cockpit overlay elements');
    }

    return {
        /**
         * @param {{ planeState: PlaneState, cameraMode: CameraMode, picture?: HTMLCanvasElement|null }} args
         */
        update({ planeState, cameraMode, picture = null }) {
            const isCockpit = cameraMode.getMode() === 'cockpit';
            overlay.hidden = !isCockpit;
            const inPhantom = isCockpit && planeState.aircraft === 'phantom';
            overlay.classList.toggle('has-phantom-panel', inPhantom);

            overlay.classList.toggle(
                'has-robin-panel',
                planeState.aircraft === 'cessna'
            );

            if (!isCockpit || overlay.dataset.interior) return;
            if (inPhantom) {
                phantom ??= createPhantomPanel(overlay);
                phantom(planeState, picture);
                return;
            }

            const altitude = getAltitude(planeState);
            const speedKmh = Math.max(
                0,
                planeState.speed *
                    INTERNAL_SPEED_TO_KMH *
                    (usesMetricSpeed(planeState.aircraft) ? 2.4 : 1)
            );
            const pitchDegrees = planeState.pitchAngle * RADIANS_TO_DEGREES;
            const rollDegrees = planeState.rollAngle * RADIANS_TO_DEGREES;
            const pitchOffset = clamp(pitchDegrees * 1.3, -32, 32);

            updateNeedle(
                speedNeedle,
                speedKmh,
                usesMetricSpeed(planeState.aircraft) ? 1400 : MAX_AIRSPEED_KMH
            );
            updateNeedle(
                altitudeNeedle,
                altitude,
                usesMetricSpeed(planeState.aircraft)
                    ? 5000
                    : MAX_ALTITUDE_METERS
            );
            horizon.style.transform = `translateY(${pitchOffset}px) rotate(${-rollDegrees}deg)`;
        }
    };
}
