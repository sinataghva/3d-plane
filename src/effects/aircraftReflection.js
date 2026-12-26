import { reflectionIntervalScale, shoreReflection } from './shoreReflection.js';
import * as THREE from 'three';

// Draw only the aircraft from below into a small transparent texture. A
// separate layer excludes the water itself and avoids redrawing scenery.
const REFLECTION_LAYER = 26;

/** @param {THREE.Scene} scene @param {THREE.WebGLRenderer} renderer
 * @param {THREE.PerspectiveCamera} camera @param {THREE.Object3D} aircraft
 * @param {import('../scenery/geography.js').Geography} world */
export function aircraftReflection(scene, renderer, camera, aircraft, world) {
    const shore = shoreReflection(scene, renderer, camera, aircraft, world);
    const target = new THREE.WebGLRenderTarget(128, 128);
    const eye = new THREE.PerspectiveCamera(45, 1, 0.25, 1000);
    eye.layers.set(REFLECTION_LAYER);
    const fill = new THREE.HemisphereLight(0xfff9f0, 0xacc5d5, 2.4);
    fill.layers.set(REFLECTION_LAYER);
    scene.add(fill);
    const clear = new THREE.Color();
    const view = new THREE.Matrix4();
    const plane = new THREE.Vector3();
    const hit = new THREE.Vector3();
    const sky = scene.getObjectByName('World sky');
    const uniforms = {
        shore: shore.uniforms,
        map: target.texture,
        projection: { value: view },
        strength: { value: 0 },
        sky: sky instanceof THREE.Mesh ? sky.material.uniforms : null
    };
    let previous = -Infinity;
    const pose = new THREE.Quaternion();
    const direction = new THREE.Vector3(),
        priorDirection = new THREE.Vector3();
    function update() {
        shore.update();
        uniforms.strength.value = 0;
        if (!aircraft.visible) return;
        aircraft.getWorldPosition(plane);
        const cameraHeight = camera.position.y;
        let level = world.height(plane.x, plane.z);
        if (plane.y - level > 200 || cameraHeight - level > 360) return;
        // Intersect the eye-to-mirrored-aircraft ray with the local water.
        // Look up the surface at this intersection, not at the pilot.
        for (let i = 0; i < 2; i++) {
            const along =
                (cameraHeight - level) /
                Math.max(0.1, cameraHeight + plane.y - 2 * level);
            hit.lerpVectors(camera.position, plane, along);
            level = world.height(hit.x, hit.z);
        }
        hit.y = level;
        if (cameraHeight <= level || plane.y <= level) return;
        const altitude = plane.y - level;
        const z = hit.z,
            x = hit.x;
        const water = (/** @type {number} */ dx, /** @type {number} */ dz) =>
            world.obstacle(x + dx, z + dz, level - 0.5) === 'water';
        if (
            !water(0, 0) &&
            !water(7, 0) &&
            !water(-7, 0) &&
            !water(0, 7) &&
            !water(0, -7)
        )
            return;
        camera.updateMatrixWorld();
        const point = hit.project(camera);
        if (
            point.z > 1 ||
            point.z < -1 ||
            Math.abs(point.x) > 1.65 ||
            Math.abs(point.y) > 1.65
        )
            return;
        eye.position.copy(camera.position);
        eye.position.y = 2 * level - cameraHeight;
        const distance = plane.distanceTo(eye.position);
        const strength =
            (1 - THREE.MathUtils.smoothstep(altitude, 65, 190)) *
            (1 - THREE.MathUtils.smoothstep(distance, 200, 480));
        if (!strength) return;
        direction.subVectors(plane, eye.position).normalize();
        eye.up.set(0, 1, 0);
        if (Math.abs(direction.y) > 0.98) eye.up.set(0, 0, 1);
        eye.lookAt(plane);
        eye.fov = THREE.MathUtils.radToDeg(2 * Math.atan(13 / distance));
        eye.updateProjectionMatrix();
        eye.updateMatrixWorld();
        view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
        uniforms.strength.value = strength;
        // Reproject on every frame. Reuse the soft image between small pose
        // changes, including while flying straight across a lake.
        const now = performance.now();
        if (
            now - previous < 65 * reflectionIntervalScale(scene) &&
            pose.angleTo(aircraft.quaternion) < 0.04 &&
            direction.dot(priorDirection) > 0.9995
        )
            return;
        previous = now;
        pose.copy(aircraft.quaternion);
        priorDirection.copy(direction);
        drawAircraft();
    }

    function drawAircraft() {
        aircraft.traverse((o) => o.layers.enable(REFLECTION_LAYER));
        const active = renderer.getRenderTarget(),
            alpha = renderer.getClearAlpha();
        renderer.getClearColor(clear);
        try {
            renderer.setRenderTarget(target);
            renderer.setClearColor(0, 0);
            renderer.render(scene, eye);
        } finally {
            renderer.setRenderTarget(active);
            renderer.setClearColor(clear, alpha);
        }
    }
    return {
        uniforms,
        // Allocate the target before the first water material samples it.
        // Safari can otherwise retain the placeholder texture on later passes.
        prepare() {
            shore.prepare();
            aircraft.getWorldPosition(plane);
            eye.position.copy(plane);
            eye.position.y -= 24;
            eye.position.z += 24;
            eye.lookAt(plane);
            eye.updateMatrixWorld();
            drawAircraft();
        },
        update,
        dispose() {
            aircraft.traverse((o) => o.layers.disable(REFLECTION_LAYER));
            scene.remove(fill);
            shore.dispose();
            target.dispose();
        }
    };
}
