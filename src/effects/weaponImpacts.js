// Arcade balance. Structural points accumulate independently of the size
// and timing of the on-screen blast. The original Mk-82 effect is the baseline.
export const weaponImpacts = {
    mk82: {
        points: 23,
        practiceRadius: 7,
        scale: 1.55,
        severity: 2,
        rate: 1,
        gain: 1
    },
    agm65: {
        points: 10,
        practiceRadius: 3,
        scale: 1.15,
        severity: 1.4,
        rate: 1.18,
        gain: 0.78
    }
};
/** @typedef {keyof typeof weaponImpacts} Weapon */
