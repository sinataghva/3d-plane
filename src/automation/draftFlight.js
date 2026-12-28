// Dev-only flight harness. The isolated package has no entry in MISSIONS,
// the selector or the production build.
import { prepareGroundSurface } from '../scenery/groundPages.js';
import { FIXED_STEP } from '../flight/simulationClock.js';

/** @returns {Promise<ReturnType<typeof import('../ui/missions.js').missionFor>>} */
export async function draftMission() {
    const id = 'gulf';
    const delivery = { root: '__draft', version: 'local', terrain: true };
    const response = await fetch(
        import.meta.env.BASE_URL + '__draft/local/gulf/input.json',
        { cache: 'no-store' }
    );
    if (!response.ok) throw Error('Missing local draft package');
    const { grid, icao, departure, rural } = await response.json();
    if (!grid || !icao || !departure?.runwayRef)
        throw Error('Missing draft departure');
    const title = 'Al Dhafra · Gulf review';
    const airfield = 'Al Dhafra · ' + icao;
    const sources = {
        map: 'map.gz',
        elevation: 'overview.gz',
        credits: 'README.md'
    };
    return {
        id,
        title,
        airfield,
        aircraft: 'rafale',
        name: 'Rafale C',
        map: sources.map,
        elevation: sources.elevation,
        region: {
            id,
            title,
            airfield,
            icao,
            grid,
            departure: { ...departure, icao },
            version: delivery.version,
            delivery: { ...delivery, rural: rural === true },
            provider: 'local',
            streamed: true,
            compact: true,
            near: 2,
            sources,
            landmarks: {},
            landmarkBytes: {},
            flights: []
        }
    };
}

/** @param {import('../scenery/geography.js').Geography} world
 * @param {import('../flight/physics.js').PlaneState} plane
 * @param {ReturnType<typeof import('./automation.js').createFlightAutomation>} automation
 * @param {()=>object} metrics */
export function inspectFlight(world, plane, automation, metrics) {
    const terrain = world.elevationStream;
    const city = world.data.city;
    const safety = city?.safety;
    if (!terrain || !safety)
        throw Error('Draft needs paged contact and terrain');
    let moving = false;
    let holds = 0,
        heldSince = 0,
        heldMs = 0;
    const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
    const draftFlight = {
        stats: () => ({
            ...metrics(),
            ...world.frame.geographic(plane.position),
            holds,
            heldMs: heldMs + (heldSince ? performance.now() - heldSince : 0),
            moving
        }),
        // A relocation resets the aircraft. A series of inspection steps
        // preserves the working set and waits for every height page.
        // Use resume() separately for uninterrupted real-time flight.
        /** @param {{lat:number,lon:number,agl?:number,heading?:number,speed?:number,track?:boolean}} target */
        async move({
            lat,
            lon,
            agl = 700,
            heading = 0,
            speed = 180,
            track = false
        }) {
            const state = automation.getState();
            if (
                moving ||
                state.running ||
                !state.active ||
                (track && (state.continuous || state.plane.isCrashed))
            )
                throw Error('Another inspection or bounded flight is active');
            const { x, z } = world.frame.local(lat, lon);
            if (
                ![x, z, agl, heading, speed].every(Number.isFinite) ||
                x < world.minX ||
                x > world.maxX ||
                z < world.minZ ||
                z > world.maxZ ||
                agl <= 0 ||
                speed < 0
            )
                throw Error('Invalid draft inspection position');
            if (!track) automation.reset();
            moving = true;
            const target = { x, z, id: 'pilot' };
            try {
                await Promise.all([
                    terrain.prepare([target], target, track),
                    safety.prepare([target]),
                    prepareGroundSurface(city.surface, true, target)
                ]);
                if (!automation.active) throw Error('Automation released');
                Object.assign(plane.position, {
                    x,
                    z,
                    y: world.height(x, z) + 0.5 + agl
                });
                plane.yawAngle = ((90 - heading) * Math.PI) / 180;
                delete plane.attitude;
                plane.pitchAngle = plane.rollAngle = plane.verticalSpeed = 0;
                plane.speed = speed * FIXED_STEP;
                plane.isAirborne = true;
                plane.gearExtension = 0;
                plane.enginePower = 0.7;
                automation.setControls({ gearDown: false, throttle: 0.7 });
            } finally {
                moving = false;
            }
            await frame();
            return automation.getState();
        }
    };
    Object.assign(window, { draftFlight });
    return {
        get moving() {
            return moving;
        },
        /** @param {boolean} ready @param {number} now */
        sample(ready, now) {
            if (!ready && !heldSince) {
                heldSince = now;
                holds++;
            } else if (ready && heldSince) {
                heldMs += now - heldSince;
                heldSince = 0;
            }
        }
    };
}
