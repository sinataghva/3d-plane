import { createWeather } from '../flight/weather.js';

/** @param {string} key @param {string} fallback */
function preference(key, fallback) {
    try {
        return localStorage.getItem(key) ?? fallback;
    } catch {
        return fallback;
    }
}
/** @param {string} key @param {string} value */
function store(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* Optional on restricted devices. */
    }
}

/** @param {import('three').Scene} scene @param {URLSearchParams} params */
export function bindWeather(scene, params) {
    const data = scene.userData;
    const reproducible = params.has('visual') || params.has('automation');
    const weather = createWeather({
        time: data.timeOfDay,
        choice:
            params.get('weather') ??
            (reproducible
                ? 'scattered'
                : preference('plane-weather', 'random')),
        cycle: params.has('cycle')
            ? params.get('cycle') === '1'
            : !reproducible && preference('plane-cycle', 'off') === 'on',
        saved: data.savedWeather
    });
    const picker = /** @type {HTMLSelectElement} */ (
        document.getElementById('weather')
    );
    const clock = /** @type {HTMLSelectElement} */ (
        document.getElementById('time-cycle')
    );
    const time = /** @type {HTMLSelectElement} */ (
        document.getElementById('time-of-day')
    );
    const actual = document.getElementById('weather-name');
    function show() {
        picker.value = weather.selection;
        clock.value = weather.cycling ? 'on' : 'off';
        time.value = weather.time;
        if (actual)
            actual.textContent =
                weather.selection === 'random' ? weather.actual : '';
    }
    function select() {
        weather.select(picker.value);
        store('plane-weather', weather.selection);
        show();
    }
    function cycle() {
        weather.setCycle(clock.value === 'on');
        store('plane-cycle', clock.value);
    }
    show();
    picker.addEventListener('change', select);
    clock.addEventListener('change', cycle);
    data.transitionTime = weather.setTime;
    data.weatherCheckpoint = weather.snapshot;
    return {
        weather,
        /** @param {number} seconds */
        update(seconds) {
            const state = weather.update(seconds);
            if (time.value !== weather.time) time.value = weather.time;
            data.updateAtmosphere(state);
            return state;
        },
        dispose() {
            picker.removeEventListener('change', select);
            clock.removeEventListener('change', cycle);
            delete data.transitionTime;
            delete data.weatherCheckpoint;
        }
    };
}
