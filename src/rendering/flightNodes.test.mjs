import { expect, it, vi } from 'vitest';
import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import RenderObjects from 'three/src/renderers/common/RenderObjects.js';
import { releaseEvictedDraws } from './flightNodes.js';

it('releases evicted WebGPU draws without disposing the shared material or adjacent tiles', () => {
    const renderer = { contextNode: { id: 0, version: 0 } };
    const texture = {};
    const group = (shared) => ({
        bindings: [{ isSampledTexture: true, texture, groupNode: { shared } }]
    });
    const own = group(false);
    const shared = group(true);
    const bindGroups = new Set([own, shared]);
    const bindings = {
        deleteForRender: vi.fn(),
        textures: new Map([[texture, { bindGroups }]])
    };
    const attributes = { delete: vi.fn() };
    const records = new RenderObjects(
        renderer,
        { getCacheKey: () => 0, delete: vi.fn() },
        { attributes },
        { delete: vi.fn() },
        bindings,
        {}
    );
    releaseEvictedDraws({ _objects: records });
    const material = new MeshBasicMaterial();
    const draw = (mesh) =>
        records.get(mesh, material, {}, {}, {}, { id: 1 }, null);
    const a = draw(new Mesh(new BoxGeometry(), material));
    const b = draw(new Mesh(undefined, material));
    a._bindings = [own, shared];
    a.geometry.dispose();
    expect(bindGroups).toEqual(new Set([shared]));
    expect(attributes.delete).toHaveBeenCalledWith(a.geometry.attributes.uv);
    expect(bindings.deleteForRender).toHaveBeenCalledTimes(1);
    expect(bindings.deleteForRender).toHaveBeenCalledWith(a);
    expect(material.hasEventListener('dispose', a.onMaterialDispose)).toBe(
        false
    );
    expect(material.hasEventListener('dispose', b.onMaterialDispose)).toBe(
        true
    );
    material.dispose();
    b.geometry.dispose();
    expect(bindings.deleteForRender).toHaveBeenCalledTimes(2);
    attributes.delete.mockClear();
    const batch = draw(new InstancedMesh(new BoxGeometry(), material, 3));
    batch.attributes = [
        batch.geometry.attributes.position,
        batch.object.instanceMatrix
    ];
    batch.object.dispose();
    expect(attributes.delete).toHaveBeenCalledTimes(1);
    expect(attributes.delete).toHaveBeenCalledWith(batch.object.instanceMatrix);
    material.dispose();
    expect(bindings.deleteForRender).toHaveBeenCalledTimes(3);
    attributes.delete.mockClear();
    const owned = draw(new InstancedMesh(new BoxGeometry(), material, 3));
    owned.attributes = [owned.object.instanceMatrix];
    owned.geometry.dispose();
    owned.object.dispose();
    expect(attributes.delete).toHaveBeenCalledWith(owned.geometry.attributes.uv);
    expect(attributes.delete).toHaveBeenCalledWith(owned.object.instanceMatrix);
    expect(bindings.deleteForRender).toHaveBeenCalledTimes(4);
});
