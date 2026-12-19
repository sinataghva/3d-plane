/** Arcade distance mix with a soft fade to silence at 6 km. @param {number} distance */
export function bombImpactGain(distance) {
    const d = Math.max(0, distance);
    const fade = Math.min(1, Math.max(0, (6000 - d) / 1000));
    return (1.6 * fade) / (1 + d / 1800);
}

/** Compress travel time for playability. The camera's horizontal right axis
 * determines the side of the impact, with distance measured from the aircraft.
 * @param {number} distance @param {number} pan */
export function bombPerspective(distance, pan) {
    return {
        level: bombImpactGain(distance),
        delay: Math.min(0.55, Math.max(0, distance) / 4000),
        cutoff: 1000 + 10000 / (1 + Math.max(0, distance) / 740) ** 1.4,
        pan: Math.max(-0.88, Math.min(0.88, pan))
    };
}
