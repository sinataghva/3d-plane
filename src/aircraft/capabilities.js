// Pure metadata shared by the region compiler and the simulator. The picker
// must never import a model factory, a physics solver or a Three.js object.
/**
 * @typedef {{
 *   label:string,
 *   model:'robin'|'mirage'|'phantom'|'rafale'|'f5'|'alpha'|'atlas',
 *   handling:'robin'|'jet'|'rafale'|'formation'|'atlas',
 *   action:'smoke'|'gun'|'bomb'|'none'|'maneuver'|'drop',
 *   engine:'propeller'|'jet'|'f5'|'alpha-jet'|'atlas-turboprop'
 * }} Aircraft
 * @param {Aircraft} spec
 */
function define(spec) {
    const { handling, action } = spec;
    const jet = handling !== 'robin' && handling !== 'atlas';
    const role =
        handling === 'formation'
            ? 'formation'
            : handling === 'atlas'
              ? 'transport'
              : 'primary';
    // Keep the original loadout API. A formation command or a jump is
    // actionable even though the aircraft carries no weapon.
    const weapon = action === 'maneuver' || action === 'drop' ? 'none' : action;
    return Object.freeze({
        ...spec,
        role,
        jet,
        weapon,
        weaponReady: weapon !== 'none',
        metersPerSecond: handling === 'robin' ? 25 : 60
    });
}

export const AIRCRAFT_CAPABILITIES = Object.freeze({
    // The historical flight/save ID is independent of the model filename.
    cessna: define({
        label: 'Robin',
        model: 'robin',
        handling: 'robin',
        action: 'smoke',
        engine: 'propeller'
    }),
    mirage: define({
        label: 'Mirage',
        model: 'mirage',
        handling: 'jet',
        action: 'gun',
        engine: 'jet'
    }),
    phantom: define({
        label: 'F-4',
        model: 'phantom',
        handling: 'jet',
        action: 'bomb',
        engine: 'jet'
    }),
    rafale: define({
        label: 'Rafale',
        model: 'rafale',
        handling: 'rafale',
        action: 'none',
        engine: 'jet'
    }),
    'golden-crown': define({
        label: 'Golden Crown',
        model: 'f5',
        handling: 'formation',
        action: 'maneuver',
        engine: 'f5'
    }),
    'alpha-jet': define({
        label: 'Patrouille',
        model: 'alpha',
        handling: 'formation',
        action: 'maneuver',
        engine: 'alpha-jet'
    }),
    atlas: define({
        label: 'A400M Atlas',
        model: 'atlas',
        handling: 'atlas',
        action: 'drop',
        engine: 'atlas-turboprop'
    })
});

/** @param {string|undefined} aircraft */
export function aircraftCapabilities(aircraft) {
    if (!aircraft || !Object.hasOwn(AIRCRAFT_CAPABILITIES, aircraft))
        return AIRCRAFT_CAPABILITIES.cessna;
    return AIRCRAFT_CAPABILITIES[
        /** @type {keyof typeof AIRCRAFT_CAPABILITIES} */ (aircraft)
    ];
}
/** @param {string|undefined} aircraft */
export const isJet = (aircraft) => aircraftCapabilities(aircraft).jet;
