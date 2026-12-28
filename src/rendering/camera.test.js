import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createRobin } from '../aircraft/robin.js';
import { createMirage } from '../aircraft/mirage.js';
import { createPhantom } from '../aircraft/phantom.js';
import { createParisJet } from '../aircraft/parisJets.js';
import { updateCamera } from './camera.js';

it('keeps chase and orbit distance stable during straight flight', () => {
    for (const mode of ['chase', 'orbit']) {
        const camera = new THREE.PerspectiveCamera();
        const airplane = new THREE.Object3D();
        camera.position.set(-10, 4, 0);
        const cameraMode = {
            getMode: () => mode,
            isOrbitMode: () => mode === 'orbit',
            setMode() {}
        };
        const controls =
            /** @type {import('three/addons/controls/OrbitControls.js').OrbitControls} */ (
                /** @type {unknown} */ ({
                    target: new THREE.Vector3(),
                    update() {}
                })
            );
        updateCamera({ camera, airplane, cameraMode, controls });
        const initialOffset = camera.position.clone().sub(airplane.position);
        for (let tick = 0; tick < 120; tick++) {
            airplane.position.x += 2;
            updateCamera({
                camera,
                airplane,
                cameraMode,
                controls,
                delta: 1 / 60
            });
        }
        expect(
            camera.position
                .clone()
                .sub(airplane.position)
                .distanceTo(initialOffset)
        ).toBeLessThan(0.00001);
        if (mode === 'orbit') {
            // A zoomed orbit must survive both a long simulation step and
            // a position change between paused renders.
            const zoomed = initialOffset.clone().multiplyScalar(1.5);
            camera.position.copy(airplane.position).add(zoomed);
            for (const delta of [0.8, 0]) {
                airplane.position.x += 400;
                updateCamera({ camera, airplane, cameraMode, controls, delta });
                expect(
                    camera.position.distanceTo(
                        airplane.position.clone().add(zoomed)
                    )
                ).toBeLessThan(0.00001);
            }
        }
    }
});

it('jet chase stays upright while banked and lags a heading change', () => {
    const camera = new THREE.PerspectiveCamera();
    const airplane = new THREE.Object3D();
    airplane.userData.jet = true;
    const mode = {
        getMode: () => 'chase',
        isOrbitMode: () => false,
        setMode() {}
    };
    const controls =
        /** @type {import('three/addons/controls/OrbitControls.js').OrbitControls} */ (
            /** @type {unknown} */ ({
                target: new THREE.Vector3(),
                update() {}
            })
        );
    updateCamera({ camera, airplane, cameraMode: mode, controls });
    const straight = camera.position.clone();
    expect(-straight.x).toBeGreaterThan(23);
    airplane.rotation.set(1.2, 0, 0, 'YZX');
    updateCamera({
        camera,
        airplane,
        cameraMode: mode,
        controls,
        delta: 1 / 60
    });
    expect(camera.up.toArray()).toEqual([0, 1, 0]);
    expect(camera.position.y).toBeCloseTo(straight.y);
    airplane.rotation.set(1.2, Math.PI / 2, 0, 'YZX');
    updateCamera({
        camera,
        airplane,
        cameraMode: mode,
        controls,
        delta: 1 / 60
    });
    expect(camera.position.x).toBeLessThan(-20);
    expect(camera.position.z).toBeGreaterThan(0);
    camera.updateMatrixWorld();
    const projected = airplane.position.clone().project(camera);
    expect((1 - projected.y) / 2).toBeCloseTo(0.65, 8);
    expect(Math.abs(projected.x)).toBeGreaterThan(0); // Keep look-ahead yaw.
    for (let i = 0; i < 180; i++)
        updateCamera({
            camera,
            airplane,
            cameraMode: mode,
            controls,
            delta: 1 / 60
        });
    expect(camera.position.z).toBeCloseTo(-straight.x, 1);
});

it.each([
    { name: 'Robin', make: createRobin, tip: [-0.45, 0.728, 4.31] },
    { name: 'Mirage', make: createMirage, tip: [-4.22, 1.012, 4.565] },
    { name: 'Phantom', make: createPhantom, tip: [-5.4, 1.2, 5.85] },
    {
        name: 'Rafale',
        make: () => createParisJet('rafale'),
        tip: [-5.02, 1.53, 5.419]
    }
])(
    'keeps the $name wingspan and cockpit and orbit framing',
    ({ make, tip, name }) => {
        const camera = new THREE.PerspectiveCamera(75, 16 / 9);
        const { airplane } = make();
        const controls =
            /** @type {import('three/addons/controls/OrbitControls.js').OrbitControls} */ ({
                target: new THREE.Vector3(),
                update() {}
            });
        let mode = 'chase';
        const cameraMode = {
            getMode: () => mode,
            isOrbitMode: () => false,
            setMode() {}
        };
        const widths = [];
        for (const fov of /** @type {const} */ ([60, 75, 65])) {
            if (fov !== 60) airplane.userData.chaseFov = fov;
            mode = 'chase';
            updateCamera({ camera, airplane, controls, cameraMode });
            camera.updateMatrixWorld();
            expect(camera.fov).toBe(fov);
            expect(
                (1 - airplane.position.clone().project(camera).y) / 2
            ).toBeCloseTo(0.65, 8);
            const wing = new THREE.Vector3(...tip);
            widths.push(Math.abs(wing.project(camera).x * 1920));
            mode = 'cockpit';
            updateCamera({ camera, airplane, controls, cameraMode });
            expect(camera.fov).toBe(68);
            mode = 'orbit';
            updateCamera({ camera, airplane, controls, cameraMode });
            expect(camera.fov).toBe(75);
        }
        if (name === 'Rafale') expect(widths[0]).toBeCloseTo(399.4, 1);
        expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.1);
    }
);

it('holds the chase height during formation changes and climbs far from origin', () => {
    const camera = new THREE.PerspectiveCamera(60, 9 / 16);
    const airplane = new THREE.Object3D();
    const cameraMode = {
        getMode: () => 'chase',
        isOrbitMode: () => false,
        setMode() {}
    };
    const controls =
        /** @type {import('three/addons/controls/OrbitControls.js').OrbitControls} */ ({});
    airplane.position.set(312000, 2400, -235000);
    for (const pitch of [0, 0.4, Math.PI / 2, -0.5]) {
        airplane.rotation.set(0.8, 1.1 + pitch, pitch, 'YZX');
        airplane.position.x += 3;
        airplane.userData.chaseDistance = 100 + 50 * Math.abs(pitch);
        airplane.userData.chaseHeight = 8;
        airplane.userData.chaseReference = [-52, 0];
        updateCamera({ camera, airplane, controls, cameraMode, delta: 1 / 60 });
        camera.updateMatrixWorld();
        const projected = airplane.position.clone().project(camera);
        expect((1 - projected.y) / 2).toBeCloseTo(0.65, 8);
    }
});
