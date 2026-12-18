/** Local coordinates in metres, nose along +X. The Atlas is rotated into
 * this frame before classification. Tail and engine stations are aft of zero.
 * @type {Record<string,{scale:number,root:number,tail:number,fin:number,engine:number,twin:boolean}>} */
export const airframes = {
    cessna: {
        scale: 0.52,
        root: 0.76,
        tail: -2.55,
        fin: 1.04,
        engine: 2.86,
        twin: false
    },
    phantom: {
        scale: 1.12,
        root: 1.47,
        tail: -5.5,
        fin: 2.15,
        engine: -6.25,
        twin: true
    },
    mirage: {
        scale: 0.94,
        root: 1.31,
        tail: -5.9,
        fin: 2.13,
        engine: -5.46,
        twin: false
    },
    rafale: {
        scale: 0.98,
        root: 1.45,
        tail: -5.7,
        fin: 2.37,
        engine: -5.05,
        twin: true
    },
    'golden-crown': {
        scale: 0.79,
        root: 1,
        tail: -4.65,
        fin: 2.03,
        engine: -5.78,
        twin: true
    },
    'alpha-jet': {
        scale: 0.72,
        root: 0.97,
        tail: -3.51,
        fin: 1.98,
        engine: -2.81,
        twin: true
    },
    atlas: {
        scale: 2.37,
        root: 3.55,
        tail: -14.8,
        fin: 4.2,
        engine: 0,
        twin: false
    }
};

/** @param {string} type @param {import('three').Vector3} point @param {number} severity @param {number} bank */
export function section(type, { x, y, z }, severity, bank) {
    const profile = airframes[type],
        span = Math.abs(z);
    const side = z < 0 ? ' L' : ' R';
    if (
        type !== 'atlas' &&
        y < (type === 'cessna' ? 0 : 0.24) &&
        span < 2.2 &&
        x > -3
    )
        return 'Gear' + side;
    if (type === 'cessna' && x > profile.engine) return 'Propeller';
    if (!severity) return 'Hull';
    if (severity === 1) {
        if (span > profile.root * 1.6 && z * (bank < 0 ? -1 : 1) > 0)
            return 'Wing' + side;
        return 'Hull';
    }
    if (type === 'atlas') {
        const inner = span < 9.5,
            station = inner ? 8.18 : 5.85;
        if (
            Math.abs(span - (inner ? 6 : 13.12)) <
                (x > station - 0.35 ? 2.85 : 1.13) &&
            x > station - 7.75 &&
            x < station + 1.1
        ) {
            return (
                (x > station - 0.2 ? 'Propeller' : 'Engine') +
                (inner ? ' inner' : ' outer') +
                side
            );
        }
    }
    if (type === 'rafale' && x > 0.63 && x < 2.66 && span > 0.95 && y > 1.8)
        return 'Canard' + side;
    if (
        x < profile.tail &&
        span > profile.root * 0.74 &&
        type !== 'mirage' &&
        type !== 'rafale'
    )
        return 'Stabilizer' + side;
    if (x < 0 && y > profile.fin && span < profile.root * 0.67) return 'Fin';
    if (span > profile.root) return 'Wing' + side;
    if (type !== 'cessna' && type !== 'atlas' && x < profile.engine)
        return 'Engine' + (profile.twin ? side : '');
    return 'Hull';
}
