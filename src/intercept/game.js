import { Euler, Quaternion, Vector3 } from 'three';
import { advanceWrecks, loseControl } from './wrecks.js';
import { drawWave, waveRandom, WAVE_INTERVAL, GAME_SPEED } from './waves.js';

/** @typedef {import('./types').Game} Game */
/** @typedef {import('./types').Friendly} Friendly */
/** @typedef {import('./types').Drone} Drone */
/** @typedef {import('./types').Point} Point */
/** @typedef {import('./types').Shot} Shot */
/** @typedef {import('./types').Cue} Cue */
/** @typedef {import('./types').Aim} Aim */
/** @typedef {import('./types').Mode} Mode */
/** @typedef {import('../flight/physics.js').PlaneState} Pilot */
/** @typedef {{start:Point, end:Point, began:number, duration:number, arrives:boolean}} Track */

const EPS = 1e-7;
const LOCK_TIME = 0.45;
// Leave six fixed ticks for the mounted model to slide along the rail.
const RELEASE_TIME = 0.1;

/** @returns {Game} */
function initial() {
    return {
        time: 0,
        wave: 0,
        ammo: 8,
        reload: 0,
        score: 0,
        teamScore: 0,
        impacts: 0,
        limit: 10,
        status: 'running',
        lock: 'idle',
        targetId: null,
        drones: [],
        shots: [],
        wrecks: [],
        events: [],
        pins: []
    };
}

/** @param {Point} origin @param {number} yaw @param {number} forward @param {number} right @param {number} up */
function relative(origin, yaw, forward, right, up) {
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    return {
        x: origin.x + c * forward + s * right,
        y: origin.y + up,
        z: origin.z - s * forward + c * right
    };
}

/** @param {Pilot} plane @param {Point} station */
function mount(plane, station) {
    const q = new Quaternion();
    if (plane.attitude) q.copy(plane.attitude);
    else
        q.setFromEuler(
            new Euler(plane.rollAngle, plane.yawAngle, plane.pitchAngle, 'YZX')
        );
    const v = new Vector3(
        station.x,
        station.y - 1.55,
        station.z
    ).applyQuaternion(q);
    const p = plane.position;
    const origin = { x: v.x + p.x, y: v.y + 1.55 + p.y, z: v.z + p.z };
    const forward = new Vector3(1, 0, 0).applyQuaternion(q);
    return { origin, forward };
}

