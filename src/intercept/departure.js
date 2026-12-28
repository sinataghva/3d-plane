import { MathUtils } from 'three';

/** @typedef {Pick<import('../scenery/geography.js').Geography,'runway'|'height'>} Field */
/** @typedef {import('./types').Friendly} Fighter */
const radius = 46;
// The mapped taxiway approaches 1.72 degrees off perpendicular.
const arc = radius * (Math.PI / 2 - 0.03);
const spacing = 42;
const interval = 12;
const taxi = spacing / interval;
const lift = 9;
const acceleration = 7.6;
const playerStart = -5 * spacing;

/** Signed metres to the runway tangent, increasing toward the Gulf. The
 * 31L connector meets the centreline 63 m from the southeast threshold.
 * @param {Pick<Field,'runway'>} world @param {number} distance */
export function departurePose(world, distance) {
    const points = world.runway.points;
    const a = points[0],
        b = points[points.length - 1];
    const [east, west] = a[0] > b[0] ? [a, b] : [b, a];
    const heading = Math.atan2(east[1] - west[1], west[0] - east[0]);
    const c = Math.cos(heading),
        s = Math.sin(heading);
    const bend = MathUtils.clamp(distance, -arc, 0) / radius;
    const straight = Math.min(0, distance + arc);
    const forward =
        63 +
        radius * Math.sin(bend) +
        straight * Math.cos(bend) +
        Math.max(0, distance);
    const right = radius * (Math.cos(bend) - 1) - straight * Math.sin(bend);
    return {
        x: east[0] + forward * c + right * s,
        z: east[1] - forward * s + right * c,
        yaw: heading + bend
    };
}

/** @param {Field} world */
export function departureStart(world) {
    const pose = departurePose(world, playerStart);
    return { ...pose, y: world.height(pose.x, pose.z) + 0.5 };
}

/** Ease into the moving queue, reaching 42 m every 12 s. At the tangent
 * transition to a continuous accelerating roll.
 * @param {number} index @param {number} time */
function motion(index, time) {
    const elapsed = time - index * interval;
    const initial = index === 0 ? 0 : taxi;
    if (elapsed >= 0)
        return {
            distance: elapsed * (initial + 0.5 * acceleration * elapsed),
            speed: initial + acceleration * elapsed
        };
    const u = Math.min(1, time / 4);
    return {
        distance: taxi * time * u * (2 - u) - index * spacing,
        speed: taxi * u * (4 - 3 * u)
    };
}

/** Sample from the resident departure pages once. A later return or retry
 * must not need any scenery at the current position of a remote aircraft.
 * @param {Field} world */
export function createDeparture(world) {
    const start = departureStart(world);
    const last = 350;
    const surface = Array.from({ length: last - playerStart + 1 }, (_, i) => {
        const { x, z, yaw } = departurePose(world, i + playerStart);
        const c = Math.cos(yaw),
            s = Math.sin(yaw);
        const left = world.height(x - 1.8 * c - 1.2 * s, z + 1.8 * s - 1.2 * c);
        const right = world.height(
            x - 1.8 * c + 1.2 * s,
            z + 1.8 * s + 1.2 * c
        );
        const back = (left + right) * 0.5;
        const grade = (world.height(x + 3.3 * c, z - 3.3 * s) - back) / 5.1;
        return {
            y: back + 1.8 * grade + 2.135,
            pitch: Math.atan(grade),
            roll: Math.atan2(left - right, 2.4)
        };
    });
    return {
        start,
        /** @param {Fighter} jet @param {number} index @param {number} time */
        update(jet, index, time) {
            const elapsed = time - index * interval;
            if (elapsed > 20) return false;
            const { distance, speed } = motion(index, time);
            const pose = departurePose(world, distance);
            const u = Math.min(last, distance) - playerStart;
            const i = Math.floor(u),
                a = surface[i],
                b = surface[i + 1] ?? a;
            const climb = Math.max(0, elapsed - lift);
            const rotation = 0.11 * MathUtils.smoothstep(elapsed, 7, lift);
            const slope = 1 - MathUtils.smoothstep(climb, 0, 1.5);
            const up = 0.14 * climb * (speed - 0.5 * acceleration * climb);
            jet.x = pose.x;
            jet.z = pose.z;
            jet.yaw = pose.yaw;
            // Keep the main wheel axle on the pavement through rotation.
            jet.y =
                MathUtils.lerp(a.y, b.y, u - i) + 1.8 * Math.sin(rotation) + up;
            jet.pitch =
                MathUtils.lerp(a.pitch, b.pitch, u - i) * slope +
                rotation +
                0.06 * (1 - slope);
            jet.roll = MathUtils.lerp(a.roll, b.roll, u - i) * slope;
            jet.gear = 1 - MathUtils.smoothstep(climb, 1.4, 3);
            jet.speed = speed;
            jet.phase = elapsed < 0 ? 'taxi' : climb > 0 ? 'climb' : 'roll';
            return true;
        }
    };
}
