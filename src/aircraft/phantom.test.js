import { test, expect } from 'vitest';
import * as THREE from 'three';
import { createPhantom, updatePhantom } from './phantom.js';
import { aircraftCapabilities, isJet } from './capabilities.js';
import { createPlaneState } from '../flight/physics.js';
import { createInputController } from '../flight/input.js';
import { createMachineGun } from '../effects/machineGun.js';
import { updateAirplaneCockpitVisibility } from './airplane.js';

test('Phantom is a bomb-equipped jet, never a gun-equipped aircraft', () => {
    expect(isJet('phantom')).toBe(true);
    expect(aircraftCapabilities('phantom')).toMatchObject({
        weapon: 'bomb',
        weaponReady: true
    });
    const scene = new THREE.Scene(),
        gun = createMachineGun(scene),
        keyboard = createInputController('phantom').state;
    keyboard.space = true;
    for (const aircraft of ['mirage']) {
        gun.update({
            planeState: createPlaneState(aircraft),
            keyboard,
            delta: 1 / 60
        });
        expect(gun.tracers.length).toBeGreaterThan(0);
        gun.clear();
    }
    gun.update({
        planeState: createPlaneState('cessna'),
        keyboard,
        delta: 1 / 60
    });
    expect(gun.tracers).toHaveLength(0);
    for (let i = 0; i < 120; i++)
        gun.update({
            planeState: createPlaneState('phantom'),
            keyboard,
            delta: 1 / 60
        });
    expect(gun.tracers).toHaveLength(0);
    expect(scene.children.filter((c) => c.visible)).toHaveLength(0);
    gun.dispose();
});

