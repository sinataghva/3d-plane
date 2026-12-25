import { aircraftCapabilities } from './capabilities.js';
import { createAirplane } from './airplane.js';
import { createMirage } from './mirage.js';
import { createParisJet } from './parisJets.js';
import { createPhantom } from './phantom.js';

/** Only the departure aircraft gets a full rig at launch. Formation and
 * transport aircraft have their own live roots managed by their displays.
 * @param {string} id */
export function createLaunchAircraft(id) {
    switch (aircraftCapabilities(id).model) {
        case 'robin':
            return createAirplane();
        case 'mirage':
            return createMirage();
        case 'phantom':
            return createPhantom();
        case 'rafale':
            return createParisJet('rafale');
        default:
            throw Error('Unsupported departure aircraft ' + id);
    }
}
