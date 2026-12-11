/** Shared behavior, independent of a mission's display name. */
export const AIRCRAFT_CAPABILITIES = Object.freeze({
    cessna: Object.freeze({ jet: false, weapon: 'smoke', weaponReady: true }),
    'golden-crown': Object.freeze({
        jet: true,
        weapon: 'none',
        weaponReady: false
    }),
    'alpha-jet': Object.freeze({
        jet: true,
        weapon: 'none',
        weaponReady: false
    }),
    atlas: Object.freeze({ jet: false, weapon: 'none', weaponReady: false }),
    rafale: Object.freeze({ jet: true, weapon: 'none', weaponReady: false }),
    mirage: Object.freeze({ jet: true, weapon: 'gun', weaponReady: true }),
    phantom: Object.freeze({ jet: true, weapon: 'bomb', weaponReady: true })
});
/** @param {string|undefined} aircraft */
export function aircraftCapabilities(aircraft) {
    return (
        AIRCRAFT_CAPABILITIES[
            /** @type {keyof typeof AIRCRAFT_CAPABILITIES} */ (
                aircraft || 'cessna'
            )
        ] || AIRCRAFT_CAPABILITIES.cessna
    );
}
/** @param {string|undefined} aircraft */
export const isJet = (aircraft) => aircraftCapabilities(aircraft).jet;
