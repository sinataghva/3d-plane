export const TIERS = ['standard', 'high', 'ultra'];
const resolutionKey = 'open-skies.mobile-resolution';
export const MOBILE_SCALES = [1, 1.5, 2];
const preference = 'open-skies.quality.v2';
/** @param {string|null} selected @param {string|null} legacy */
export function qualityChoice(selected, legacy) {
    if (selected === 'auto' || (selected && TIERS.includes(selected)))
        return selected;
    return legacy === 'low'
        ? 'standard'
        : legacy === 'balanced' || legacy === 'high'
          ? 'high'
          : 'auto';
}
/** @param {number[]} samples */
export function frameBudget(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    return {
        median: sorted[Math.floor(sorted.length * 0.5)],
        p95: sorted[Math.floor(sorted.length * 0.95)]
    };
}
/** @param {boolean} gpu @param {boolean} [mobile] */
export function flightQuality(
    gpu,
    mobile = matchMedia('(pointer:coarse)').matches
) {
    const read = (/** @type {string} */ k) => {
        try {
            return localStorage.getItem(k);
        } catch {
            return null;
        }
    };
    const save = (/** @type {string} */ k, /** @type {string} */ v) => {
        try {
            localStorage.setItem(k, v);
        } catch {
            /* optional */
        }
    };
    const params = new URLSearchParams(location.search);
    const savedScale = Number(read(resolutionKey));
    const recovering = ['device', 'city'].includes(
        params.get('recovery') || ''
    );
    // A reduced buffer on an interrupted start must never overwrite the preference.
    let scale = recovering
        ? 1
        : MOBILE_SCALES.includes(savedScale)
          ? savedScale
          : 2;
    const fixed =
        params.has('visual') ||
        params.has('quality') ||
        params.has('benchmark');
    const old = read('plane-graphics-quality');
    const mode = qualityChoice(read(preference), old);
    if (old && !read(preference)) save(preference, mode);
    let choice = fixed
        ? qualityChoice(params.get('quality') || 'high', null)
        : mode;
    const constrained = mobile || navigator.hardwareConcurrency <= 4;
    const key = () =>
        preference +
        '.flight.' +
        (params.get('mission') || 'default') +
        '.' +
        gpu +
        '.' +
        Math.round(
            (innerWidth * innerHeight * devicePixelRatio ** 2) / 500000
        ) +
        (mobile ? '.scale.' + scale : '');
    let activeKey = key();
    const last = read(activeKey);
    let tier =
        last && TIERS.includes(last)
            ? last
            : !gpu || constrained
              ? 'standard'
              : 'high';
    let warm = 90,
        slow = 0,
        probes = last ? 2 : 0;
    const samples = /** @type {number[]} */ ([]);
    const current = () => (choice === 'auto' ? tier : choice);
    return {
        current,
        resolution: () => (mobile ? scale : undefined),
        changeResolution(/** @type {number} */ value) {
            if (!mobile || !MOBILE_SCALES.includes(value)) return;
            scale = value;
            save(resolutionKey, String(value));
        },
        choice: () => choice,
        change(/** @type {string} */ value) {
            choice = qualityChoice(value, null);
            save(preference, choice);
            slow = probes = 0;
            warm = 90;
            samples.length = 0;
            if (choice === 'auto')
                tier = gpu && !constrained ? 'high' : 'standard';
        },
        sample(/** @type {number} */ ms, airborne = false) {
            if (
                fixed ||
                choice !== 'auto' ||
                document.hidden ||
                ms <= 0 ||
                ms > 1000
            )
                return false;
            // Never mix frame samples from two different drawing buffer sizes.
            const nextKey = key();
            if (nextKey !== activeKey) {
                activeKey = nextKey;
                samples.length = 0;
                slow = probes = 0;
                warm = 90;
                const remembered = read(activeKey);
                if (
                    !airborne &&
                    remembered &&
                    TIERS.includes(remembered) &&
                    tier !== remembered
                ) {
                    tier = remembered;
                    probes = 2;
                    return true;
                }
            }
            if (warm > 0) {
                warm--;
                return false;
            }
            samples.push(ms);
            if (samples.length < 150) return false;
            const { median, p95 } = frameBudget(samples);
            samples.length = 0;
            const prev = tier;
            // Catch repeated missed 60 Hz refreshes even if most frames are
            // fast. Two windows ignore isolated loading and camera hitches.
            slow = median > 22 || p95 > 25 ? slow + 1 : 0;
            if (slow >= 2) {
                tier = TIERS[Math.max(0, TIERS.indexOf(tier) - 1)];
                slow = 0;
                probes = 2;
            } else if (
                gpu &&
                !airborne &&
                probes < 1 &&
                median < 13 &&
                p95 < 17 &&
                !constrained
            )
                tier = 'ultra';
            probes++;
            save(key(), tier);
            if (tier === prev) return false;
            warm = 80;
            return true;
        }
    };
}
