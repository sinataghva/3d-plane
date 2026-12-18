import { sitesFor } from './regionalSites.js';
import { parisLandmarks } from './parisLandmarks.js';
import { tehranLandmarks } from './tehranLandmarks.js';
/** @param {import('./geography.js').GeoData} data */
export function regionalLandmarks(data) {
    const base =
        data.airfield?.includes('LFPB') || data.airfield?.includes('LFPZ')
            ? parisLandmarks(data)
            : tehranLandmarks(data);
    const sites = sitesFor(data).filter(
        (s) =>
            !s.id.startsWith('shed') &&
            !['chapel', 'marble', 'piscine', 'lfpz', 'lfsx'].includes(s.id)
    );
    return [...base.filter((l) => !sites.some((s) => s.id === l.id)), ...sites];
}
