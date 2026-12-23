import { expect, it } from 'vitest';
import { scatterTrees } from './forest.js';

const world = {
    data: { airfield: 'LFSX' },
    height: () => 2,
    obstacle: () => false,
    onRunway: () => false
};
function trees(codes, region = world, inside = () => true) {
    const result = [];
    scatterTrees(region, codes, -1, -1, inside, (...tree) => result.push(tree));
    return result;
}
it('keeps the same tree sizes and bias when a cell reloads in a different order', () => {
    const roots = trees([159999]);
    expect(roots).toHaveLength(3);
    expect(roots[0].slice(0, 3)).toEqual([-1, 1.77, -1]);
    expect(trees([23456, 159999]).slice(-3)).toEqual(roots);
});
it('keeps secondary crowns inside forests and rejects runway and obstacle roots', () => {
    expect(trees([159999 + 160000])).toHaveLength(1);
    expect(trees([159999], world, (x, z) => x === -1 && z === -1)).toHaveLength(
        1
    );
    expect(trees([159999], { ...world, onRunway: () => true })).toHaveLength(0);
    expect(trees([159999], { ...world, obstacle: () => true })).toHaveLength(0);
});
