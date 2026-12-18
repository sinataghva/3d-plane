import { expect, test } from 'vitest';
import { Box3, Euler, Quaternion, Vector3 } from 'three';
import { createGoldenCrown, goldenCrownControls } from './goldenCrown.js';

test('F-5E fits the flight manual envelope with the crew inside the hood', () => {
    const { airplane, gear } = createGoldenCrown();
    const bounds = new Box3().setFromObject(airplane, true);
    const size = bounds.getSize(new Vector3());
    expect(size.x).toBeCloseTo(14.68);
    expect(size.z).toBeCloseTo(8.13);
    expect(size.y).toBeCloseTo(4.066);
    expect(new Box3().setFromObject(gear, true).min.y).toBeCloseTo(0);
    const glass = airplane.getObjectByName('Canopy glazing');
    const pilot = airplane.getObjectByName('Golden Crown pilot');
    expect(glass.material.transparent).toBe(true);
    expect(glass.material.opacity).toBeLessThan(0.5);
    expect(
        new Box3()
            .setFromObject(glass, true)
            .containsBox(new Box3().setFromObject(pilot, true))
    ).toBe(true);
});

test('formation jets share geometry but bank, pitch and reset independently', () => {
    const { airplane } = createGoldenCrown();
    const wingman = airplane.clone();
    const move = goldenCrownControls(wingman);
    const left = wingman.getObjectByName('Aileron -1');
    const right = wingman.getObjectByName('Aileron 1');
    const tail = wingman.getObjectByName('Stabilator 1');
    const rudder = wingman.getObjectByName('Rudder');
    const straight = new Quaternion();
    const turn = new Quaternion().setFromEuler(new Euler(0.03, 0.004, 0.01));
    move(straight, 0);
    move(turn, 1 / 60);
    expect(left.rotation.z).toBeGreaterThan(0);
    expect(right.rotation.z).toBeCloseTo(-left.rotation.z);
    expect(tail.rotation.z).toBeLessThan(0);
    expect(rudder.quaternion.y).toBeLessThan(0);
    const lead = airplane.getObjectByName('Aileron 1');
    expect(lead.rotation.z).toBe(0);
    expect(lead.children[0].geometry).toBe(right.children[0].geometry);
    move(straight, 0);
    for (const part of [left, right, tail, rudder])
        expect(part.quaternion.angleTo(straight)).toBeCloseTo(0);
});

test('the two outer lights follow their ailerons through a roll', () => {
    const { airplane } = createGoldenCrown();
    const update = goldenCrownControls(airplane);
    const lights = [-1, 1].map((side) =>
        airplane.getObjectByName('Wingtip light ' + side)
    );
    const centre = (mesh) =>
        new Box3().setFromObject(mesh, true).getCenter(new Vector3());
    airplane.updateMatrixWorld(true);
    const initial = lights.map(centre);
    update(new Quaternion(), 0);
    update(new Quaternion().setFromEuler(new Euler(0.06, 0, 0)), 1 / 60);
    airplane.updateMatrixWorld(true);
    const [left, right] = lights.map(centre);
    expect(left.y).toBeLessThan(initial[0].y);
    expect(right.y).toBeGreaterThan(initial[1].y);
    expect(left.z).toBeCloseTo(-right.z);
    expect(right.z).toBeGreaterThan(3.5);
    expect(right.z).toBeLessThan(3.7);
});
