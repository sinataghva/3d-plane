import { Vector3 } from 'three';

/** Stage the loading captures independently of the menu and flight cameras.
 * @param {string} name
 * @param {import('three').PerspectiveCamera} camera
 * @param {import('three').Object3D} airplane
 * @param {import('../../src/flight/physics.js').PlaneState} planeState
 */
export function frameLoadingPhoto(name, camera, airplane, planeState) {
    if (
        name.startsWith('rafale-eiffel') ||
        name.startsWith('phantom-stadium')
    ) {
        const portrait = name.endsWith('-portrait');
        const paris = name.startsWith('rafale-eiffel');
        if (paris) {
            camera.rotateY(portrait ? -0.108 : -0.28);
            camera.rotateX(0.048);
            camera.fov = 45;
        } else {
            // Recover the centre from the landmark fixture's 275 m stadium view.
            const centre = camera.position
                .clone()
                .sub(new Vector3(0.7, 0.65, 1).multiplyScalar(275));
            camera.position.copy(centre).add(new Vector3(-142, 90, 64));
            camera.lookAt(centre.add(new Vector3(-37.35, 52.5, -128.3)));
            camera.rotateY(portrait ? -0.222 : -0.19);
            camera.rotateX(portrait ? -0.094 : -0.116);
            camera.near = 2;
            camera.lookAt(
                camera.getWorldDirection(centre).add(camera.position)
            );
            camera.fov = portrait ? 62 : 58;
        }
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        // Position the aircraft in the clear area above the destination cards.
        const depth = portrait ? (paris ? 36.72 : 39) : 24;
        const height = 2 * depth * Math.tan((camera.fov * Math.PI) / 360);
        const x = paris ? (portrait ? 0.023 : 0.06) : portrait ? 0.12 : 0.17;
        const y = paris ? 0.09 : portrait ? 0.055 : 0.05;
        airplane.position.copy(
            camera.localToWorld(
                new Vector3(x * height * camera.aspect, y * height, -depth)
            )
        );
        airplane.quaternion.copy(camera.quaternion);
        airplane.rotateZ(paris ? -0.11 : -0.07);
        airplane.rotateX(paris ? 0.71 : 0.33);
        airplane.rotateY(paris ? -2.63 : 2.7);
        airplane.visible = true;
        planeState.gearDown = false;
        planeState.gearExtension = 0;
        return;
    }
    if (name === 'robin-card') {
        const palace = airplane.position
            .clone()
            .add(new Vector3(80, -96, -100));
        camera.position.copy(palace).add(new Vector3(-300, 83, 80));
        camera.lookAt(palace);
        camera.fov = 49;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        const depth = 10.8;
        const height = 2 * depth * Math.tan((camera.fov * Math.PI) / 360);
        airplane.position.copy(
            camera.localToWorld(
                new Vector3(
                    0.06 * height * camera.aspect,
                    0.09 * height,
                    -depth
                )
            )
        );
        airplane.quaternion.copy(camera.quaternion);
        airplane.rotateZ(0.06);
        airplane.rotateX(0.57);
        airplane.rotateY(-0.65);
        return;
    }
    if (name === 'rafale-display-portrait') {
        // Leave the formation at its original scale and move the Rafale into frame.
        airplane.position.copy(camera.localToWorld(new Vector3(0, -2.35, -27)));
        return;
    }
    if (name === 'athos-portrait') {
        camera.fov = 77;
        camera.updateProjectionMatrix();
        return;
    }
    if (name === 'robin-evening' || name === 'robin-evening-portrait') {
        const target = airplane.position.clone();
        target.y += 0.5;
        camera.position
            .copy(target)
            .add(
                new Vector3(-8.2, 2.4, 8)
                    .multiplyScalar(name === 'robin-evening' ? 1 : 2.65)
                    .applyQuaternion(airplane.quaternion)
            );
        camera.lookAt(target);
        camera.fov = 38;
        camera.updateProjectionMatrix();
        return;
    }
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
        'mirage-card': [-35, 4, -21, 43],
        'mirage-countryside': [-18, 9, 30, 38],
        'mirage-countryside-portrait': [-18, 9, 30, 17],
        'mirage-afterburner': [-30, 6, 12, 57],
        'mirage-evening': [-35, -2, -21, 77],
        'phantom-mountains': [22, 6, 38, 53],
        'phantom-mountains-portrait': [22, 6, 38, 25],
        seine: [27, 7, 3, 60],
        'seine-portrait': [27, 7, 3, 25]
    };
    if (!Object.hasOwn(views, name))
        throw new Error(`Unknown loading photo ${name}`);
    const [x, y, z, width] = views[name];
    const offset = new Vector3(x, y, z);
    if (name.startsWith('mirage-countryside')) {
        // Fly just inside the upper edge of the scattered layer.
        airplane.position.y = 1090;
        airplane.rotateX(-0.5);
    }
    if (name.startsWith('phantom-mountains')) airplane.rotateX(0.35);
    if (name === 'seine' || name === 'seine-portrait') airplane.rotateX(0.22);
    if (name === 'mirage-afterburner')
        offset.applyQuaternion(airplane.quaternion);
    if (
        name.startsWith('phantom-mountains') ||
        name === 'mirage-evening' ||
        name === 'mirage-card'
    )
        planeState.afterburner = true;
    const target = airplane.position.clone();
    target.y += 1;
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.fov =
        (360 / Math.PI) *
        Math.atan(width / (2 * camera.aspect * offset.length()));
    // The slideshow crops at 45% horizontally and has captions at the bottom.
    if (name.endsWith('-portrait'))
        camera.setViewOffset(900, 1600, 0, 90, 900, 1600);
    else camera.setViewOffset(1600, 900, 60, 45, 1600, 900);
}
