import { parisLandmarks } from './parisLandmarks.js';
import { tehranLandmarks } from './tehranLandmarks.js';
/** @param {import('./geography.js').GeoData} data */
export function regionalLandmarks(data) {
    return data.airfield?.includes('LFPB')
        ? parisLandmarks(data)
        : tehranLandmarks(data);
}
