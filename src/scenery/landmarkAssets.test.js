import { it, expect, vi } from 'vitest';
import { BufferGeometry } from 'three';
import { landmarkBase, landmarkFallback } from './landmarkAssets.js';

it('only builds the procedural fallback if a replacement is missing', () => {
    const create = vi.fn(() => new BufferGeometry());
    const placeholder = landmarkBase('eiffel', true, create);
    expect(create).not.toHaveBeenCalled();
    expect(landmarkFallback(placeholder)).not.toBe(placeholder);
    const original = landmarkBase('stadium', false, create);
    expect(landmarkFallback(original)).toBe(original);
    const local = landmarkBase('university', true, create);
    expect(landmarkFallback(local)).toBe(local);
    expect(create).toHaveBeenCalledTimes(3);
});
