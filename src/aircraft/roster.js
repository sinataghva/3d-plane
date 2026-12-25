import { AIRCRAFT_CAPABILITIES, aircraftCapabilities } from './capabilities.js';

/** @typedef {{aircraft:string, companions?:string[], range?:string}} Assignment */
/** @typedef {ReturnType<typeof flightRoster>} Roster */

/** Resolve the selected flight once. Scenery, parked models and sound sources
 * cannot confer a playable role. Also used by the build to reject typos.
 * @param {Assignment} assignment */
export function flightRoster({ aircraft: primary, companions = [], range }) {
    if (
        typeof primary !== 'string' ||
        !Object.hasOwn(AIRCRAFT_CAPABILITIES, primary) ||
        aircraftCapabilities(primary).role !== 'primary'
    )
        throw Error('Invalid primary aircraft');
    if (!Array.isArray(companions)) throw Error('Invalid companions');
    /** @type {string|undefined} */
    let formation;
    /** @type {string|undefined} */
    let transport;
    for (const id of companions) {
        if (typeof id !== 'string' || !Object.hasOwn(AIRCRAFT_CAPABILITIES, id))
            throw Error('Unknown companion aircraft');
        const { role } = aircraftCapabilities(id);
        if (role === 'formation' && !formation) formation = id;
        else if (role === 'transport' && !transport) transport = id;
        else throw Error('Invalid or duplicate companion role');
    }
    // The existing Atlas circuit shares the Patrouille display. Unsupported
    // configurations must not silently create an unreachable aircraft.
    if (transport && (formation !== 'alpha-jet' || companions[0] !== formation))
        throw Error('Atlas requires the Patrouille display first');
    if (range !== undefined && (range !== 'southern' || primary !== 'phantom'))
        throw Error('Invalid range for aircraft');
    return { primary, companions, formation, transport, range };
}
