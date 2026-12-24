export const TIME_MODES = /** @type {const} */ ([
    'day',
    'afternoon',
    'sunset',
    'night'
]);
export const TIME_OF_DAY = {
    day: {
        horizon: 0xa9bfd2,
        middle: 0x88b4de,
        zenith: 0x518ccd,
        density: 0.000165,
        skyLight: 0xcfe8ff,
        groundLight: 0x807971,
        ambient: 1.15,
        sun: 0xfff2c7,
        intensity: 1.75,
        exposure: 1.08,
        offset: [70, 110, -80],
        clouds: 0xffffff
    },
    afternoon: {
        horizon: 0xc6bdb2,
        middle: 0xa6b7cd,
        zenith: 0x5c82b6,
        density: 0.000165,
        skyLight: 0xceddf7,
        groundLight: 0x967965,
        ambient: 0.93,
        sun: 0xffcf97,
        intensity: 2.65,
        exposure: 1.016,
        offset: [-88, 47, 38],
        clouds: 0xffeed9
    },
    sunset: {
        horizon: 0xc18f80,
        middle: 0x906f89,
        zenith: 0x394977,
        density: 0.000155,
        skyLight: 0xa8a9df,
        groundLight: 0x69554a,
        ambient: 0.75,
        sun: 0xffa055,
        intensity: 1.5,
        exposure: 1.0,
        offset: [115, 30, -80],
        clouds: 0xe6ac98
    },
    night: {
        horizon: 0x182941,
        middle: 0x101d38,
        zenith: 0x050c20,
        density: 0.000135,
        skyLight: 0x7692c2,
        groundLight: 0x253348,
        ambient: 0.42,
        sun: 0xb5d2ff,
        intensity: 0.42,
        exposure: 0.85,
        offset: [70, 110, -80],
        clouds: 0x435779
    }
};
/** @param {unknown} value @returns {keyof typeof TIME_OF_DAY} */
export function timeOfDay(value) {
    return value === 'afternoon' || value === 'sunset' || value === 'night'
        ? value
        : 'day';
}
