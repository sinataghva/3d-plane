/**
 * @typedef {{id:string, label:string, release:()=>void, takeControl:()=>void}} Pilot
 */

/**
 * Bind the flight's whole cycle before releasing any pilot. The same transition
 * serves the F key, touch, crash return and an explicit exit to the primary.
 * @param {Pick<import('../aircraft/roster.js').Roster, 'primary'|'companions'>} roster
 * @param {Pilot[]} pilots
 * @param {(destination:string)=>void} clearInput
 * @param {()=>void} refresh
 */
export function createAircraftHandoff(roster, pilots, clearInput, refresh) {
    const ids = [roster.primary, ...roster.companions];
    const byId = new Map(pilots.map((pilot) => [pilot.id, pilot]));
    if (new Set(ids).size !== ids.length || byId.size !== pilots.length)
        throw new Error('Duplicate aircraft in control cycle');
    const order = ids.map((id) => {
        const pilot = byId.get(id);
        if (!pilot) throw new Error('Missing pilot for ' + id);
        return pilot;
    });
    let current = 0;
    const next = (/** @type {number} */ index) => (index + 1) % order.length;
    function transfer(/** @type {number} */ target) {
        if (target === current) return;
        const destination = order[target];
        order[current].release();
        clearInput(destination.id);
        current = target;
        destination.takeControl();
        refresh();
    }
    return {
        get activeAircraft() {
            return order[current].id;
        },
        get active() {
            return current !== 0;
        },
        get nextLabel() {
            return order.length > 1 ? order[next(current)].label : '';
        },
        /** The visual crash fixture can show a companion before takeover.
         * @param {string} id */
        crashDestination(id) {
            const index = ids.indexOf(id);
            return index > 0 ? order[next(index)].label : '';
        },
        cycle() {
            transfer(next(current));
        },
        exit() {
            transfer(0);
        }
    };
}
