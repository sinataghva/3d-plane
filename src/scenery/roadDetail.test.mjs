import { expect, test } from 'vitest';
import { roadReach } from './projectedDetail.js';

test('road detail ends inside the loaded area even when the tile cap wins', () => {
    // At the Milad pass the next approach cell is inside the 1700 m
    // search radius, but is outside the Standard budget of 24 tiles.
    const capped = roadReach(1700, 1, 1597);
    expect(capped).toBeLessThan(1597);
    expect(capped).toBeGreaterThan(1169);
    expect(roadReach(1700, 1, 1250)).toBeLessThan(1250);
    expect(roadReach(1700, 1, 2100)).toBe(roadReach(1700, 1));
});

test('road reach follows projected detail and keeps smoothstep edges distinct', () => {
    const standard = roadReach(1050, 1);
    expect(roadReach(1050, 0.84)).toBeLessThan(standard);
    expect(roadReach(1050, 1.24)).toBeGreaterThan(standard);
    expect(roadReach(0, 1)).toBeGreaterThan(0);
    expect(roadReach(1100, 0.84, 0)).toBeGreaterThan(0);
});
