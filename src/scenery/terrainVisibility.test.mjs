import { it, expect } from 'vitest';
import { PlaneGeometry, Frustum, Matrix4 } from 'three';
import { terrainVisibility, cutGridCell } from './terrainVisibility.js';

it('restores every original triangle after a camera cut without changing the surface', () => {
    const g = new PlaneGeometry(16, 16, 16, 16);
    const triangles = (a) =>
        Array.from({ length: a.length / 3 }, (_, n) =>
            a.slice(n * 3, n * 3 + 3).join()
        ).sort();
    const original = triangles(g.index.array),
        vertices = g.attributes.position.array.slice();
    const draw = terrainVisibility(g, 16);
    const view = new Frustum().setFromProjectionMatrix(
        new Matrix4().makeOrthographic(1, 7, 7, 1, -1, 1)
    );
    draw(view);
    expect(g.drawRange.count).toBe(8 * 8 * 6);
    const version = g.index.version;
    draw(view);
    expect(g.index.version).toBe(version);
    draw(null);
    expect(g.drawRange.count).toBe(g.index.count);
    expect(triangles(g.index.array)).toEqual(original);
    expect(g.attributes.position.array).toEqual(vertices);
});

it('keeps a tunnel cut through view changes and restores the correct grid faces', () => {
    const g = new PlaneGeometry(16, 16, 16, 16);
    const draw = terrainVisibility(g, 16);
    const view = new Frustum().setFromProjectionMatrix(
        new Matrix4().makeOrthographic(1, 7, 7, 1, -1, 1)
    );
    draw(view);
    const initial = g.index.array.slice(0, g.drawRange.count);
    const cut = cutGridCell(g, 10);
    expect(cut.ids).toEqual([10, 27, 11, 27, 28, 11]);
    draw(view);
    expect(g.index.array.slice(12, 18)).toEqual(new Uint16Array(6));
    draw(null);
    draw(view);
    expect(g.index.array.slice(12, 18)).toEqual(new Uint16Array(6));
    cut.restore();
    draw(view);
    expect(g.index.array.slice(0, g.drawRange.count)).toEqual(initial);
});
