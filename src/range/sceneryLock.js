import { TV_VIEW_RANGE } from './mission.js';
import { Vector2, Vector3, Mesh, InstancedMesh, Raycaster } from 'three';

/** @typedef {import('../scenery/roadTraffic.js').TrafficContact} Contact */
/** @typedef {{name:string,kind:string,position:Vector3,top:number,damage:number,max:number,car?:Contact}} SceneryTarget */
/** @typedef {import('./maverick.js').MissionTarget} MissionTarget */

// Only run the mesh intersection pass on a Lock press. Use the actual
// visible batches so the bracket can pick a roof, wall or other scenery.
/** @param {import('three').Object3D[]} roots @param {Contact[]} traffic
 * @param {import('../scenery/geography.js').Geography} world */
export function createSceneryPicker(roots, traffic, world) {
    const caster = new Raycaster(),
        center = new Vector2(),
        projected = new Vector3();
    /** @param {import('three').PerspectiveCamera} camera @param {Vector3|null} ground
     * @param {MissionTarget|null} mission @returns {MissionTarget|SceneryTarget|null} */
    return (camera, ground, mission) => {
        caster.setFromCamera(center, camera);
        caster.near = camera.near;
        caster.far = Math.min(
            camera.far,
            ground ? camera.position.distanceTo(ground) + 1 : TV_VIEW_RANGE
        );
        const terrain = roots[0].children[0];
        /** @type {import('three').Intersection[]} */
        const hits = [];
        for (const root of roots)
            root.traverseVisible((obj) => {
                if (
                    !(obj instanceof Mesh) ||
                    obj === terrain ||
                    obj.material.visible === false
                )
                    return;
                // Instance forests have thousands of rendered-only details. Their
                // ground point is still selectable without testing every leaf.
                if (obj instanceof InstancedMesh && obj.count > 500) return;
                caster.intersectObject(obj, false, hits);
            });
        const hit = hits.find(
            ({ object, distance }) =>
                !(object instanceof Mesh) ||
                distance <=
                    (object.material.userData?.regionDetailRange?.value ??
                        Infinity)
        );
        const surface = hit?.point ?? ground;
        const depth = hit?.distance ?? caster.far;
        if (
            mission &&
            camera.position.distanceTo(mission.position) <=
                depth + mission.radius
        )
            return mission;
        // A small screen-space allowance makes tiny vehicles selectable.
        let best = 0.075,
            selected;
        for (const car of traffic) {
            if (car.removed || !car.available) continue;
            projected.copy(car.position).project(camera);
            if (Math.abs(projected.z) > 1) continue;
            const score = Math.hypot(projected.x * camera.aspect, projected.y);
            if (
                score < best &&
                camera.position.distanceTo(car.position) <= depth + 5
            ) {
                selected = car;
                best = score;
            }
        }
        if (selected) {
            const car = selected;
            return {
                name: 'Car ' + car.id,
                kind: 'ground',
                car,
                position: car.position,
                top: 0,
                max: 1,
                get damage() {
                    return car.removed || !car.available ? 1 : 0;
                }
            };
        }
        if (
            !surface ||
            surface.x < world.minX ||
            surface.x > world.maxX ||
            surface.z < world.minZ ||
            surface.z > world.maxZ
        )
            return null;
        const kind = hit
            ? 'building'
            : world.obstacle(surface.x, surface.z, surface.y, 0) === 'water'
              ? 'water'
              : 'ground';
        return {
            name: hit
                ? hit.object.name.startsWith('Buildings')
                    ? 'Building'
                    : 'Scenery'
                : kind === 'water'
                  ? 'Water'
                  : 'Ground point',
            kind,
            position: surface.clone(),
            top: 0,
            max: 1,
            damage: 0
        };
    };
}
