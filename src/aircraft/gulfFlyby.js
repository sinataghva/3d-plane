import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { focalPixels } from '../scenery/projectedDetail.js';
import { disposeModel } from './modelResources.js';
import { gulfFade } from './gulfFade.js';

const duration = 20;
const length = 3.5;

/** Private, seekable shot. Keep both small models resident for scrubbing.
 * @param {T.Scene} scene @param {T.PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas
 * @param {Pick<import('../flight/physics.js').PlaneState,'position'|'yawAngle'>} plane */
export async function createGulfFlyby(scene, camera, canvas, plane) {
    const base = import.meta.env.BASE_URL + 'aircraft/provence/shahed/';
    const root = new T.Group();
    root.name = 'Shahed-136 · flight study';
    root.rotation.y = plane.yawAngle;
    const origin = new T.Vector3().copy(plane.position);
    origin.y += 52;
    const forward = new T.Vector3(1, 0, 0).applyQuaternion(root.quaternion);
    const change = { value: 0 };

    /** @param {boolean} far */
    async function read(far) {
        const { scene: rig } = await loadModel(
            base + (far ? 'compact' : 'full') + '.glb'
        );
        root.add(rig);
        const rotor = rig.getObjectByProperty('name', 'Propeller');
        if (rotor?.userData.joint !== 'propeller')
            throw Error('Missing Shahed propeller');
        let triangles = 0;
        rig.traverse((part) => {
            if (!(part instanceof T.Mesh)) return;
            gulfFade(part.material, scene.userData.gpu, far, change);
            part.receiveShadow = true;
            const geometry = part.geometry;
            triangles +=
                (geometry.index ?? geometry.attributes.position).count / 3;
        });
        return { rig, rotor, triangles };
    }
    const levels = await Promise.allSettled([read(true), read(false)]);
    const [far, near] = levels.map((level) => {
        if (level.status === 'fulfilled') return level.value;
        disposeModel(root);
        throw level.reason;
    });
    scene.add(root);
    let seconds = 0,
        playing = true,
        range = 0,
        pixels = 0;
    let disposed = false;

    // The camera catches up, sweeps from the nose over the wing and drops
    // behind. The aircraft flies straight throughout. Recompute the closest
    // framing on rotation so portrait views retain both wingtips.
    function pose() {
        const t = seconds - duration / 2;
        root.position.copy(origin).addScaledVector(forward, t * 46);
        const focal = focalPixels(camera, canvas);
        const short = Math.max(1, Math.min(canvas.width, canvas.height));
        range = Math.max(3.2, (4.7 * focal) / short) + 355 * (t / 10) ** 4;
        const bearing = Math.PI / 2 + Math.atan(t * 0.55);
        const elevation = 0.09 + 0.72 * Math.exp(-0.2 * t * t);
        const horizontal = range * Math.cos(elevation);
        camera.position
            .set(
                Math.cos(bearing) * horizontal,
                Math.sin(elevation) * range,
                -Math.sin(bearing) * horizontal
            )
            .applyQuaternion(root.quaternion)
            .add(root.position);
        camera.up.set(0, 1, 0);
        camera.lookAt(root.position);
        camera.updateMatrixWorld();

        pixels = (length * focal) / range;
        change.value = T.MathUtils.smoothstep(pixels, 44, 80);
        far.rig.visible = change.value < 1;
        near.rig.visible = change.value > 0;
        // Slowed for inspection. Keep both hubs in phase, even on a seek.
        const angle = 2 * Math.PI * ((seconds * 3.25) % 1);
        far.rotor.rotation.x = near.rotor.rotation.x = angle;
    }
    pose();
    return {
        /** @param {number} dt */
        update(dt) {
            if (disposed) return;
            if (playing) seconds = (seconds + dt) % duration;
            pose();
        },
        /** @param {number} time */
        seek(time) {
            if (disposed || !Number.isFinite(time)) return;
            seconds = T.MathUtils.clamp(time, 0, duration);
            pose();
        },
        /** @param {boolean} value */
        play(value) {
            playing = value;
        },
        stats: () => ({
            seconds,
            duration,
            playing,
            range,
            pixels,
            detail:
                change.value === 0
                    ? 'compact'
                    : change.value === 1
                      ? 'full'
                      : 'blend',
            blend: change.value,
            propeller: near.rotor.rotation.x,
            triangles:
                (far.rig.visible ? far.triangles : 0) +
                (near.rig.visible ? near.triangles : 0)
        }),
        dispose() {
            if (disposed) return;
            disposed = true;
            root.removeFromParent();
            disposeModel(root);
        }
    };
}
