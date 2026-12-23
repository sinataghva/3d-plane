import { it, expect, vi, afterEach } from 'vitest';
import * as T from 'three';
import { districtStream } from './districtStream.js';
import { addRegionDistanceFade } from './regionDetail.js';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('preserves district coverage while promoting, demoting and evicting a streamed tile', async () => {
    vi.spyOn(globalThis.performance, 'now').mockReturnValue(1000);
    vi.spyOn(globalThis.console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
        'fetch',
        async () => new globalThis.Response(null, { status: 404 })
    );
    const f = {
        id: 'o1-0',
        height: 14,
        points: [
            [4100, 100],
            [4110, 100],
            [4110, 110],
            [4100, 110],
            [4100, 100]
        ],
        holes: []
    };
    const tiles = new Map([['8,0', Array(12).fill(f)]]);
    const world = {
        minX: 0,
        minZ: 0,
        width: 25600,
        depth: 25600,
        height: () => 5
    };
    const skin = new T.MeshLambertMaterial();
    addRegionDistanceFade(skin, true);
    const full = vi
        .fn()
        .mockReturnValueOnce(undefined)
        .mockImplementation(() => {
            const g = new T.BoxGeometry();
            g.computeBoundingSphere();
            g.setAttribute(
                'buildingBorn',
                new T.Float32BufferAttribute([0], 1)
            );
            return new T.Mesh(g, skin);
        });
    const stream = districtStream(tiles, full, skin, world, new T.Group());
    const move = (x) => stream.update({ x, y: 200, z: 250 }, 'balanced', 6000);
    move(0);
    const first = stream.group.children[0];
    expect(first.material.userData.compactDistrict).toBe(true);
    expect(first.geometry.boundingSphere.center.y).toBe(11.5);
    const freed = vi.spyOn(first.geometry, 'dispose');
    move(4000);
    expect(stream.group.children).toEqual([first]);
    move(4000);
    expect(stream.group.children).toHaveLength(1);
    expect(stream.group.children[0].material).toBe(skin);
    expect(freed).toHaveBeenCalledOnce();
    expect(stream.group.children[0].userData.districtBorn).toBe(
        first.userData.districtBorn
    );
    move(0);
    expect(stream.group.children[0].material.userData.compactDistrict).toBe(
        true
    );
    tiles.clear();
    stream.invalidate();
    move(0);
    expect(stream.group.children).toHaveLength(0);
    await new Promise((r) => globalThis.setImmediate(r));
    expect(skin.userData.edgeFlag.value).toBe(0);
    stream.dispose();
});
