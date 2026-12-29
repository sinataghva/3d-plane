/** @typedef {import('./types').Point} Point */
/** @typedef {import('./types').Wreck} Wreck */

// A visual continuation of a confirmed kill, outside the live contact list.
/** @param {Wreck[]} wrecks @param {import('./types').Drone} drone
 * @param {import('./types').Shot} shot */
export function loseControl(wrecks, drone, shot) {
    if (wrecks.length >= 8) wrecks.shift();
    const { x, y, z, yaw } = drone;
    wrecks.push({
        x,
        y,
        z,
        yaw,
        origin: { x, y, z },
        heading: yaw,
        shotId: shot.id,
        speed: Math.min(100, drone.speed ?? 60),
        age: 0,
        pitch: 0,
        roll: 0,
        landed: -1,
        clearance: 0,
        water: false
    });
}

const gravity = 9.81 * 2.5 ** 2;
const drag = 0.65;

// A monotonic upper bound on distance travelled. Invert it to emit smoke
// at stable points even when the falling body gains speed between frames.
/** @param {Wreck} w */
export function smokeDistance(w) {
    return w.age * (w.speed + 0.5 * gravity * w.age);
}

/** @param {Wreck} w @param {number} distance */
export function smokeTime(w, distance) {
    return (
        (Math.sqrt(w.speed ** 2 + 2 * gravity * distance) - w.speed) / gravity
    );
}

// One path for both the falling body and the smoke left along it. Compress
// free fall for the arcade clock and bleed off forward speed after breakup.
/** @param {Wreck} w @param {number} t @param {Point} out */
export function fallPosition(w, t, out) {
    const travel = (-Math.expm1(-drag * t) * w.speed) / drag;
    out.x = w.origin.x + Math.cos(w.heading) * travel;
    out.z = w.origin.z - Math.sin(w.heading) * travel;
    out.y = w.origin.y - 0.5 * gravity * t * t;
}

/** @param {Wreck[]} wrecks @param {number} dt
 * @param {import('../scenery/geography.js').Geography} world
 * @param {Point} pilot @param {Point|null} eye */
export function advanceWrecks(wrecks, dt, world, pilot, eye) {
    for (let i = wrecks.length - 1; i >= 0; i--) {
        const w = wrecks[i];
        if (w.landed >= 0) {
            w.landed += dt;
            if (w.landed >= 2.5) wrecks.splice(i, 1);
            continue;
        }
        const t = (w.age += dt);
        fallPosition(w, t, w);
        w.roll = 1.8 * (1 - Math.exp(-3 * t)) + t * 1.75;
        w.pitch =
            -Math.atan2(gravity * t, w.speed * Math.exp(-drag * t)) +
            0.26 * Math.sin(w.roll) * (1 - Math.exp(-2 * t));
        w.yaw = w.heading - 0.32 * (1 - Math.exp(-2 * t));
        // Remote teammate effects cannot pull in a new scenery window.
        const local =
            Math.hypot(w.x - pilot.x, w.z - pilot.z) < 5000 ||
            (eye && Math.hypot(w.x - eye.x, w.z - eye.z) < 5000);
        const ground = local
            ? world.height(w.x, w.z)
            : (world.coarseTerrainHeight?.(w.x, w.z) ?? 0);
        w.clearance = Math.max(0, w.y - ground);
        if (w.clearance > 0) continue;
        w.y = ground;
        w.landed = 0;
        w.water =
            !!local && world.obstacle?.(w.x, w.z, ground - 0.5) === 'water';
    }
}
