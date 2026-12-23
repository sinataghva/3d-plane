import { unlitFacadeSeed } from './closeBuildingDetail.js';

// Shared with the WebGPU window shader. Preserve the integer occupancy
// seed and sign. Eighths are exact in the existing float32 attribute.
export const FACADE = Object.freeze({
    plaster: 1,
    brick: 2,
    bands: 3,
    glass: 4,
    stone: 5,
    industrial: 6
});
const homes = [1, 2, 3, 5, 1, 2, 3, 5, 3, 2, 1, 3, 5, 1, 2, 3, 1];
const low = [1, 2, 1, 5];
const large = [3, 5, 3, 1, 5];
const tall = [3, 4, 3, 5, 3];

/** @param {string} id @param {string} use @param {number} height
 * @param {number} area @param {number} seed */
export function facadeStyle(id, use, height, area, seed) {
    const industrial =
        /^(industrial|warehouse|garage|garages|hangar|shed)$/.test(use);
    if (!seed && !industrial) return 0;
    const value = seed || unlitFacadeSeed(id);
    const options =
        height > 26 ? tall : height < 7 ? low : area > 600 ? large : homes;
    let family = options[Math.abs(value) % options.length];
    if (industrial) family = FACADE.industrial;
    else if (/^(office|commercial)$/.test(use)) family = FACADE.glass;
    else if (/^(school|hospital|government)$/.test(use)) family = FACADE.stone;
    return value + (Math.sign(value) * family) / 8;
}
