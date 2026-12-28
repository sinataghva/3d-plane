import { Vector3, Quaternion, Euler, MathUtils } from 'three';
// Chase frames the horizon above the jet. Keep a level target inside.
export const APERTURE = 0.36;
/** @typedef {import('./types').Aim} Aim */
/** @typedef {import('./types').Point} Point */
/** @typedef {import('../scenery/geography.js').Geography} World */

// Use the collision surface already resident for flight. Visibility must never
// request more scenery. Bound expensive building queries to nearby sight lines.
/** @param {Point} eye @param {Point} target @param {World} world */
export function unobstructed(eye, target, world) {
    const dx = target.x - eye.x,
        dy = target.y - eye.y,
        dz = target.z - eye.z;
    const n = Math.min(160, Math.ceil(Math.hypot(dx, dz) / 8));
    for (let k = 1; k < n; k++) {
        const t = k / n,
            x = eye.x + dx * t,
            y = eye.y + dy * t,
            z = eye.z + dz * t;
        const clearance = y - world.height(x, z);
        if (
            clearance <= 0 ||
            (clearance < 450 && world.obstacle(x, z, y, 0) === 'building')
        )
            return false;
    }
    return true;
}

/** Arcade radar is heading-up. The jet keeps its last useful yaw when vertical.
 * Pitch and roll still affect the separate body-frame seeker below.
 * @param {Point} origin @param {number} yaw @param {Point} target */
export function radarContact(origin, yaw, target) {
    const dx = target.x - origin.x,
        dy = target.y - origin.y,
        dz = target.z - origin.z;
    const distance = Math.hypot(dx, dy, dz);
    const c = Math.cos(yaw),
        s = Math.sin(yaw);
    const azimuth = MathUtils.radToDeg(
        Math.atan2(dx * s + dz * c, dx * c - dz * s)
    );
    const elevation = MathUtils.radToDeg(Math.atan2(dy, Math.hypot(dx, dz)));
    return {
        distance,
        azimuth,
        elevation,
        radar:
            distance <= 160000 &&
            Math.abs(azimuth) <= 70 &&
            Math.abs(elevation) <= 70
    };
}

/** @param {World} world @param {import('three').PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas @param {import('../flight/physics.js').PlaneState} plane */
export function createContacts(world, camera, canvas, plane) {
    const point = new Vector3(),
        relative = new Vector3(),
        attitude = new Quaternion(),
        rotation = new Euler();
    /** @type {Map<number|string,{since:number,seen:boolean,next:number,clear:boolean}>} */
    const history = new Map();
    /** @type {Aim[]} */
    const aims = [];
    /** @type {{id:string,x:number,y:number}[]} */
    const friendlyAims = [];
    const live = new Set();
    const projection = { x: 0, y: 0, displayed: false, visual: false };
    let width = 0,
        height = 0,
        focal = 0;

    /** @param {import('./types').Drone|import('./types').Friendly} d @param {number} time */
    function project(d, time) {
        live.add(d.id);
        point.copy(d).applyMatrix4(camera.matrixWorldInverse);
        const depth = -point.z;
        point.applyMatrix4(camera.projectionMatrix);
        const x = (1 + point.x) / 2,
            y = (1 - point.y) / 2;
        const displayed =
            depth > camera.near &&
            depth < camera.far &&
            x >= 0 &&
            x <= 1 &&
            y >= 0 &&
            y <= 1;
        let visual = false;
        const edge = Math.min(1, Math.hypot(point.x, point.y));
        // Projected silhouette varies from head-on span to side-on length.
        const facing =
            Math.abs(
                Math.cos(d.yaw) * (d.x - camera.position.x) -
                    Math.sin(d.yaw) * (d.z - camera.position.z)
            ) / Math.max(1, camera.position.distanceTo(d));
        const span =
            typeof d.id === 'number' ? 3.5 - 0.9 * facing : 15.3 - 4.4 * facing;
        const pixels = (span * focal) / Math.max(1, depth);
        const existing = history.get(d.id);
        const threshold =
            (2.5 + 1.5 * edge * edge) * (existing?.seen ? 0.8 : 1);
        if (displayed && pixels >= threshold) {
            const sample = existing ?? {
                since: time,
                seen: false,
                next: 0,
                clear: false
            };
            if (time >= sample.next) {
                sample.clear = unobstructed(camera.position, d, world);
                sample.next = time + 0.06;
            }
            if (!sample.clear) history.delete(d.id);
            else {
                visual = sample.seen = time - sample.since >= 0.25;
                history.set(d.id, sample);
            }
        } else history.delete(d.id);

        projection.x = x;
        projection.y = y;
        projection.displayed = displayed;
        projection.visual = visual;
        return projection;
    }

    return {
        friendlyAims,
        reset() {
            history.clear();
            aims.length = 0;
            friendlyAims.length = 0;
        },
        /** @param {import('./types').Game} game @param {readonly import('./types').Friendly[]} friends */
        sample(game, friends = []) {
            camera.updateMatrixWorld(true);
            if (plane.attitude) attitude.copy(plane.attitude);
            else
                attitude.setFromEuler(
                    rotation.set(
                        plane.rollAngle,
                        plane.yawAngle,
                        plane.pitchAngle,
                        'YZX'
                    )
                );
            attitude.invert();
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            const short = Math.min(width, height);
            focal =
                camera.projectionMatrix.elements[5] *
                Math.min(1080, canvas.height) *
                0.5;

            live.clear();
            let j = 0;
            for (const f of friends) {
                if (f.kind !== 'fighter' || f.id === 'P6') continue;
                const { visual, x, y } = project(f, game.time);
                if (!visual) continue;
                const marker =
                    friendlyAims[j] ?? (friendlyAims[j] = { id: f.id, x, y });
                marker.id = f.id;
                marker.x = x;
                marker.y = y;
                j++;
            }
            friendlyAims.length = j;
            let i = 0;
            for (const d of game.drones) {
                relative.copy(d).sub(plane.position).applyQuaternion(attitude);
                const { visual, displayed, x, y } = project(d, game.time);
                const inside =
                    displayed &&
                    relative.x > 0 &&
                    Math.hypot((x - 0.5) * width, (y - 0.5) * height) <=
                        short * APERTURE;

                const a = aims[i] ?? (aims[i] = /** @type {Aim} */ ({}));
                const seekerScore = inside
                    ? MathUtils.radToDeg(Math.atan2(relative.z, relative.x)) **
                          2 +
                      MathUtils.radToDeg(
                          Math.atan2(
                              relative.y,
                              Math.hypot(relative.x, relative.z)
                          )
                      ) **
                          2
                    : Infinity;
                Object.assign(
                    a,
                    radarContact(plane.position, plane.yawAngle, d),
                    {
                        id: d.id,
                        x,
                        y,
                        visual,
                        inside,
                        seekerScore
                    }
                );
                i++;
            }
            aims.length = i;
            for (const id of history.keys())
                if (!live.has(id)) history.delete(id);
            return aims;
        }
    };
}
