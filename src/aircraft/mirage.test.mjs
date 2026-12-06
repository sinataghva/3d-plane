import { expect, test } from 'vitest';
import { Box3, Vector3 } from 'three';
import { createMirage, updateMirage } from './mirage.js';
import { updateAirplaneCockpitVisibility } from './airplane.js';
import { parkedGeometry } from '../scenery/parkedAircraft.js';

test('Mirage silhouette and all three tyres fit the simulated ground contacts', () => {
    const { airplane } = createMirage();
    airplane.updateMatrixWorld(true);
    const box = new Box3();
    airplane.traverseVisible((o) => {
        if (o.isMesh) box.union(new Box3().setFromObject(o, true));
    });
    const size = box.getSize(new Vector3());
    expect(size.x).toBeCloseTo(14.34);
    expect(size.z).toBeCloseTo(9.13);
    const { gearLegs, flame } = airplane.userData.jetParts;
    expect(flame.position.x).toBeCloseTo(box.min.x - 0.01);
    for (const leg of gearLegs) {
        expect(new Box3().setFromObject(leg, true).min.y).toBeCloseTo(-0.5);
    }
});
test('cockpit clears the sightline and moving surfaces keep their hinge positions', () => {
    const model = createMirage();
    const { canopy, elevons, brakes, gear, gearLegs } =
        model.airplane.userData.jetParts;
    expect(canopy.getObjectByName('Canopy glazing').material.transparent).toBe(
        true
    );
    for (const isCockpit of [true, false]) {
        updateAirplaneCockpitVisibility({ ...model, isCockpit });
        expect(canopy.visible).toBe(!isCockpit);
    }
    const update = (extension) =>
        updateMirage(
            model.airplane,
            { gearExtension: extension, airbrakeExtension: 1 },
            { stickRoll: 1, stickPitch: 0 },
            0
        );
    update(0.5);
    expect(gear.visible).toBe(true);
    expect(gearLegs[1].rotation.x).toBeCloseTo(-Math.PI / 4);
    expect(elevons[0].rotation.z).toBeCloseTo(-elevons[1].rotation.z);
    expect(elevons[0].position.x).toBeCloseTo(-3.45);
    expect(brakes[0].rotation.z).toBeLessThan(0);
    update(0);
    expect(gear.visible).toBe(false);
});
test('parked Mirages bake their colours into one lightweight, gear-down mesh', () => {
    const g = parkedGeometry(true);
    g.computeBoundingBox();
    // The fleet bakes in a six-centimetre offset above terrain.
    expect(g.boundingBox.min.y).toBeCloseTo(0.06);
    expect(g.getAttribute('position').count / 3).toBeLessThan(2000);
    const colors = g.getAttribute('color');
    expect(new Set(colors.array).size).toBeGreaterThan(20);
    expect(g.getAttribute('uv')).toBeUndefined();
    g.dispose();
});

test('Mirage boost flares, fades and relights smoothly, but extinguishes immediately on crash', () => {
    const { airplane } = createMirage();
    const { flame } = airplane.userData.jetParts;
    expect(flame.children).toHaveLength(1);
    const { power } = flame.children[0].material.uniforms;
    const tick = (time, afterburner, isCrashed = false) => {
        updateMirage(
            airplane,
            { afterburner, isCrashed },
            { stickPitch: 0, stickRoll: 0 },
            time
        );
        return flame.visible ? power.value : 0;
    };
    expect(tick(0, false)).toBe(0);
    tick(0.01, true);
    expect(tick(0.11, true)).toBeGreaterThan(1);
    expect(tick(0.26, true)).toBeLessThan(1);
    tick(0.27, false);
    const fading = tick(0.35, false);
    expect(fading).toBeGreaterThan(0.4);
    expect(fading).toBeLessThan(0.55);
    expect(tick(0.35, true)).toBeCloseTo(fading);
    expect(tick(0.45, true)).toBeGreaterThan(1);
    tick(0.47, false);
    expect(tick(0.64, false)).toBe(0);
    tick(0.65, true);
    expect(tick(0.72, true)).toBeGreaterThan(0);
    expect(tick(0.73, true, true)).toBe(0);
    expect(tick(4, false)).toBe(0);
});
