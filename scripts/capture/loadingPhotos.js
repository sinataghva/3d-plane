import { Vector3 } from 'three';

/** Stage the loading captures independently of the menu and flight cameras.
 * @param {string} name
 * @param {import('three').PerspectiveCamera} camera
 * @param {import('three').Object3D} airplane
 * @param {import('../../src/flight/physics.js').PlaneState} planeState
 */
export function frameLoadingPhoto(name, camera, airplane, planeState) {
    if (name === 'phantom-azadi') {
        // Put the Phantom above the arch, inside the portrait crop.
        airplane.rotateX(0.58);
        const depth = 32;
        const height = 2 * depth * Math.tan((camera.fov * Math.PI) / 360);
        airplane.position.copy(
            camera.localToWorld(
                new Vector3(
                    -0.04 * height * camera.aspect,
                    0.145 * height,
                    -depth
                )
            )
        );
        return;
    }
    // Offset from the jet in metres, followed by horizontal field in metres.
    /** @type {Record<string, number[]>} */
    const views = {
        'mirage-countryside': [22, 13, 31, 73],
        'mirage-afterburner': [-30, 6, 12, 57],
        'mirage-evening': [-35, -2, -21, 77],
        'phantom-mountains': [22, 6, 38, 70]
    };
    if (!Object.hasOwn(views, name))
        throw new Error(`Unknown loading photo ${name}`);
    const [x, y, z, width] = views[name];
    const offset = new Vector3(x, y, z);
    if (name === 'mirage-afterburner')
        offset.applyQuaternion(airplane.quaternion);
    if (name === 'phantom-mountains' || name === 'mirage-evening')
        planeState.afterburner = true;
    const target = airplane.position.clone();
    target.y += 1;
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.fov =
        (360 / Math.PI) *
        Math.atan(width / (2 * camera.aspect * offset.length()));
    // The slideshow crops at 45% horizontally and has captions at the bottom.
    camera.setViewOffset(1600, 900, 60, 45, 1600, 900);
}
