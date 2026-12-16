import * as THREE from 'three';

/** Frame the game's aircraft and live trail geometry for the selector and
 * the loading photographs. Only deterministic visual fixtures call this.
 * @param {string} view @param {THREE.PerspectiveCamera} camera
 * @param {THREE.Object3D} rafale @param {ReturnType<import('../display/goldenCrownDisplay.js').createGoldenCrownDisplay>} display */
export function frameParisShow(view, camera, rafale, display) {
    display.paused = true;
    display.seek(view === 'card' ? 14 : 18.6);
    const lead = display.jets[0].jet;
    const rotation = lead.getWorldQuaternion(new THREE.Quaternion());
    if (view === 'paris-patrouille') {
        const centre = new THREE.Vector3();
        display.jets.forEach((_, i) => centre.add(display.target(i)));
        centre.divideScalar(display.jets.length);
        const heading = new THREE.Vector3(1, 0, 0)
            .applyQuaternion(rotation)
            .setY(0)
            .normalize();
        camera.position.copy(centre).addScaledVector(heading, 700);
        camera.position.y -= 135;
        camera.fov = 29;
        camera.updateProjectionMatrix();
        camera.lookAt(centre);
        camera.updateMatrixWorld(true);
        rafale.visible = false;
        return;
    }
    // The selector photograph has its own framing, independent of chase FOV.
    camera.fov = 75;
    camera.updateProjectionMatrix();
    const centre = display
        .target()
        .add(new THREE.Vector3(-40, 0, 0).applyQuaternion(rotation));
    const offset = new THREE.Vector3(102, 59, 96).applyQuaternion(rotation);
    offset.y = 16;
    camera.position.copy(centre).add(offset);
    camera.lookAt(centre);
    camera.updateMatrixWorld(true);
    rafale.visible = true;
    rafale.quaternion.copy(rotation);
    rafale.rotateX(0.18);
    rafale.rotateY(0.22);
    rafale.position.copy(
        camera.localToWorld(new THREE.Vector3(-2.8, -2.35, -13.5))
    );
}
