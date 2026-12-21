import { expect, it } from 'vitest';
import { districtGeometry } from './parisDistrict.js';

it('retains courtyards and original indices when nearby facades replace distant blocks', () => {
    const grid = {
        width: 256,
        depth: 256,
        minX: 0,
        minZ: 0,
        heights: new Float32Array(257 * 257).fill(5)
    };
    const outer = [
        [0, 0],
        [20, 0],
        [20, 20],
        [0, 20],
        [0, 0]
    ];
    const inner = [
        [5, 5],
        [5, 15],
        [15, 15],
        [15, 5],
        [5, 5]
    ];
    const { position, indices, offsets } = districtGeometry(
        [
            ['excluded', 10, outer, []],
            ['retained', 10, outer, [inner]]
        ],
        grid,
        new Set(['excluded'])
    );
    expect([...offsets]).toEqual([0, 0, 24]);
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = indices.slice(i, i + 3).map((n) => n * 3);
        if (
            position[a + 1] !== 15 ||
            position[b + 1] !== 15 ||
            position[c + 1] !== 15
        )
            continue;
        area +=
            Math.abs(
                (position[b] - position[a]) *
                    (position[c + 2] - position[a + 2]) -
                    (position[c] - position[a]) *
                        (position[b + 2] - position[a + 2])
            ) / 2;
    }
    expect(area).toBe(300);
});
