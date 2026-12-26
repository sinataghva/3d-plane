/** @type {Record<string, {pixelRatio: number, shadows: boolean, shadowSize: number}>} */
const PRESETS = {
    low: { pixelRatio: 1, shadows: false, shadowSize: 512 },
    balanced: { pixelRatio: 1.5, shadows: true, shadowSize: 1024 },
    high: { pixelRatio: 2, shadows: true, shadowSize: 2048 }
};

/** @param {string} quality @param {number} devicePixelRatio */
export function getRenderQuality(quality, devicePixelRatio) {
    const preset = PRESETS[quality] ?? PRESETS.high;
    return {
        ...preset,
        pixelRatio: Math.min(
            Math.max(devicePixelRatio || 1, 1),
            preset.pixelRatio
        )
    };
}

/** Keep mobile WebGPU Auto sharp without increasing shadows or scenery detail.
 * Explicit presets retain their own scales, including Standard for lower memory.
 * @param {string} tier
 * @param {number} presetRatio
 * @param {number} deviceRatio
 * @param {number} area Viewport area in CSS pixels
 * @param {boolean} mobileAuto */
export function flightPixelRatio(
    tier,
    presetRatio,
    deviceRatio,
    area,
    mobileAuto
) {
    const budget =
        tier === 'ultra' ? 8300000 : tier === 'high' ? 4200000 : 2200000;
    const target = mobileAuto ? Math.min(2, deviceRatio || 1) : presetRatio;
    return Math.min(target, Math.sqrt(budget / area));
}
