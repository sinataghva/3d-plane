import { test, expect } from 'vitest';
import { FACADE, facadeStyle } from '../scenery/facadeFamily.js';
import { buildingLightSeed } from '../scenery/buildingLights.js';
import { unlitFacadeSeed } from '../scenery/closeBuildingDetail.js';

test('facade encoding preserves the sign and integer occupancy seed through float32 storage', () => {
    const families = new Set();
    for (let i = 0; i < 1000; i++) {
        const id = 'batch/' + i;
        const seed = buildingLightSeed(id) || unlitFacadeSeed(id);
        const value = Math.fround(
            facadeStyle(id, 'residential', 12, 200, seed)
        );
        expect(Math.trunc(value)).toBe(seed);
        expect(value).toBe(facadeStyle(id, 'residential', 12, 200, seed));
        families.add(Math.abs(value - seed) * 8);
    }
    expect(families).toEqual(
        new Set([FACADE.plaster, FACADE.brick, FACADE.stone, FACADE.bands])
    );
});
test('industrial frontage is unlit and commercial glazing follows building use', () => {
    const industrial = facadeStyle('test', 'hangar', 10, 500, 0);
    expect(industrial).toBeLessThan(0);
    expect(Math.abs(industrial % 1) * 8).toBe(FACADE.industrial);
    expect((facadeStyle('test', 'office', 10, 500, 72) % 1) * 8).toBe(
        FACADE.glass
    );
    expect(facadeStyle('test', 'roof', 10, 400, 0)).toBe(0);
});
