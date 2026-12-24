import { TIME_MODES as times, timeOfDay } from '../rendering/timeOfDay.js';

/** Base and thickness use the same metre datum as the scene. The two
 * humidity values describe the low air and the cruise layer respectively.
 * They are visual presets, independent of aircraft dynamics.
 * @param {number} cover @param {number} haze @param {number} rain
 * @param {number} base @param {number} depth @param {number} waterRH @param {number} iceRH */
function air(cover, haze, rain, base, depth, waterRH, iceRH) {
    return { cover, haze, rain, base, depth, waterRH, iceRH };
}
export const WEATHER = {
    clear: air(0, 0, 0, 900, 390, 0.46, 0.58),
    scattered: air(0.32, 0, 0, 710, 490, 0.69, 0.79),
    broken: air(0.6, 0.04, 0, 710, 490, 0.94, 1.12),
    overcast: air(0.91, 0.22, 0, 580, 640, 0.97, 1.1),
    rain: air(0.96, 0.38, 0.91, 530, 670, 0.99, 1.05),
    haze: air(0.16, 0.63, 0, 770, 410, 0.52, 0.7)
};
const names = /** @type {(keyof typeof WEATHER)[]} */ (Object.keys(WEATHER));
const fields = /** @type {(keyof typeof WEATHER.clear)[]} */ (
    Object.keys(WEATHER.clear)
);
const CYCLE_SECONDS = 30 * 60;
/** @param {number} x */
function smooth(x) {
    return x * x * (3 - 2 * x);
}
/** @param {unknown} name */
function preset(name) {
    return names.find((key) => key === name);
}
/** @param {number} phase */
function lightHour(phase) {
    // Leave time for full darkness before passing back through twilight.
    if (phase <= 3) return phase;
    if (phase <= 4) return 3;
    return (6 - phase) * 1.5;
}

/** One timeline per flight. No scenery, quality or camera changes can roll
 * the weather again. Manual edits start from the current blended values.
 * @param {{choice?:string,time?:string,cycle?:boolean,random?:()=>number,saved?:unknown}} options */
export function createWeather({
    choice = 'random',
    time = 'day',
    cycle = false,
    random = Math.random,
    saved
} = {}) {
    const checkpoint =
        /** @type {{choice?:unknown,actual?:unknown,phase?:number,cycle?:boolean}} */ (
            saved
        );
    const restored = preset(checkpoint?.actual);
    if (restored && typeof checkpoint.choice === 'string')
        choice = checkpoint.choice;
    const draw = () => names[Math.floor(random() * names.length)];
    let selection = preset(choice) ?? 'random';
    let actual = preset(choice) ?? restored ?? draw();
    let phase = times.indexOf(timeOfDay(time));
    if (
        restored &&
        typeof checkpoint.phase === 'number' &&
        Number.isFinite(checkpoint.phase) &&
        checkpoint.phase >= 0 &&
        checkpoint.phase < 6
    ) {
        phase = checkpoint.phase;
        if (typeof checkpoint.cycle === 'boolean') cycle = checkpoint.cycle;
    }
    const current = {
        ...WEATHER[actual],
        hour: lightHour(phase),
        dusk: 0,
        night: 0
    };
    const from = { ...current };
    let weatherProgress = 1,
        timeProgress = 1,
        timeStart = current.hour,
        target = current.hour;
    /** @param {number} seconds */
    function update(seconds) {
        if (weatherProgress < 1) {
            weatherProgress = Math.min(1, weatherProgress + seconds / 8);
            const weight = smooth(weatherProgress);
            for (const k of fields)
                current[k] =
                    from[k] * (1 - weight) + WEATHER[actual][k] * weight;
        }
        if (timeProgress < 1) {
            timeProgress = Math.min(1, timeProgress + seconds / 5);
            phase = timeStart + (target - timeStart) * smooth(timeProgress);
        } else if (cycle) phase = (phase + (6 * seconds) / CYCLE_SECONDS) % 6;
        const h = lightHour(phase);
        current.hour = h;
        current.night = smooth(Math.max(0, h - 2));
        current.dusk =
            smooth(Math.max(0, Math.min(1, h - 1))) * (1 - current.night);
        return current;
    }
    update(0);
    return {
        current,
        update,
        get selection() {
            return selection;
        },
        get actual() {
            return actual;
        },
        get cycling() {
            return cycle;
        },
        get time() {
            return times[Math.round(timeProgress < 1 ? target : current.hour)];
        },
        /** @param {boolean} enabled */
        setCycle(enabled) {
            cycle = enabled;
        },
        /** @param {string} value */
        select(value) {
            selection = preset(value) ?? 'random';
            const next = preset(value) ?? draw();
            if (next === actual) return;
            actual = next;
            Object.assign(from, current);
            weatherProgress = 0;
        },
        /** @param {string} value */
        setTime(value) {
            timeStart = current.hour;
            target = times.indexOf(timeOfDay(value));
            timeProgress = 0;
        },
        snapshot() {
            return {
                choice: selection,
                actual,
                phase: timeProgress < 1 ? target : phase,
                cycle
            };
        }
    };
}