test('Phantom model has finite geometry, procedural markings and animated jet parts', () => {
    const { airplane, propeller } = createPhantom(),
        state = createPlaneState('phantom'),
        input = createInputController('phantom').state;
    expect(airplane.name).toContain('Imperial Iranian Air Force');
    expect(airplane.getObjectByName('F-4E gun fairing')).toBeDefined();
    expect(airplane.getObjectByName('F-4E gun muzzle')).toBeDefined();
    expect(airplane.getObjectByName('Tandem canopy glazing')).toBeDefined();
    expect(airplane.getObjectsByProperty('name', 'IIAF')).toHaveLength(2);
    expect(
        airplane.getObjectsByProperty('name', 'Iranian roundel')
    ).toHaveLength(6);
    airplane.traverse((o) => {
        if (o instanceof THREE.Mesh)
            expect(
                [...o.geometry.getAttribute('position').array].every(
                    Number.isFinite
                )
            ).toBe(true);
    });
    const intakes = airplane.getObjectsByProperty('name', 'Intake trunk');
    expect(intakes).toHaveLength(2);
    for (const object of intakes) {
        const intake = /** @type {THREE.Mesh} */ (object);
        const normals = intake.geometry.getAttribute('normal');
        // Outer wall normals must point away from the aircraft on BOTH sides;
        // mirrored winding otherwise causes incorrect shadow-map bias.
        const positions = intake.geometry.getAttribute('position');
        let widest = 0;
        for (let i = 0; i < positions.count; i++)
            if (Math.abs(positions.getZ(i)) > Math.abs(positions.getZ(widest)))
                widest = i;
        expect(normals.getZ(widest) * intake.userData.side).toBeGreaterThan(
            0.9
        );
        // The F-4E front view places the outer lips around 25% of wingspan apart.
        const acrossIntakes = 2 * Math.abs(positions.getZ(widest));
        expect(acrossIntakes / 11.7).toBeCloseTo(0.25, 2);
    }
    // Looking down on the upper skin, the roof must descend outboard from
    // the fuselage. Checking span alone missed a raised lip beside the cockpit.
    airplane.updateMatrixWorld(true);
    const down = new THREE.Raycaster();
    down.ray.direction.set(0, -1, 0);
    for (const side of [-1, 1])
        for (const x of [3.4, 3.55, 3.7]) {
            let previous = Infinity;
            for (let i = 0; i <= 15; i++) {
                down.ray.origin.set(x, 4, side * (0.6 + 0.05 * i));
                const top = down.intersectObjects(airplane.children)[0].point.y;
                expect(top).toBeLessThanOrEqual(previous + 0.005);
                previous = top;
            }
        }
    const parts = airplane.userData.jetParts;
    const pilot = parts.canopy.getObjectByName('Front cockpit crew');
    const rear = parts.canopy.getObjectByName('Rear cockpit crew');
    expect(pilot).toBeInstanceOf(THREE.Mesh);
    expect(rear.geometry).toBe(pilot.geometry);
    expect(rear.position.y).toBeGreaterThan(pilot.position.y);
    expect(pilot.position.x).toBeGreaterThan(rear.position.x);
    // Looking into either open nozzle should reveal its lining and recess.
    // The stabilator roots and central tail fairing used to cross this view.
    airplane.updateMatrixWorld(true);
    const exterior = airplane.children.filter((part) => part !== parts.flame);
    const ray = new THREE.Raycaster();
    const nozzles = airplane.getObjectsByProperty('name', 'Exhaust nozzle');
    expect(nozzles).toHaveLength(2);
    for (const nozzle of nozzles) {
        for (let n = 0; n < 16; n++) {
            const angle = (n * Math.PI) / 8;
            ray.ray.origin
                .copy(nozzle.position)
                .add(
                    new THREE.Vector3(
                        -3,
                        0.46 * Math.sin(angle),
                        0.46 * Math.cos(angle)
                    )
                );
            ray.ray.direction.set(1, 0, 0);
            const first = ray.intersectObjects(exterior)[0];
            expect(first.object).toBe(nozzle);
            expect(first.point.x).toBeGreaterThan(nozzle.position.x + 0.05);
        }
    }
    state.gearExtension = 0;
    state.afterburner = true;
    state.airbrakeExtension = 1;
    input.arrowDown = true;
    updatePhantom(airplane, state, input, 1);
    expect(parts.flame.visible).toBe(true);
    expect(parts.flame.children).toHaveLength(2);
    const [left, right] = parts.flame.children;
    expect(left.geometry).toBe(right.geometry);
    expect(left.material).toBe(right.material);
    const power = left.material.uniforms.power;
    state.afterburner = false;
    updatePhantom(airplane, state, input, 1.01);
    updatePhantom(airplane, state, input, 1.09);
    expect(power.value).toBeGreaterThan(0.4);
    expect(power.value).toBeLessThan(0.55);
    updatePhantom(airplane, state, input, 1.18);
    expect(parts.flame.visible).toBe(false);
    state.afterburner = true;
    updatePhantom(airplane, state, input, 1.19);
    updatePhantom(airplane, state, input, 1.29);
    expect(power.value).toBeGreaterThan(1);
    // Even at peak flare both bases stay just behind the openings.
    expect(parts.flame.scale.toArray()).toEqual([1, 1, 1]);
    expect(left.position.x).toBeCloseTo(-8.37);
    expect(right.position.x).toBeCloseTo(-8.37);
    expect(left.position.y).toBeCloseTo(0.9);
    expect(right.position.y).toBeCloseTo(0.9);
    expect([left.position.z, right.position.z]).toEqual([-0.65, 0.65]);
    expect(parts.gear.visible).toBe(false);
    expect(parts.elevons[0].rotation.z).not.toBe(0);
    expect(parts.brakes[0].rotation.z).toBe(-0.8);
    updateAirplaneCockpitVisibility({ airplane, propeller, isCockpit: true });
    expect(parts.canopy.visible).toBe(false);
    updateAirplaneCockpitVisibility({ airplane, propeller, isCockpit: false });
    expect(parts.canopy.visible).toBe(true);
    const geometries = new Set(),
        materials = new Set();
    airplane.traverse((o) => {
        if (o instanceof THREE.Mesh) {
            geometries.add(o.geometry);
            materials.add(o.material);
        }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
    });
});

test('Phantom wing and stabilator seams lie on the sloped upper skins on both sides', () => {
    const { airplane } = createPhantom();
    /** @type {[string, number, number, number, number][]} */
    const panels = [
        ['Inner wing', 0.7, 4.1, 0.65, 0.65],
        ['Outer wing', 4.1, 5.85, 0.65, 1.2],
        ['Stabilator', 0.65, 3.2, 1.15, 0.15]
    ];
    for (const [name, z0, z1, y0, y1] of panels) {
        const wings = airplane.getObjectsByProperty('name', name);
        expect(wings).toHaveLength(2);
        for (const wing of wings) {
            if (!(wing instanceof THREE.Mesh)) throw new Error(name);
            const { position, color, normal } = wing.geometry.attributes;
            let darkVertices = 0;
            for (let i = 0; i < position.count; i++) {
                if (color.getX(i) < 1) darkVertices++;
                const t = (Math.abs(position.getZ(i)) - z0) / (z1 - z0);
                expect(position.getY(i)).toBeCloseTo(
                    THREE.MathUtils.lerp(y0, y1, t),
                    5
                );
                expect(normal.getY(i)).toBeGreaterThan(0.9);
            }
            expect(darkVertices).toBeGreaterThan(0);
        }
    }
    for (const circle of airplane.getObjectsByProperty(
        'name',
        'Iranian roundel'
    )) {
        if (!(circle instanceof THREE.Mesh))
            throw new Error('Missing wing roundel mesh');
        expect(circle.position.y).toBeCloseTo(0.65);
        expect(circle.material.side).toBe(THREE.FrontSide);
    }
});
