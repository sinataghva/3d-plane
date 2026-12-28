import { Matrix4, Vector3 } from 'three';

/** @typedef {CanvasRenderingContext2D} Pen */

/** Draw a single cue on the existing HUD texture. The bezel leaves less
 * space above the sight and the bottom row is reserved for the legend.
 * @param {Pen} c @param {number} x @param {number} y @param {boolean} locked */
function marker(c, x, y, locked) {
    const edge = Math.max(Math.abs(x) / 78, -y / 62, y / 41);
    if (edge > 1) {
        c.translate(x / edge, y / edge);
        c.rotate(Math.atan2(y, x));
        c.moveTo(-9, -9);
        c.lineTo(4, 0);
        c.lineTo(-9, 9);
        c.moveTo(2, 0);
        c.lineTo(-18, 0);
    } else {
        const r = locked ? 17 : 15;
        if (!locked) c.setLineDash([14, 7]);
        c.moveTo(x, y - r);
        c.lineTo(x + r, y);
        c.lineTo(x, y + r);
        c.lineTo(x - r, y);
        c.closePath();
    }
}

/** @param {import('./types').Game} state */
export function sightTarget(state) {
    if (state.status !== 'running' || state.lock === 'seeking') return;
    if (state.lock === 'locked') return state.targetId;
    // The squadron shares shot state, but ENG belongs to this pilot only.
    for (let i = state.shots.length - 1; i >= 0; --i) {
        const shot = state.shots[i];
        if (shot.shooter === 'P6' || shot.shooter === undefined)
            return shot.targetId;
    }
}

/** @param {import('./types').Tactical} picture
 * @param {import('three').PerspectiveCamera} camera
 * @param {MediaQueryList} motion */
export function createSight(picture, camera, motion) {
    const inverse = new Matrix4(),
        eye = new Vector3(),
        ray = new Vector3();
    /** @param {Pen} c @param {import('three').Mesh} mesh */
    return function draw(c, mesh) {
        const { state, aims } = picture;
        if (state.status !== 'running') return;
        const seeking = state.lock === 'seeking';
        const locked = state.lock === 'locked';
        const id = sightTarget(state);
        if (!seeking && id == null) return;
        let label = 'SEARCH';
        c.beginPath();
        c.save();
        if (seeking) {
            if (!motion.matches)
                c.globalAlpha =
                    0.72 + 0.28 * Math.cos(state.time * Math.PI * 4);
            c.arc(0, 0, 46, 0, 2 * Math.PI);
        } else {
            const target = state.drones.find((d) => d.id === id);
            const aim = aims.find((a) => a.id === id);
            if (!target || !aim) {
                c.restore();
                return;
            }
            label = locked
                ? 'LOCK ' + (aim.distance / 1000).toFixed(1) + ' KM'
                : 'ENG';
            // Intersect the eye-to-contact ray with the actual sight plane.
            // Its tile has a 2% UV inset on each side (scripts/cockpits/build.py).
            mesh.updateWorldMatrix(true, false);
            inverse.copy(mesh.matrixWorld).invert();
            eye.copy(camera.position).applyMatrix4(inverse);
            ray.copy(target).applyMatrix4(inverse).sub(eye);
            const geometry = mesh.geometry;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const bounds = geometry.boundingBox;
            if (bounds && ray.z < 0) {
                const { min, max } = bounds;
                ray.multiplyScalar((min.z - eye.z) / ray.z).add(eye);
                const span = 208 * 0.96;
                marker(
                    c,
                    ((ray.x - min.x) / (max.x - min.x) - 0.5) * span,
                    (0.5 - (ray.y - min.y) / (max.y - min.y)) * span,
                    locked
                );
            }
        }
        c.lineJoin = c.lineCap = 'round';
        c.strokeStyle = '#06351feb';
        c.lineWidth = 7;
        c.stroke();
        c.strokeStyle = '#9dff88';
        c.lineWidth = seeking ? 2.8 : 3.5;
        c.stroke();
        c.restore();
        c.font = 'bold 24px monospace';
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        c.strokeStyle = '#0a3824';
        c.lineWidth = 4;
        c.strokeText(label, 0, 70, 160);
        c.fillStyle = '#a1ff90';
        c.fillText(label, 0, 70, 160);
    };
}
