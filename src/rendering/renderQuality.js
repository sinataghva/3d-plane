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

/** Mobile uses one pixel budget across every effects tier.
 * @param {string} tier
 * @param {number} presetRatio Desktop preset
 * @param {number} deviceRatio
 * @param {number} area Viewport area in CSS pixels
 * @param {number} [mobileScale] Independent resolution setting on mobile */
export function flightPixelRatio(
    tier,
    presetRatio,
    deviceRatio,
    area,
    mobileScale
) {
    if (mobileScale !== undefined)
        return Math.min(
            mobileScale,
            deviceRatio || 1,
            Math.sqrt(2200000 / area)
        );
    const budget =
        tier === 'ultra' ? 8300000 : tier === 'high' ? 4200000 : 2200000;
    return Math.min(presetRatio, Math.sqrt(budget / area));
}
