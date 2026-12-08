import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { createRobin } from './robin.js';
import { createMirage } from './mirage.js';
import { createPhantom } from './phantom.js';
import { createGoldenCrown } from './goldenCrown.js';

test.each([
    ['Robin DR400', createRobin, 0.5],
    ['Mirage 2000', createMirage, 1.4],
    ['F-4E', createPhantom, 1.12],
    ['Golden Crown F-5E', createGoldenCrown, 1.64]
])(
    '%s keeps its fuselage centre on the same line through a roll',
    (_, build, y) => {
        const { airplane } = build();
        airplane.position.set(213, 400, -85);
        for (const x of [-3, 0, 3]) {
            const centre = new Vector3(x, y, 0);
            const expected = centre.clone().add(airplane.position);
            for (const bank of [-Math.PI / 2, Math.PI / 2, Math.PI]) {
                airplane.rotation.x = bank;
                expect(
                    airplane.localToWorld(centre.clone()).distanceTo(expected)
                ).toBeLessThan(1e-8);
            }
        }
    }
);
