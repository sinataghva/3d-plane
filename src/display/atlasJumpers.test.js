import { expect, test } from 'vitest';
import { Group } from 'three';
import {
    createAtlasJumpers,
    dropFeedback,
    jumperLoad,
    jumperReloadSeconds
} from './atlasJumpers.js';

function setup() {
    /** @type {Parameters<typeof createAtlasJumpers>[0]} */
    const world = {
        minX: -500,
        maxX: 500,
        minZ: -500,
        maxZ: 500,
        height: () => 10,
        obstacle: () => ''
    };
    const jumpers = createAtlasJumpers(world);
    const aircraft = new Group();
    aircraft.position.y = 160;
    const step = (/** @type {number} */ n) => {
        for (let i = 0; i < n; i++) jumpers.update(1 / 60);
    };
    return { world, jumpers, aircraft, step };
}

test('clearance uses the banked door, local terrain and inclusive 150 m boundary', () => {
    const { aircraft, jumpers, world } = setup();
    aircraft.position.y = 159.899;
    expect(jumpers.release(aircraft, 100)).toBe(dropFeedback.low);
    expect(jumpers.group.children).toHaveLength(0);
    aircraft.position.y = 159.9;
    expect(jumpers.blocked(aircraft)).toBe('');
    aircraft.rotation.z = -0.2;
    expect(jumpers.blocked(aircraft)).toBe(dropFeedback.low);
    world.height = () => NaN;
    expect(jumpers.blocked(aircraft)).toBe(dropFeedback.unavailable);
    aircraft.position.z = 1000;
    expect(jumpers.blocked(aircraft)).toBe(dropFeedback.unavailable);
});

test('one visible freefall, progressive canopy inflation and slower independent descent', () => {
    const { aircraft, jumpers, step } = setup();
    expect(jumpers.release(aircraft, 100)).toBe(dropFeedback.away);
    const root = jumpers.group.children[0],
        chute = root.children[1];
    const start = root.position.clone();
    aircraft.position.x += 200;
    step(50);
    expect(chute.visible).toBe(false);
    expect(root.position.y).toBeLessThan(start.y);
    expect(root.position.x).toBeLessThan(12);
    step(30);
    expect(chute.visible).toBe(true);
    expect(chute.scale.x).toBeGreaterThan(0.1);
    expect(chute.scale.x).toBeLessThan(1);
    step(60);
    expect(chute.scale.x).toBe(1);
    const openHeight = root.position.y;
    step(60);
    expect(openHeight - root.position.y).toBeCloseTo(5.2, 0);
});

test('an empty load refills on simulation time with every previous jumper still aloft', () => {
    const { aircraft, jumpers, step } = setup();
    aircraft.position.y = 700;
    for (let i = 1; i <= jumperLoad; i++) {
        expect(jumpers.release(aircraft, 60)).toBe(dropFeedback.away);
        expect(jumpers.remaining).toBe(jumperLoad - i);
    }
    expect(jumpers.reload).toBe(jumperReloadSeconds);
    expect(jumpers.release(aircraft, 60)).toBe(dropFeedback.reloading);
    step(60 * jumperReloadSeconds - 1);
    expect(jumpers.remaining).toBe(0);
    step(1);
    expect(jumpers.remaining).toBe(jumperLoad);
    expect(jumpers.reload).toBe(0);
    expect(jumpers.release(aircraft, 60)).toBe(dropFeedback.away);
    expect(jumpers.group.children.filter((j) => j.visible)).toHaveLength(
        jumperLoad + 1
    );
    jumpers.reset();
    expect(jumpers.remaining).toBe(jumperLoad);
    expect(jumpers.group.children.some((j) => j.visible)).toBe(false);
    jumpers.dispose();
    expect(jumpers.group.children).toHaveLength(0);
});

test('rapid drops use both doors, and a rejected press preserves the next door', () => {
    const { aircraft, jumpers, step } = setup();
    expect(jumpers.release(aircraft, 102)).toBe(dropFeedback.away);
    aircraft.position.y -= 2;
    expect(jumpers.release(aircraft, 102)).toBe(dropFeedback.low);
    aircraft.position.y += 2;
    expect(jumpers.release(aircraft, 102)).toBe(dropFeedback.away);
    step(30);
    const [left, right] = jumpers.group.children;
    expect(left.position.x).toBeGreaterThan(3);
    expect(right.position.x).toBeLessThan(-3);
    expect(jumpers.chaseDistance).toBeGreaterThan(47);
});

test.each(['ground', 'water', 'map edge'])(
    'reclaims a jumper on %s and permits another drop',
    (surface) => {
        const { aircraft, jumpers, world, step } = setup();
        jumpers.release(aircraft, 100);
        if (surface === 'ground') world.height = () => 160;
        if (surface === 'water') world.obstacle = () => 'water';
        if (surface === 'map edge') world.maxZ = -11;
        step(62);
        expect(jumpers.group.children[0].visible).toBe(false);
        expect(jumpers.remaining).toBe(jumperLoad - 1);
        world.height = () => 10;
        world.maxZ = 500;
        expect(jumpers.release(aircraft, 100)).toBe(dropFeedback.away);
    }
);
