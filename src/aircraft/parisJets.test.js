import { assert, expect, it } from 'vitest';
import * as THREE from 'three';
import { createParisJet } from './parisJets.js';
import { updateMirage } from './mirage.js';
import { createPlaneState } from '../flight/physics.js';
import { createInputController } from '../flight/input.js';
import { aircraftCapabilities } from './capabilities.js';

for (const [type, span, length] of /** @type {const} */ ([
    ['rafale', 10.9, 15.3],
    ['alpha-jet', 9.1, 12]
])) {
    it(type + ' fits the display scale and retracts the gear', () => {
        const { airplane, gear } = createParisJet(type, 8);
        // The transparent exhaust volume extends behind the airframe.
        airplane.remove(airplane.userData.jetParts.flame);
        const box = new THREE.Box3().setFromObject(airplane, true);
        const size = box.getSize(new THREE.Vector3());
        expect(size.z).toBeCloseTo(span, 0);
        expect(size.x).toBeCloseTo(length, 0);
        expect(box.min.y).toBeCloseTo(-0.5, 2);
        expect(aircraftCapabilities(type).weaponReady).toBe(false);
        const state = createPlaneState(type);
        state.gearExtension = 0;
        updateMirage(airplane, state, createInputController().state, 0);
        expect(gear.visible).toBe(false);
        if (type === 'alpha-jet')
            expect(airplane.getObjectByName('Athos 8')).toBeTruthy();
    });
}

it('tapers the Rafale rudder from the tail fairing to just below the pod', () => {
    const { airplane } = createParisJet('rafale');
    const { rudder } = airplane.userData.jetParts;
    airplane.updateMatrixWorld(true);
    // Inspect the painted side in local coordinates relative to the pivot.
    const { position, normal } = rudder.children[1].geometry.attributes;
    const root = [],
        tip = [];
    let sealed = 0;
    for (let i = 0; i < position.count; i++) {
        const height = position.getY(i);
        if (height < 1e-5) root.push(position.getX(i));
        if (height > 1.859) tip.push(position.getX(i));
        if (normal.getX(i) > 0.8 && Math.abs(position.getZ(i)) < 1e-5) sealed++;
    }
    expect(sealed).toBeGreaterThan(0);
    expect(Math.max(...root)).toBeCloseTo(0, 3);
    expect(Math.max(...tip)).toBeCloseTo(-1.302, 3);
    expect(Math.max(...root) - Math.min(...root)).toBeCloseTo(1, 1);
    expect(Math.max(...tip) - Math.min(...tip)).toBeCloseTo(0.66, 1);
    const box = new THREE.Box3().setFromObject(rudder, true);
    expect(box.min.y).toBeCloseTo(2.27, 3);
    expect(box.max.y).toBeCloseTo(4.13, 3);
    for (const angle of [-0.46, 0.46]) {
        rudder.setRotationFromAxisAngle(rudder.userData.axis, angle);
        box.setFromObject(rudder, true);
        expect(box.min.y).toBeGreaterThan(2.233);
        expect(box.max.y).toBeLessThan(4.18);
    }
});

it('fits the single-seat Rafale canopy and sets both exhausts forward of the swept fin tip', () => {
    const { airplane } = createParisJet('rafale');
    const { flame } = airplane.userData.jetParts;
    airplane.remove(flame);
    const exterior = new THREE.Box3().setFromObject(airplane, true);
    expect(exterior.max.y - exterior.min.y).toBeCloseTo(5.3, 1);

    const canopy = airplane.getObjectByName('Canopy glazing');
    const fin = airplane.getObjectByName('Vertical stabilizer');
    assert.isDefined(canopy);
    assert.isDefined(fin);
    const glass = new THREE.Box3().setFromObject(canopy, true);
    const tail = new THREE.Box3().setFromObject(fin, true);
    expect(glass.max.y - exterior.min.y).toBeCloseTo(3.2, 1);
    // Check the actual outer skin just aft of the glass for the old trough.
    const dorsalRay = new THREE.Raycaster(
        new THREE.Vector3(1.65, 6, 0.02),
        new THREE.Vector3(0, -1, 0)
    );
    const [spine] = dorsalRay.intersectObject(airplane);
    expect(glass.max.y - spine.point.y).toBeCloseTo(0.26, 1);
    const rimBounds = airplane
        .getObjectsByProperty('name', 'Exhaust rim')
        .map((rim) => new THREE.Box3().setFromObject(rim, true));
    expect(rimBounds).toHaveLength(2);
    for (const [i, rim] of rimBounds.entries()) {
        expect(rim.min.x - tail.min.x).toBeGreaterThan(0.9);
        expect(rim.min.x - tail.min.x).toBeLessThan(1.3);
        expect(flame.children[i].position.x).toBeCloseTo(rim.min.x, 3);
    }
});

