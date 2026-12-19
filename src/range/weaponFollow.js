import { MathUtils, Vector3 } from 'three';

export const IMPACT_HOLD = 1.5;

// Both chase views orbit the moving store, then widen to show the impact.
// Keep orbit input independent of the aircraft and the full-screen TV.
export function createFollowView() {
    const look = new Vector3();
    let azimuth = 0,
        elevation = 0;
    return {
        reset() {
            azimuth = elevation = 0;
        },
        /** @param {number} x @param {number} y */
        orbit(x, y) {
            azimuth += x;
            elevation = MathUtils.clamp(elevation + y, -0.65, 1.15);
        },
        /** @param {import('three').PerspectiveCamera} camera
         * @param {Vector3} center @param {Vector3} dir @param {number} remaining */
        aim(camera, center, dir, remaining, bomb = false) {
            const pull = 1 - MathUtils.smoothstep(remaining, 0, 0.8);
            // A side offset keeps the short bomb silhouette visible as it
            // falls almost vertically, and clears the wing on release.
            const yaw = Math.atan2(dir.z, dir.x) + azimuth + (bomb ? 0.65 : 0);
            const pitch = MathUtils.clamp(
                Math.asin(-dir.y) + 0.19 + elevation,
                0.055 + pull * 0.16,
                bomb ? 1.18 : 1.46
            );
            const distance = bomb ? 7 + 75 * pull : 11 + 52 * pull;
            camera.position
                .set(
                    -Math.cos(yaw) * Math.cos(pitch),
                    Math.sin(pitch),
                    -Math.sin(yaw) * Math.cos(pitch)
                )
                .multiplyScalar(distance)
                .add(center);
            camera.up.set(0, 1, 0);
            camera.lookAt(
                look
                    .copy(center)
                    .addScaledVector(dir, (1 - pull) * (bomb ? 1.4 : 4))
            );
            camera.fov = 51;
            camera.updateProjectionMatrix();
            camera.userData.flightMode = 'follow';
        }
    };
}

/** @param {(x:number,z:number)=>number} height */
export function createBombFollow(height) {
    const view = createFollowView();
    const direction = new Vector3();
    /** @type {import('../flight/bombs.js').Bomb|null} */
    let last = null;
    let impactAge = 0;
    let landed = false;
    function center() {
        if (!last || impactAge >= IMPACT_HOLD) return null;
        return last.impact ?? last.position;
    }
    return {
        orbit: view.orbit,
        get followPosition() {
            return center();
        },
        get canFollow() {
            return center() !== null;
        },
        get flying() {
            return !!last && !last.impact;
        },
        reset() {
            last = null;
            impactAge = 0;
            landed = false;
            view.reset();
        },
        /** @param {import('../flight/bombs.js').Bomb|null} bomb @param {number} dt */
        step(bomb, dt) {
            const released = bomb !== null && bomb !== last;
            if (released) view.reset();
            // The first step with a contact ends at impact. Count the
            // hold from there, including a release and hit in one step.
            impactAge = landed && bomb === last ? impactAge + dt : 0;
            landed = !!bomb?.impact;
            last = bomb;
            return released;
        },
        /** @param {import('three').PerspectiveCamera} camera */
        follow(camera) {
            const p = center();
            if (!last || !p) return false;
            direction.copy(last.velocity).normalize();
            // The clearance only affects framing. The simulation supplies
            // the actual contact point, including roofs, slopes and water.
            const remaining = last.impact
                ? 0
                : (p.y - height(p.x, p.z)) / Math.max(10, -last.velocity.y);
            view.aim(camera, p, direction, remaining, true);
            return true;
        }
    };
}
