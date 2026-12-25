import { test, expect } from 'vitest';
import { Vector3 } from 'three';
import { createRobin } from '../aircraft/robin.js';
import { createPhantom } from '../aircraft/phantom.js';
import { createMirage } from '../aircraft/mirage.js';
import { createParisJet } from '../aircraft/parisJets.js';
import { createInputController } from './input.js';
import { jetSettings } from './jetPhysics.js';
import { getGeography, setGeography } from '../scenery/geography.js';
import {
    createPlanePhysics,
    createPlaneState,
    syncPlaneMesh,
    updatePlanePhysics
} from './physics.js';

test('Mirage follows the local runway slope without an airport identifier', () => {
    const previous = getGeography();
    const model = createMirage();
    const planeState = createPlaneState('mirage');
    planeState.yawAngle = 0;
    const original = { ...planeState.position };
    try {
        setGeography({ data: {}, height: (x) => 0.02 * x });
        syncPlaneMesh({ ...model, planeState });
        expect(model.airplane.rotation.z).toBeCloseTo(Math.atan(0.02), 8);
        expect(planeState.position).toEqual(original);
        planeState.isAirborne = true;
        syncPlaneMesh({ ...model, planeState });
        expect(model.airplane.rotation.z).toBeCloseTo(0, 8);
    } finally {
        setGeography(previous);
    }
});

test.each([
    ['cessna', createRobin, -0.16],
    ['mirage', createMirage, -1.8],
    ['phantom', createPhantom, -1.5],
    ['rafale', () => createParisJet('rafale'), -1.8]
])(
    '%s stays on its wheels through taxi, rotation and an aborted takeoff',
    (aircraft, build, mainX) => {
        const planeState = createPlaneState(aircraft);
        const planePhysics = createPlanePhysics();
        const keyboard = createInputController(aircraft).state;
        const takeoff =
            aircraft === 'cessna'
                ? planePhysics.minTakeoffSpeed
                : jetSettings(aircraft).minTakeoffSpeed;
        const model = build();
        function hold(fraction, pitch, frames = 60) {
            keyboard.stickPitch = pitch;
            for (let i = 0; i < frames; i++) {
                planeState.speed = takeoff * fraction;
                updatePlanePhysics({
                    planeState,
                    planePhysics,
                    keyboard,
                    delta: 1 / 60
                });
            }
            syncPlaneMesh({ ...model, planeState });
        }
        hold(0.55, 1, 180);
        expect(planeState.pitchAngle).toBe(0);
        hold(0.96, -1);
        expect(planeState.pitchAngle).toBe(0);
        hold(0.96, 1);
        expect(planeState.isAirborne).toBe(false);
        expect(planeState.pitchAngle).toBeGreaterThan(0);
        expect(planeState.pitchAngle).toBeLessThanOrEqual(0.12);
        const main = new Vector3(mainX, -0.5, 0);
        expect(model.airplane.localToWorld(main).y).toBeCloseTo(0, 4);
        if (aircraft === 'phantom') {
            planeState.bombs = { remaining: 24 };
            syncPlaneMesh({ ...model, planeState });
            const rearFin = new Vector3(-3.642, -0.465, 0);
            expect(model.airplane.localToWorld(rearFin).y).toBeGreaterThan(0);
        }
        hold(0.35, 1, 1);
        expect(planeState.pitchAngle).toBe(0);
        hold(1.05, 1, 30);
        expect(planeState.isAirborne).toBe(true);
        expect(planeState.isCrashed).toBe(false);
    }
);