it('keeps the Alpha Jet outlets inboard and forward of the tail with both bores visible from aft', () => {
    const { airplane } = createParisJet('alpha-jet');
    const exterior = new THREE.Box3().setFromObject(airplane, true);
    const rims = airplane.getObjectsByProperty('name', 'Exhaust rim');
    expect(rims).toHaveLength(2);
    expect(Math.abs(rims[0].position.z - rims[1].position.z)).toBeCloseTo(1, 1);
    for (const rim of rims) {
        const faceX = new THREE.Box3().setFromObject(rim, true).min.x;
        expect(faceX - exterior.min.x).toBeCloseTo(3.2, 1);
        const sightline = new THREE.Raycaster(
            new THREE.Vector3(-10, rim.position.y, rim.position.z),
            new THREE.Vector3(1, 0, 0)
        );
        const [hit] = sightline.intersectObject(airplane);
        expect(hit.point.x).toBeGreaterThan(faceX);
        expect(hit.point.x - faceX).toBeLessThan(0.15);
    }
});

it('rolls both Paris bodies around their own center and keeps the Rafale hinge lines fixed', () => {
    for (const type of /** @type {const} */ (['rafale', 'alpha-jet'])) {
        const { airplane } = createParisJet(type);
        assert.isNotNull(airplane.pivot);
        const point = airplane.pivot.clone();
        airplane.rotation.x = Math.PI / 2;
        expect(
            airplane.localToWorld(point.clone()).distanceTo(point)
        ).toBeLessThan(1e-6);
    }
    const { airplane } = createParisJet('rafale'),
        parts = airplane.userData.jetParts;
    const state = createPlaneState('rafale'),
        input = createInputController().state;
    input.stickPitch = 1;
    input.stickRoll = 0.5;
    input.a = true;
    updateMirage(airplane, state, input, 0);
    expect(parts.canards[0].rotation.z).toBeGreaterThan(0.2);
    expect(
        parts.rudder.quaternion.angleTo(new THREE.Quaternion())
    ).toBeGreaterThan(0.4);
    for (const elevon of parts.elevons) {
        const hinge = new THREE.Vector3(0, 0, 2);
        expect(
            elevon
                .localToWorld(hinge)
                .distanceTo(
                    elevon.position.clone().add(new THREE.Vector3(0, 0, 2))
                )
        ).toBeLessThan(1e-6);
    }
});

it('carries one continuous Alpha Jet canopy crown across the tandem seats', () => {
    const { airplane } = createParisJet('alpha-jet');
    const glass = airplane.getObjectByName('Canopy glazing');
    assert.isDefined(glass);
    const ray = new THREE.Raycaster();
    const heights = [];
    for (let x = -0.2; x <= 3.8; x += 0.1) {
        ray.set(new THREE.Vector3(x, 4, 0), new THREE.Vector3(0, -1, 0));
        heights.push(ray.intersectObject(glass)[0].point.y);
    }
    const crown = heights.indexOf(Math.max(...heights));
    for (let i = 1; i < heights.length; i++) {
        const rise = heights[i] - heights[i - 1];
        expect(i <= crown ? rise : -rise).toBeGreaterThanOrEqual(-1e-5);
    }
});

it('eases an abrupt rudder or stick command, reverses and returns to neutral', () => {
    const { airplane } = createParisJet('rafale'),
        parts = airplane.userData.jetParts;
    const state = createPlaneState('rafale'),
        input = createInputController().state;
    input.a = input.arrowDown = true;
    const advance = (/** @type {number} */ dt) =>
        updateMirage(airplane, state, input, 0, dt);
    advance(1 / 60);
    expect(parts.elevons[0].rotation.z).toBeGreaterThan(0);
    expect(parts.elevons[0].rotation.z).toBeLessThan(0.06);
    const first = parts.rudder.userData.deflection;
    expect(first).toBeLessThan(0);
    advance(0.3);
    expect(parts.rudder.userData.deflection).toBeLessThan(first);
    input.a = false;
    input.d = true;
    advance(1 / 60);
    expect(parts.rudder.userData.deflection).toBeLessThan(0);
    advance(0.3);
    expect(parts.rudder.userData.deflection).toBeGreaterThan(0.38);
    input.d = input.arrowDown = false;
    advance(0.5);
    expect(parts.elevons[0].rotation.z).toBeLessThan(0.01);
    expect(parts.rudder.userData.deflection).toBeLessThan(0.01);
});
