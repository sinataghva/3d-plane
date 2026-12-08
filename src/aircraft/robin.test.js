import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { createAirplane, updateAirplaneControlSurfaces } from './airplane.js';
import { createInputController } from '../flight/input.js';
import { createPlaneState } from '../flight/physics.js';

test('Robin trailing edges follow keyboard and analog controls at the physical hinges', () => {
    const { airplane } = createAirplane();
    const keyboard = createInputController().state,
        planeState = createPlaneState();
    const surfaces = airplane.userData.controlSurfaces;
    // The local negative X direction is behind each hinge on both wings.
    const tip = new Vector3(-0.2, 0, 0);
    const at = (/** @type {string} */ name) =>
        surfaces[name].localToWorld(tip.clone());
    const names = Object.keys(surfaces);
    const neutral = Object.fromEntries(names.map((name) => [name, at(name)]));
    function move() {
        updateAirplaneControlSurfaces({
            airplane,
            keyboard,
            planeState,
            delta: 1
        });
    }
    Object.assign(keyboard, { arrowRight: true, arrowDown: true, d: true });
    planeState.flapDeployment = 1;
    move();
    expect(at('rightAileron').y).toBeGreaterThan(neutral.rightAileron.y);
    expect(at('leftAileron').y).toBeLessThan(neutral.leftAileron.y);
    expect(at('stabilator').y).toBeGreaterThan(neutral.stabilator.y);
    for (const which of ['leftFlap', 'rightFlap'])
        expect(at(which).y).toBeLessThan(neutral[which].y);
    expect(at('rudder').z).toBeGreaterThan(neutral.rudder.z);
    Object.assign(keyboard, {
        arrowRight: false,
        arrowDown: false,
        d: false,
        stickRoll: -0.4,
        stickPitch: -0.3,
        stickRudder: -0.5
    });
    planeState.flapDeployment = 0;
    move();
    expect(at('rightAileron').y).toBeLessThan(neutral.rightAileron.y);
    expect(at('leftAileron').y).toBeGreaterThan(neutral.leftAileron.y);
    expect(at('stabilator').y).toBeLessThan(neutral.stabilator.y);
    expect(surfaces.rudder.rotation.z).toBeCloseTo(-0.19);
    Object.assign(keyboard, { stickRoll: 0, stickPitch: 0, stickRudder: 0 });
    move();
    for (const name of names)
        expect(surfaces[name].rotation.z).toBeCloseTo(0, 5);
});
