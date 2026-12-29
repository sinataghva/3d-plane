import { readFileSync } from 'node:fs';
import { Vector3, Quaternion, Euler } from 'three';
import { expect, it } from 'vitest';
import { createLaunchAircraft } from '../aircraft/launch.js';
import { createPlaneState, syncPlaneMesh } from '../flight/physics.js';
import { createGame } from './game.js';

it('releases all eight stores along the mounted rails of a moving, banked Rafale', () => {
    const stations = JSON.parse(
        readFileSync('public/aircraft/provence/mica/stations.json', 'utf8')
    );
    const rig = createLaunchAircraft('rafale');
    const plane = createPlaneState('rafale');
    Object.assign(plane, {
        position: { x: -170000, y: 1500, z: 165000 },
        yawAngle: 1.2,
        pitchAngle: 0.11,
        rollAngle: -0.49,
        gearDown: false,
        isAirborne: true
    });
    plane.attitude = new Quaternion().setFromEuler(
        new Euler(plane.rollAngle, plane.yawAngle, plane.pitchAngle, 'YZX')
    );
    const world = {
        minX: -210000,
        maxX: 210000,
        minZ: -190000,
        maxZ: 190000,
        height: () => 0
    };
    const { state, step } = createGame({
        mode: 'rack',
        world,
        plane,
        stations,
        seed: 42
    });
    const travel = new Vector3(3.2, 0.07, -8.2);
    function tick(aims = [], press = false) {
        plane.position = new Vector3().copy(plane.position).add(travel);
        syncPlaneMesh({ ...rig, planeState: plane });
        step(1 / 60, aims, press);
    }
    tick();
    const ids = state.drones.map((d) => d.id);
    for (const [index, station] of stations.entries()) {
        const aims = [
            {
                id: ids[index],
                inside: true,
                distance: 2500,
                azimuth: 0,
                elevation: 0
            }
        ];
        for (let i = 0; i < 27; i++) tick(aims, i === 0);
        tick(aims, true);
        const shot = state.shots.at(-1);
        expect(shot.station).toBe(index);
        for (let frame = 0; frame <= 6; frame++) {
            if (frame) tick();
            const local = rig.airplane.worldToLocal(new Vector3().copy(shot));
            expect(local.x).toBeCloseTo(station.x + 1.5 * (frame / 6) ** 2, 7);
            expect(local.y).toBeCloseTo(station.y, 7);
            expect(local.z).toBeCloseTo(station.z, 7);
            expect(shot.roll).toBe(plane.rollAngle);
        }
    }
});
