import { regionalBuildingStyle } from './regionalRoofs.js';
import { dryBuildingStyle } from './tehranBuildingStyle.js';

/** @param {boolean} dry */
export function districtBaseShade(dry) {
    return dry ? 0.6 : 0.48;
}

/** Shared by offline skyline, compact extrusions and detailed facades.
 * The architectural palette never selects the streaming policy.
 * @param {import('./geography.js').GeoFeature} f
 * @param {number} x @param {number} z @param {number} area
 * @param {boolean} dry @param {boolean} palaceDistrict @param {boolean} [tehran] */
export function districtStyle(
    f,
    x,
    z,
    area,
    dry,
    palaceDistrict,
    tehran = false
) {
    const shade = districtBaseShade(dry);
    if (dry) return { ...dryBuildingStyle(f, tehran), district: 1, shade };
    return {
        ...regionalBuildingStyle(f, x, z, area, !palaceDistrict),
        shade
    };
}
