/** @typedef {{positions:number[],colors:number[],windows:number[]}} Batch */
import * as THREE from 'three';

export const BOAT_HEIGHT = 4.1;

/** Match tagged vessels and the Paris inventory of verified moorings.
 * @param {import('./geography.js').GeoFeature} feature
 * @param {import('./geography.js').Geography['quays']} quays */
export function isBoat(feature, quays) {
    return feature.buildingType === 'boat' || quays?.boats.has(feature.id);
}

/** Use a waterline instead of the highest bank beneath a floating footprint.
 * @param {number[][]} points @param {(x:number,z:number)=>number} water */
export function boatLevel(points, water) {
    let x = 0,
        z = 0;
    for (let i = 1; i < points.length; i++) {
        x += points[i][0];
        z += points[i][1];
    }
    return water(x / (points.length - 1), z / (points.length - 1));
}

/** Fit a low, tapered hull and glazed cabin to the mapped long axis. Feed
 * the ordinary neighbourhood batch so boats stream and fade with the bank.
 * @param {import('./geography.js').GeoFeature} f @param {Batch} batch
 * @param {(x:number,z:number)=>number} water */
export function appendBoat(f, batch, water) {
    const points = f.points,
        y = boatLevel(points, water);
    let ux = 1,
        uz = 0,
        longest = 0;
    for (let i = 1; i < points.length; i++) {
        const dx = points[i][0] - points[i - 1][0],
            dz = points[i][1] - points[i - 1][1];
        const d = Math.hypot(dx, dz);
        if (d > longest) {
            ux = dx / d;
            uz = dz / d;
            longest = d;
        }
    }
    const along = points.map(([x, z]) => x * ux + z * uz);
    const across = points.map(([x, z]) => z * ux - x * uz);
    const length = Math.max(...along) - Math.min(...along),
        width = Math.max(...across) - Math.min(...across);
    const mid = Math.min(...across) + width / 2;
    const start = Math.min(...along);
    const w = width * 0.47;
    const variant = Number.parseInt(f.id.slice(1), 10) || 0;
    const hull = new THREE.Color(
        [0x343e43, 0x443f3a, 0x293d4d, 0x37534c][variant % 4]
    );
    const roof = new THREE.Color(
        [0xe5dfcd, 0xb7bcb8, 0x80939a, 0xaead9e][variant % 4]
    );
    const ivory = new THREE.Color(0xe4ddca),
        glass = new THREE.Color(0x304651),
        deck = new THREE.Color(0x968473);
    /** @param {number} t @param {number} side @param {number} h */
    const pt = (t, side, h) => [
        (start + t * length) * ux - (mid + side * w) * uz,
        y + h,
        (start + t * length) * uz + (mid + side * w) * ux
    ];
    /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d @param {THREE.Color} tint */
    function quad(a, b, c, d, tint) {
        batch.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (let i = 0; i < 6; i++) batch.colors.push(tint.r, tint.g, tint.b);
        for (let i = 0; i < 18; i++) batch.windows.push(0);
    }
    /** @param {number} a @param {number} b @param {number} r @param {number} s @param {number} low @param {number} high @param {THREE.Color} side @param {THREE.Color} cap */
    function tier(a, b, r, s, low, high, side, cap) {
        for (const sign of [-1, 1])
            quad(
                pt(a, r * sign, low),
                pt(b, s * sign, low),
                pt(b, s * sign, high),
                pt(a, r * sign, high),
                side
            );
        for (const [t, h] of [
            [a, r],
            [b, s]
        ])
            quad(
                pt(t, -h, low),
                pt(t, h, low),
                pt(t, h, high),
                pt(t, -h, high),
                side
            );
        quad(
            pt(a, -r, high),
            pt(a, r, high),
            pt(b, s, high),
            pt(b, -s, high),
            cap
        );
    }
    tier(0, 0.07, 0.55, 1, -0.65, 1.05, hull, deck);
    tier(0.07, 0.87, 1, 1, -0.65, 1.05, hull, deck);
    tier(0.87, 1, 1, 0.28, -0.65, 1.05, hull, deck);
    tier(0.13, 0.8, 0.78, 0.78, 1.05, 2.1, ivory, glass);
    tier(0.13, 0.8, 0.78, 0.78, 2.1, 2.89, glass, roof);
    tier(0.115, 0.815, 0.84, 0.84, 2.89, 3.09, ivory, roof);
    tier(0.16, 0.28, 0.56, 0.56, 3.09, 3.91, glass, ivory);
    tier(0.15, 0.29, 0.6, 0.6, 3.91, BOAT_HEIGHT, ivory, ivory);
    if (length > 22)
        for (const t of [0.42, 0.6])
            tier(t, t + 0.07, 0.34, 0.34, 3.09, 3.24, hull, glass);
}
