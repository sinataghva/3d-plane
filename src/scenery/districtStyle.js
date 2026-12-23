import { regionalBuildingStyle } from './regionalRoofs.js';
import { tehranBuildingStyle } from './tehranBuildingStyle.js';

/** Shared by offline skyline, compact extrusions and detailed facades.
 * The architectural palette never selects the streaming policy.
 * @param {import('./geography.js').GeoFeature} f
 * @param {number} x @param {number} z @param {number} area
 * @param {boolean} dry @param {boolean} palaceDistrict */
export function districtStyle(f, x, z, area, dry, palaceDistrict) {
    if (dry) return { ...tehranBuildingStyle(f), district: 1, shade: 0.6 };
    return {
        ...regionalBuildingStyle(f, x, z, area, !palaceDistrict),
        shade: 0.48
    };
}