/** @param {{mode:Mode,seed:number,plane:Pilot,world:import('../scenery/geography.js').Geography,stations?:Point[],missDemo?:boolean}} options */
export function createGame({
    mode,
    seed,
    plane,
    world,
    stations = [],
    missDemo = false
}) {
    const demo = import.meta.env.DEV && mode === 'homing' && missDemo;
    const state = initial();
    const mission = mode === 'single' || mode === 'wave' || mode === 'endless';
    const canAim =
        mission || mode === 'lock' || mode === 'homing' || mode === 'rack';
    let random = waveRandom(seed);
    let targetRandom = waveRandom(seed ^ 0xcf84712a);
    // Firing should never change the next wave. Reset the two draws together.
    let friendlyRandom = waveRandom(seed ^ 0x5472696f);
    let id = 0,
        cueId = 0,
        clockError = 0,
        acquire = 0;
    /** @type {Map<Drone,Track>} */
    const tracks = new Map();
    /** @type {Map<Shot,{origin:Point, forward:Vector3, motion:Vector3, elapsed:number, duration:number, target:Drone, miss:boolean}>} */
    const animations = new Map();
    /** @type {number[]} */
    const origins = [];
    const breached = new Set();
    const previousPosition = new Vector3().copy(plane.position);
    const nextPosition = new Vector3();

    /** @param {Cue['kind']} kind @param {Point} point @param {string} [zone] @param {string} [shooter] */
    function cue(kind, point = plane.position, zone = '', shooter = undefined) {
        const { x, y, z } = point;
        const event = {
            kind,
            x,
            y,
            z,
            zone,
            shooter,
            id: ++cueId,
            time: state.time
        };
        state.events.push(event);
        if (state.events.length > 48) state.events.shift();
        if (kind === 'impact') state.pins.push(event);
    }
    function cancel() {
        state.lock = 'idle';
        state.targetId = null;
        acquire = 0;
    }
    function reset() {
        Object.assign(state, initial());
        origins.length = 0;
        tracks.clear();
        animations.clear();
        breached.clear();
        random = waveRandom(seed);
        targetRandom = waveRandom(seed ^ 0xcf84712a);
        friendlyRandom = waveRandom(seed ^ 0x5472696f);
        clockError = 0;
        previousPosition.copy(plane.position);
        cancel();
    }
    /** @param {boolean} won */
    function end(won) {
        state.status = won ? 'won' : 'lost';
        state.shots.length = 0;
        state.drones.length = 0;
        animations.clear();
        tracks.clear();
        breached.clear();
        cancel();
    }

    /** @param {Point} start @param {Point} end @param {number} duration @param {string} [zone] */
    function spawn(start, end, duration, zone = '') {
        const yaw = Math.atan2(start.z - end.z, end.x - start.x);
        const drone = {
            x: start.x,
            y: start.y,
            z: start.z,
            id: ++id,
            zone,
            wave: state.wave,
            speed: Math.hypot(end.x - start.x, end.z - start.z) / duration,
            yaw
        };
        state.drones.push(drone);
        tracks.set(drone, {
            start,
            end,
            duration,
            began: state.time,
            arrives: !!zone
        });
    }

    // Only the two regional modes draw map lanes. The other studies are
    // short camera-relative sequences for repeatable close-ups and checks.
    function wave() {
        state.wave++;
        if (mission) cue(state.wave === 1 ? 'start' : 'wave');
        if (mode === 'wave' || mode === 'endless') {
            for (const route of drawWave(
                world,
                random,
                origins,
                targetRandom
            )) {
                const { endX: x, endZ: z, distance } = route;
                spawn(route, { x, z, y: 0 }, distance / GAME_SPEED, route.city);
            }
            return;
        }
        if (mode === 'single') {
            const { spawn: p } = world;
            spawn(
                relative(p, p.yaw, 18000, 0, 800),
                relative(p, p.yaw, 1600, -800, 0),
                90,
                'Ouest'
            );
            return;
        }
        /** @param {number} f @param {number} r @param {number} h */
        const at = (f, r, h) =>
            relative(plane.position, plane.yawAngle, f, r, h);
        if (mode === 'impact') {
            spawn(at(2200, -130, 0), at(1650, 235, 0), 6, 'Est');
            return;
        }
        /** @param {number} f @param {number} r @param {number} h @param {number} df @param {number} dr */
        function pass(f, r, h, df, dr) {
            spawn(at(f, r, h), at(f + df * 90, r + dr * 90, h), 90);
        }
        if (mode === 'radar') {
            pass(720, 42, 12, 100, 6);
            pass(34000, -48000, 3700, -90, 40);
            pass(57000, 13000, 1250, -120, 0);
            pass(73000, 89000, 5500, -100, -40);
            pass(144000, -45000, 2200, -100, 20);
            pass(-4000, 6200, 0, 60, 20);
            pass(172000, 0, 4500, -90, 0);
        } else if (mode === 'visual') {
            pass(210, -55, 9, 92, 28);
            pass(505, 220, -25, 45, -67);
            pass(1080, -335, 30, -15, 66);
            pass(-280, 50, 5, 80, 40);
        } else if (mode === 'rack') {
            for (let i = 0; i < 8; i++)
                pass(2500 + i * 680, (i % 2 ? 1 : -1) * i * 23, i * 6, 122, 0);
        } else if (demo) pass(440, 16, 10, 122, 8);
        else if (mode === 'homing') pass(3000, 0, 10, 75, 38);
        else pass(7200, 0, 20, 115, 2);
    }

    /** @param {Drone} target
     * @param {Pick<Shot,'station'|'shooter'|'yaw'|'pitch'|'roll'>} release
     * @param {Point} origin @param {Vector3} forward @param {Vector3} motion
     * @param {boolean} miss */
    function launch(target, release, origin, forward, motion, miss) {
        const span = Math.hypot(
            target.x - origin.x,
            target.y - origin.y,
            target.z - origin.z
        );
        const duration = 1.8 + span / 3500;
        const shot = {
            ...origin,
            ...release,
            id: ++id,
            targetId: target.id,
            remaining: duration
        };
        state.shots.push(shot);
        animations.set(shot, {
            target,
            origin,
            forward,
            motion,
            miss,
            elapsed: 0,
            duration
        });
        cue('launch', shot, '', shot.shooter);
    }

    /** @param {Drone} target @param {number} dt */
    function fire(target, dt) {
        const station = 8 - state.ammo;
        const { origin, forward } = mount(
            plane,
            stations[station] ?? { x: 0, y: 1, z: 0 }
        );
        // Capture the jet's travel on the release tick. Its nose can be
        // pitched up even while its flight path is level.
        const motion = new Vector3()
            .subVectors(plane.position, previousPosition)
            .divideScalar(dt);
        launch(
            target,
            {
                station,
                shooter: 'P6',
                yaw: plane.yawAngle,
                pitch: plane.pitchAngle,
                roll: plane.rollAngle
            },
            origin,
            forward,
            motion,
            demo && station === 0
        );
        cancel();
        if (--state.ammo === 0) {
            state.reload = 30;
            cue('empty');
        }
    }

    /** Patrol owns its stores and cadence. Only a successful release reserves
     * the contact, and the original shooter keeps credit through a handoff.
     * @param {Friendly} jet @param {number} targetId */
    function fireFriendly(jet, targetId) {
        const {
            id: shooter,
            yaw,
            pitch = 0,
            roll = 0,
            speed = 0,
            ammo = 0
        } = jet;
        if (
            !canAim ||
            mode === 'lock' ||
            state.status !== 'running' ||
            jet.kind !== 'fighter' ||
            !/^P[1-5]$/.test(shooter) ||
            !Number.isInteger(ammo) ||
            ammo < 1 ||
            ammo > 8 ||
            state.targetId === targetId ||
            state.shots.some((s) => s.targetId === targetId)
        )
            return false;
        const target = state.drones.find((d) => d.id === targetId);
        if (!target) return false;
        const distance = Math.hypot(
            target.x - jet.x,
            target.y - jet.y,
            target.z - jet.z
        );
        if (
            distance > 16000 ||
            ![distance, yaw, pitch, roll, speed].every(Number.isFinite)
        )
            return false;
        const station = 8 - ammo;
        const offset = stations[station] ?? { x: 0, y: 1, z: 0 };
        const q = new Quaternion().setFromEuler(
            new Euler(roll, yaw, pitch, 'YZX')
        );
        // Patrol positions are visual centres. Translate to the GLB origin
        // before applying the same station offsets as the player.
        const origin = new Vector3().copy(offset).applyQuaternion(q).add(jet);
        origin.y -= 1.6;
        const forward = new Vector3(1, 0, 0).applyQuaternion(q);
        launch(
            target,
            { station, shooter, yaw, pitch, roll },
            origin,
            forward,
            forward.clone().multiplyScalar(speed),
            friendlyRandom() < 1 / 8
        );
        return true;
    }

    /** @param {number} dt @param {Aim[]} aims @param {boolean} action */
    function seeker(dt, aims, action) {
        if (!canAim || !state.ammo) return;
        if (state.lock === 'idle') {
            if (!action) return;
            state.lock = 'seeking';
        }
        let best = Infinity;
        /** @type {Drone|undefined} */
        let target;
        for (const aim of aims) {
            if (!aim.inside || !(aim.distance <= 16000) || aim.distance < 0)
                continue;
            if (state.targetId !== null && state.targetId !== aim.id) continue;
            const score =
                aim.seekerScore ?? aim.azimuth ** 2 + aim.elevation ** 2;
            if (score >= best || state.shots.some((s) => s.targetId === aim.id))
                continue;
            const drone = state.drones.find((d) => d.id === aim.id);
            if (drone) {
                target = drone;
                best = score;
            }
        }
        if (!target) {
            if (state.targetId !== null) {
                cancel();
                cue('lost');
            }
            return;
        }
        if (state.lock === 'locked') {
            if (action && mode !== 'lock') fire(target, dt);
            return;
        }
        state.targetId = target.id;
        acquire += dt;
        if (acquire + EPS >= LOCK_TIME) {
            state.lock = 'locked';
            cue('lock');
        }
    }

    /** @param {Drone} drone @param {Shot} [hit] */
    function resolve(drone, hit) {
        if (!tracks.delete(drone)) return;
        state.drones.splice(state.drones.indexOf(drone), 1);
        if (state.targetId === drone.id) cancel();
        if (hit) {
            const shooter = hit.shooter;
            loseControl(state.wrecks, drone, hit);
            state.teamScore++;
            if (shooter === 'P6') state.score++;
            cue('kill', hit, '', shooter);
        } else {
            // A late projectile must retire on this very tick, including
            // during the last impact, before end() clears active shots.
            const shot = state.shots.find((s) => s.targetId === drone.id);
            if (shot) {
                animations.delete(shot);
                state.shots.splice(state.shots.indexOf(shot), 1);
                cue('miss', shot, '', shot.shooter);
            }
            breached.add(drone.wave);
            state.impacts++;
            cue('impact', drone, drone.zone);
            if (state.impacts === state.limit)
                cue('warning', drone, drone.zone);
            if (state.impacts > state.limit) {
                cue('defeat', drone, drone.zone);
                end(false);
                return;
            }
        }
        if (state.drones.some((d) => d.wave === drone.wave)) return;
        const clean = !breached.delete(drone.wave);
        if (clean && (mode === 'wave' || mode === 'endless')) cue('clear');
        if (
            mode === 'single' ||
            mode === 'wave' ||
            mode === 'homing' ||
            mode === 'impact'
        ) {
            if (clean) cue('win');
            end(clean);
        }
    }

    /** @param {number} dt */
    function advance(dt) {
        for (const [d, t] of tracks) {
            const u = Math.min(1, (state.time - t.began) / t.duration);
            d.x = t.start.x + (t.end.x - t.start.x) * u;
            d.z = t.start.z + (t.end.z - t.start.z) * u;
            if (t.arrives) {
                const remaining = t.duration - (state.time - t.began);
                const drop = Math.max(
                    0,
                    Math.min(1, 1 - remaining / Math.min(12, t.duration))
                );
                // Remote events must never request scenery or interrupt flight.
                const near =
                    Math.hypot(d.x - plane.position.x, d.z - plane.position.z) <
                    5000;
                const y =
                    drop === 0
                        ? 0
                        : near
                          ? world.height(d.x, d.z)
                          : (world.coarseTerrainHeight?.(d.x, d.z) ?? 0);
                d.y = t.start.y + (y - t.start.y) * drop * drop;
            }
        }
        // Ease from the moving rail into the arcade animation. Keep the
        // original end time and resolve hits before arrivals on the same tick.
        for (const [shot, a] of animations) {
            const { target, origin, motion, forward } = a;
            const elapsed = Math.min(a.duration, (a.elapsed += dt));
            const t =
                Math.max(0, elapsed - RELEASE_TIME) /
                (a.duration - RELEASE_TIME);
            const blend = t * t * (2 - t);
            const slide =
                elapsed <= RELEASE_TIME
                    ? 1.5 * (elapsed / RELEASE_TIME) ** 2
                    : 1.5 + 30 * (elapsed - RELEASE_TIME);
            nextPosition
                .copy(origin)
                .addScaledVector(motion, elapsed)
                .addScaledVector(forward, slide)
                .lerp(target, blend);
            // A near-pass frees the surviving contact for another attempt.
            if (a.miss) nextPosition.y += 80 * blend * blend;
            else {
                // Stage the proximity flash beside the damaged wing. The
                // original hit decision and time are independent of this offset.
                const offset = 4 * blend * blend;
                nextPosition.x += Math.sin(target.yaw) * offset;
                nextPosition.z += Math.cos(target.yaw) * offset;
                nextPosition.y += blend * blend;
            }
            const { x, y, z } = nextPosition;
            if (t > EPS) {
                shot.yaw = Math.atan2(shot.z - z, x - shot.x);
                shot.pitch = Math.atan2(
                    y - shot.y,
                    Math.hypot(x - shot.x, z - shot.z)
                );
            }
            Object.assign(shot, { x, y, z, remaining: a.duration - elapsed });
            if (elapsed + EPS < a.duration && tracks.has(target)) continue;
            animations.delete(shot);
            state.shots.splice(state.shots.indexOf(shot), 1);
            if (!a.miss && tracks.has(target)) resolve(target, shot);
            else cue('miss', shot, '', shot.shooter);
        }
        for (const [d, t] of tracks) {
            if (state.time + EPS < t.began + t.duration) continue;
            if (t.arrives) resolve(d);
            else {
                tracks.delete(d);
                state.drones.splice(state.drones.indexOf(d), 1);
            }
        }
    }
    /** Fixed simulation tick. Action is a consumed rising edge.
     * @param {number} dt @param {Aim[]} aims @param {boolean} action @param {Point|null} [eye] */
    function step(dt, aims, action, eye = null) {
        if (!(dt > 0)) return;
        advanceWrecks(state.wrecks, dt, world, plane.position, eye);
        if (state.status !== 'running') return;
        const p = plane.position;
        if (
            plane.isCrashed ||
            p.x < world.minX ||
            p.x > world.maxX ||
            p.z < world.minZ ||
            p.z > world.maxZ
        ) {
            end(false);
            return;
        }
        if (!state.wave) wave();
        // Carry the rounding error into the next tick. Plain addition delays
        // wave 54 by one frame after 3 h 32 min at 60 Hz.
        const increment = dt - clockError;
        const time = state.time + increment;
        clockError = time - state.time - increment;
        state.time = time;
        if (state.reload > 0) {
            state.reload -= dt;
            if (state.reload < EPS) {
                state.reload = 0;
                state.ammo = 8;
                cue('reload');
            }
        }
        advance(dt);
        if (state.status !== 'running') return;
        if (
            mode === 'endless' &&
            state.time + EPS >= state.wave * WAVE_INTERVAL
        )
            wave();
        seeker(dt, aims, action);
        previousPosition.copy(p);
    }
    return { state, step, reset, cancel, fireFriendly };
}
