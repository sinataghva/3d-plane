import * as THREE from 'three';
import { createAtlas } from '../aircraft/atlas.js';
import { createSimulationClock } from '../flight/simulationClock.js';
import { createAtlasJumpers } from './atlasJumpers.js';
import { createAtlasPilot } from './atlasPilot.js';

/** @param {import('../scenery/geography.js').Geography} world */
export function createAtlasDisplay(world) {
    const { root, blades } = createAtlas();
    const jumpers = createAtlasJumpers(world);
    const clock = createSimulationClock();
    const pilot = createAtlasPilot(world);
    // The model faces +Z. Camera and instruments use the simulator's +X axis.
    const proxy = new THREE.Group();
    const modelAxis = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.PI / 2
    );
    proxy.userData = {
        jet: true,
        chaseDistance: 47,
        chaseReference: [-5.04, 1.1],
        chaseHeight: 14,
        orbitDistance: 51,
        cockpitPosition: [18, 1.65]
    };
    /** @param {number} delta @param {import('../flight/input.js').KeyboardState} [input] */
    function update(delta, input) {
        // Respawn moves the aircraft to a remote circuit. Let the next
        // coverage check verify that destination before another substep.
        let relocated = false;
        clock.update(delta, (step) => {
            if (relocated) return;
            const crashed = pilot.flight.isCrashed;
            pilot.update(step, input);
            relocated = crashed && !pilot.flight.isCrashed;
            jumpers.update(step);
        });
        proxy.userData.chaseDistance = jumpers.chaseDistance;
        const { flight } = pilot;
        root.position.copy(flight.position);
        proxy.position.copy(root.position);
        if (flight.attitude) proxy.quaternion.copy(flight.attitude);
        else
            proxy.rotation.set(
                flight.rollAngle,
                flight.yawAngle,
                flight.pitchAngle,
                'YZX'
            );
        root.quaternion.copy(proxy.quaternion).multiply(modelAxis);
        if (flight.isCrashed) return;
        for (const { mesh, hand } of blades) {
            // Preserve shaft phase through a circuit wrap and through photo pause.
            mesh.rotation.z =
                (mesh.rotation.z + Math.min(delta, 0.25) * hand * 67.7) %
                (Math.PI * 2);
        }
    }
    update(0);
    return {
        root,
        pilot,
        proxy,
        jumpers,
        engines: blades.map(({ mesh }) => mesh),
        update
    };
}
