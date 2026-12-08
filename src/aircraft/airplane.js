import * as THREE from 'three';
export { createRobin as createAirplane } from './robin.js';

/** @param {{airplane:THREE.Object3D, propeller:THREE.Object3D, isCockpit:boolean}} args */
export function updateAirplaneCockpitVisibility({ airplane, isCockpit }) {
    const data = airplane.userData;
    if (data.lastCockpitVisibility === isCockpit) return;
    data.lastCockpitVisibility = isCockpit;
    if (data.glazing) data.glazing.visible = !isCockpit;
    if (data.pilot) data.pilot.visible = !isCockpit;
    if (data.jetParts?.canopy && data.cockpitPosition)
        data.jetParts.canopy.visible = !isCockpit;
    if (isCockpit && data.panelState) data.updatePanel?.(data.panelState);
}

/** @param {{airplane:THREE.Object3D,keyboard:import('../flight/input.js').KeyboardState,
 * planeState:import('../flight/physics.js').PlaneState,delta:number}} args */
export function updateAirplaneControlSurfaces({
    airplane,
    keyboard,
    planeState,
    delta
}) {
    const data = airplane.userData,
        surfaces = data.controlSurfaces;
    if (!surfaces) return;
    const clamp = THREE.MathUtils.clamp;
    const roll = clamp(
        Number(keyboard.arrowRight) -
            Number(keyboard.arrowLeft) +
            keyboard.stickRoll,
        -1,
        1
    );
    const pitch = clamp(
        Number(keyboard.arrowDown) -
            Number(keyboard.arrowUp) +
            keyboard.stickPitch,
        -1,
        1
    );
    const yaw = clamp(
        Number(keyboard.d) - Number(keyboard.a) + (keyboard.stickRudder || 0),
        -1,
        1
    );
    /** @param {THREE.Object3D} surface @param {number} target */
    function deflect(surface, target) {
        surface.rotation.z = THREE.MathUtils.damp(
            surface.rotation.z,
            target,
            14,
            delta
        );
    }
    deflect(surfaces.leftAileron, roll * 0.34);
    deflect(surfaces.rightAileron, -roll * 0.34);
    deflect(surfaces.stabilator, -pitch * 0.25);
    deflect(surfaces.rudder, yaw * 0.38);
    deflect(surfaces.leftFlap, planeState.flapDeployment * 0.68);
    deflect(surfaces.rightFlap, planeState.flapDeployment * 0.68);
    data.panelState = planeState;
    if (data.lastCockpitVisibility) data.updatePanel?.(planeState);
    const blur = THREE.MathUtils.smoothstep(planeState.thrust, 0.15, 0.71);
    if (data.propDisc) {
        data.propDisc.visible = blur > 0.015;
        data.propDisc.material.opacity = 0.105 * blur;
        data.bladeMaterial.opacity = 1 - 0.96 * blur;
    }
}
