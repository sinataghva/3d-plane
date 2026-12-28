import { expect, test } from 'vitest';
import { createTehranHorizon } from './tehranHorizon.js';
import { sceneryGrid } from './spatial.js';

test('Alborz relief stays outside the flight apron with Damavand at its mapped bearing', () => {
    const data = {
        origin: [35.675, 51.38],
        bounds: [35.53, 51.1, 35.85, 51.66]
    };
    const grid = sceneryGrid(data, 513);
    const baseElevation = 1200;
    const mesh = createTehranHorizon(
        /** @type {any} */ ({ data, ...grid, baseElevation })
    );
    const { position, color } = mesh.geometry.attributes;
    const index = mesh.geometry.getIndex();
    if (!index) throw new Error('Missing horizon geometry');
    expect(index.array).toBeInstanceOf(Uint16Array);
    let summit = 0;
    let gap = Infinity;
    for (const i of index.array) {
        const x = mesh.position.x + position.getX(i),
            z = mesh.position.z + position.getZ(i);
        gap = Math.min(
            gap,
            Math.max(grid.minX - x, x - grid.maxX, grid.minZ - z)
        );
        if (position.getY(i) > position.getY(summit)) summit = i;
    }
    expect(gap).toBeGreaterThan(3000);
    expect(position.getY(summit) + baseElevation).toBeGreaterThan(5500);
    const mx = 111320 * Math.cos((data.origin[0] * Math.PI) / 180);
    expect(
        data.origin[1] + (mesh.position.x + position.getX(summit)) / mx
    ).toBeCloseTo(52.109, 2);
    expect(
        data.origin[0] - (mesh.position.z + position.getZ(summit)) / 111320
    ).toBeCloseTo(35.951, 2);
    expect(color.getW(summit)).toBeGreaterThan(0.7);
    expect(color.getZ(summit)).toBeGreaterThan(color.getX(summit));
});
