import { contains, createPatrol, sees } from './patrol.js';
import { GAME_SPEED } from './waves.js';

/** @typedef {import('./types').Tactical} Tactical */
/** @typedef {import('./types').Report} Report */

/** @typedef {import('./types').Game} Game */
/** @typedef {import('./types').Aim} Aim */

/** @param {Parameters<typeof createPatrol>[0]} world
 * @param {Parameters<typeof createPatrol>[1]} plane
 * @param {Game} state @param {Aim[]} aims @param {number} seed @param {boolean} [demo]
 * @param {import('./squadron.js').Squadron} [squad] */
export function createTactical(
    world,
    plane,
    state,
    aims,
    seed,
    demo = false,
    squad
) {
    let patrol = createPatrol(world, plane, seed, demo, squad);
    /** @type {Tactical} */
    const picture = {
        state,
        aims,
        tracks: [],
        sensors: patrol.sensors,
        sectors: patrol.sectors,
        selected: null,
        range: 160000
    };
    // Keep at most one independent snapshot per reported drone. Do not retain
    // a reference to its live coordinates, route or destination after loss.
    /** @type {Map<number,{report:Report,last:number,pending:string,since:number}>} */
    const known = new Map();
    function sample() {
        const t = state.time;
        const tracks = picture.tracks;
        tracks.length = 0;
        for (let i = 0; i < state.drones.length; i++) {
            const d = state.drones[i],
                aim = aims[i];
            let entry = known.get(d.id);
            const sources = entry?.report.sources ?? [];
            sources.length = 0;
            const local = squad
                    ? sees(picture.sensors[0], d)
                    : aim?.id === d.id && aim.radar,
                visual = aim?.id === d.id && aim.visual;
            if (local) sources.push('P6');
            for (const site of picture.sensors) {
                if (site.id !== 'P6' && sees(site, d)) sources.push(site.id);
            }
            if (!sources.length && !visual) {
                if (!entry) continue;
                const r = entry.report;
                entry.pending = '';
                r.age = Math.max(0.001, t - entry.last);
                r.local = r.visual = r.engaged = false;
                if (r.age < 10) tracks.push(r);
                continue;
            }
            const sector = picture.sectors.find((s) =>
                contains(s.points, d.x, d.z)
            );
            const zone = sector?.zone ?? '—',
                owner = sector?.pilot ?? '—';
            if (!entry) {
                const report = {
                    id: d.id,
                    x: d.x,
                    y: d.y,
                    z: d.z,
                    sources,
                    age: 0,
                    heading: 0,
                    speed: 0,
                    owner,
                    zone,
                    visual,
                    local,
                    engaged: false
                };
                entry = { report, last: t, pending: '', since: t };
                known.set(d.id, entry);
            }
            const r = entry.report;
            if (r.zone === zone) entry.pending = '';
            else if (entry.pending !== zone) {
                entry.pending = zone;
                entry.since = t;
            } else if (t - entry.since >= 0.5) {
                r.zone = zone;
                r.owner = owner;
                entry.pending = '';
            }
            r.x = d.x;
            r.y = d.y;
            r.z = d.z;
            r.age = 0;
            entry.last = t;
            r.visual = visual;
            r.local = local;
            r.engaged = state.shots.some((s) => s.targetId === d.id);
            r.heading = (450 - (d.yaw * 180) / Math.PI) % 360;
            r.speed = d.speed ?? GAME_SPEED;
            tracks.push(r);
        }
        for (const [id, e] of known)
            if (!tracks.includes(e.report)) known.delete(id);
        if (picture.selected !== null && !known.has(picture.selected))
            picture.selected = null;
    }
    // The pooled aircraft renderer retains this list across retries.
    const friends = patrol.friends;
    let sampleAt = 0,
        lastEvent = 0;
    return {
        picture,
        friends,
        sample,
        move() {
            if (squad && state.events.at(-1)?.id !== lastEvent) {
                for (const event of state.events) {
                    if (event.id <= lastEvent) continue;
                    lastEvent = event.id;
                    if (event.kind !== 'kill') continue;
                    const pilot = picture.sensors.find(
                        (s) => s.id === event.shooter
                    );
                    if (pilot) pilot.score = (pilot.score ?? 0) + 1;
                }
            }
            patrol.move(state.time, picture.tracks);
            // Keep the patrol clock independent of dropped frames and long
            // automation steps. Draw-time samples refine the displayed cues.
            if (squad && state.time + 1e-7 >= sampleAt) {
                sampleAt = state.time + 0.2;
                sample();
            }
        },
        status: () => patrol.status(),
        reset() {
            known.clear();
            lastEvent = sampleAt = 0;
            seed = (seed + 0x9e3779b9) >>> 0;
            patrol = createPatrol(world, plane, seed, demo, squad);
            picture.sensors = patrol.sensors;
            picture.sectors = patrol.sectors;
            picture.tracks.length = 0;
            picture.selected = null;
            friends.splice(0, friends.length, ...patrol.friends);
        }
    };
}
