import { expect, it } from 'vitest';
import { PerspectiveCamera, Euler, Quaternion } from 'three';
import { createContacts, radarContact } from './contacts.js';

function setup() {
    const camera = new PerspectiveCamera(60, 1, 0.5, 180000);
    camera.lookAt(50, 0, 0);
    const world = { height: () => -100, obstacle: () => '' };
    const jet = {
        position: { x: 0, y: 0, z: 0 },
        yawAngle: 0,
        pitchAngle: 0,
        rollAngle: 0
    };
    const sensor = createContacts(
        world,
        camera,
        { clientHeight: 800, clientWidth: 800, height: 1080 },
        jet
    );
    const measure = (time, x, z = 0, y = 0) => ({
        ...sensor.sample({ time, drones: [{ id: 1, x, y, z, yaw: 0 }] })[0]
    });
    return { measure, world, camera, jet, sensor };
}
it('keeps radar and reticle independent of visual confirmation', () => {
    const { measure, camera } = setup();
    expect(measure(0, 160000)).toMatchObject({ radar: true, visual: false });
    expect(measure(1, 160001).radar).toBe(false);
    expect(measure(2, 12000)).toMatchObject({
        radar: true,
        inside: true,
        visual: false
    });
    expect(measure(3, 500).visual).toBe(false);
    expect(measure(3.26, 500).visual).toBe(true);
    camera.lookAt(0, 0, 10);
    expect(measure(3.3, 500)).toMatchObject({
        radar: true,
        visual: false,
        inside: false
    });
    measure(4, 0, 400);
    expect(measure(4.3, 0, 400)).toMatchObject({
        radar: false,
        visual: true,
        inside: false
    });
});
it('accounts for body attitude, terrain and periphery', () => {
    const { measure, world, jet } = setup();
    expect(measure(0, 100, 300).radar).toBe(false);
    expect(measure(0, 100, 0, 300).radar).toBe(false);
    jet.yawAngle = Math.PI / 2;
    expect(measure(0, 0, -100).radar).toBe(true);
    measure(1, 900, 450);
    expect(measure(1.3, 900, 450).visual).toBe(false);
    measure(2, 900);
    expect(measure(2.3, 900).visual).toBe(true);
    world.height = () => 10;
    expect(measure(2.4, 900).visual).toBe(false);
    world.height = () => -20;
    world.obstacle = () => 'building';
    measure(3, 200);
    expect(measure(3.5, 200).visual).toBe(false);
});

it('stabilizes local bearing and elevation through a full roll and pitch changes while keeping the seeker in body space', () => {
    const { measure, jet } = setup();
    const { azimuth, elevation, distance, radar, seekerScore } = measure(
        0,
        10000,
        2500,
        200
    );
    expect(radar).toBe(true);
    for (const [roll, pitch] of [
        [45, 30],
        [90, 0],
        [180, 15],
        [270, 5],
        [360, 0]
    ]) {
        jet.rollAngle = (roll * Math.PI) / 180;
        jet.pitchAngle = (pitch * Math.PI) / 180;
        jet.attitude = new Quaternion().setFromEuler(
            new Euler(jet.rollAngle, 0, jet.pitchAngle, 'YZX')
        );
        const aim = measure(1, 10000, 2500, 200);
        expect(aim).toMatchObject({ azimuth, elevation, distance, radar });
        if (pitch) expect(aim.seekerScore).not.toBeCloseTo(seekerScore);
    }
    jet.yawAngle = Math.PI / 6;
    expect(measure(2, 10000, 2500, 200).azimuth).toBeCloseTo(azimuth + 30);
});

it('preserves local bearing across the yaw wrap and translated map origins', () => {
    for (const origin of [
        { x: 0, y: 0, z: 0 },
        { x: -160000, y: 500, z: 137000 }
    ]) {
        const target = { ...origin, x: origin.x - 5000, z: origin.z - 5000 };
        for (const yaw of [-Math.PI, Math.PI, 3 * Math.PI]) {
            const a = radarContact(origin, yaw, target);
            expect(a.radar).toBe(true);
            expect(a.azimuth).toBeCloseTo(45);
        }
    }
});

it('requires a visual friendly, excludes self and support icons and keeps friendlies out of targeting', () => {
    const { sensor, world } = setup();
    const fighter = { kind: 'fighter', id: 'P1', x: 2000, y: 0, z: 0, yaw: 0 };
    const friends = [
        fighter,
        { ...fighter, id: 'P6' },
        { ...fighter, id: 'G1', kind: 'ground' },
        { ...fighter, id: 'A1', kind: 'awacs' },
        { ...fighter, id: 'P3', x: 18000 }
    ];
    const sample = (time) => sensor.sample({ time, drones: [] }, friends);
    expect(sample(0)).toEqual([]);
    expect(sensor.friendlyAims).toEqual([]);
    expect(sample(0.26)).toEqual([]);
    expect(sensor.friendlyAims.map((f) => f.id)).toEqual(['P1']);
    world.height = () => 10;
    sample(0.4);
    expect(sensor.friendlyAims).toEqual([]);
    world.height = () => -20;
    sample(0.5);
    sample(0.76);
    expect(sensor.friendlyAims).toHaveLength(1);
    sensor.reset();
    expect(sensor.friendlyAims).toEqual([]);
});
