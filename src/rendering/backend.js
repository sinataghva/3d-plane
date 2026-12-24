import { WebGLRenderer } from 'three';
import { flightSnapshot, restoreFlightSnapshot } from '../flight/recovery.js';

/** Restore the active aircraft and any range checkpoint after a graphics restart.
 * @param {import('three').Scene} scene
 * @param {import('../flight/physics.js').PlaneState} state
 * @param {import('../scenery/geography.js').Geography} world
 * @param {string} mission */
export function bindDeviceRecovery(scene, state, world, mission) {
    const key = 'open-skies.gpu-restart';
    scene.userData.beforeRestart = () => {
        if (state.isCrashed) return;
        try {
            sessionStorage.setItem(
                key,
                JSON.stringify({
                    ...flightSnapshot(state, mission),
                    range: scene.userData.rangeCheckpoint?.(),
                    weather: scene.userData.weatherCheckpoint?.()
                })
            );
        } catch {
            /* optional */
        }
    };
    if (new URLSearchParams(location.search).get('recovery') !== 'device')
        return;
    try {
        const data = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (data) {
            const saved = JSON.parse(data);
            if (restoreFlightSnapshot(saved, state, world, mission)) {
                scene.userData.savedRange = saved.range;
                scene.userData.savedWeather = saved.weather;
            }
        }
    } catch {
        /* storage can be disabled */
    }
    const notice = document.createElement('div');
    notice.setAttribute('role', 'status');
    notice.textContent =
        'Graphics restarted in WebGL 2 · Standard. Formations and active effects restarted.';
    notice.style.cssText =
        'position:fixed;inset:auto 10% 12%;width:fit-content;margin:auto;z-index:10000;background:#102234ed;color:white;border-radius:10px;padding:12px 16px;pointer-events:none';
    document.body.append(notice);
    setTimeout(() => notice.remove(), 9000);
}

/** Skip WebGPU-only scenery downloads on the compatibility path. */
export function prefersWebGPU() {
    const query = new URLSearchParams(location.search);
    const forced = query.get('renderer');
    const legacy = forced === 'legacy';
    const compatibility =
        legacy || forced === 'webgl' || (query.has('visual') && !forced);
    return !compatibility && isSecureContext && !!navigator.gpu;
}

/** Initialize a single renderer. A device loss restarts on the compatibility path. */
export async function flightBackend(beforeRestart = () => {}) {
    const legacy =
        new URLSearchParams(location.search).get('renderer') === 'legacy';
    if (prefersWebGPU()) {
        let pending;
        try {
            const { WebGPURenderer } = await import('three/webgpu');
            const renderer = new WebGPURenderer({ antialias: true });
            pending = renderer;
            await renderer.init();
            if (!('isWebGPUBackend' in renderer.backend)) {
                throw Error('WebGPU adapter unavailable');
            }
            const { installFlightNodes } = await import('./flightNodes.js');
            const shadows = installFlightNodes(renderer);
            let restarting = false;
            const restart = () => {
                if (restarting || !renderer.domElement.isConnected) return;
                restarting = true;
                beforeRestart();
                const url = new URL(location.href);
                url.searchParams.set('renderer', 'webgl');
                url.searchParams.set('quality', 'standard');
                url.searchParams.set('recovery', 'device');
                location.replace(url.href);
            };
            renderer.onDeviceLost = (info) => {
                if (info.reason !== 'destroyed') restart();
            };
            // Include asynchronous pipeline failures reported by the native device.
            const device = /** @type {{device?:EventTarget}} */ (
                renderer.backend
            ).device;
            device?.addEventListener('uncapturederror', restart, {
                once: true
            });
            return {
                renderer: /** @type {WebGLRenderer} */ (
                    /** @type {unknown} */ (renderer)
                ),
                gpu: true,
                shadows,
                legacy
            };
        } catch (e) {
            if (pending?.hasInitialized()) pending.dispose();
            console.warn('WebGPU unavailable. Using WebGL 2.', e);
        }
    }
    return {
        renderer: new WebGLRenderer({ antialias: true }),
        gpu: false,
        shadows: undefined,
        legacy
    };
}
