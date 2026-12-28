import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createShipTraffic } from './shipTraffic.js';

it('shares six shipping meshes and returns to detail after an extended absence', async () => {
    // Exercise the runtime GLBs without fetching anything from a server.
    const loader = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async function (url) {
            const bytes = await readFile('public/maritime/' + basename(url));
            return this.parseAsync(
                bytes.buffer.slice(
                    bytes.byteOffset,
                    bytes.byteOffset + bytes.byteLength
                ),
                ''
            );
        });
    let fleet;
    try {
        const level = -12;
        fleet = await createShipTraffic(96, level);
        const { group, ships } = fleet;
        const eye = new Vector3(ships[0].x, level + 110, ships[0].z);
        const update = (night = 0) => fleet.update(eye, 704, false, night);
        update();
        update();
        expect(group.children).toHaveLength(8);
        expect(fleet.stats().wakes).toBeGreaterThan(0);
        expect(fleet.stats().shipLights).toBe(0);
        expect(group.position.y).toBe(level);
        const initial = ships[0].x;
        const storage = fleet.stats().shipBytes;
        const close = group.getObjectByName('tanker LOD0');
        const mid = group.getObjectByName('tanker LOD1');
        expect(close.count).toBeGreaterThan(0);
        expect(mid.geometry.index.count).toBeLessThan(
            close.geometry.index.count / 5
        );
        eye.y = level + 1200;
        update(1);
        expect(fleet.stats().shipLights).toBeGreaterThan(0);
        expect(close.count).toBeGreaterThan(0);
        expect(mid.count).toBeGreaterThan(0);
        const fade = (mesh) => mesh.geometry.attributes.shipDetail.getX(0);
        expect(fade(close)).toBeGreaterThan(0);
        expect(fade(close)).toBeLessThan(1);
        expect(fade(mid)).toEqual(fade(close));
        eye.y = level + 30000;
        fleet.advance(3600);
        update();
        expect(fleet.stats().shipsInRange).toBe(0);
        expect(group.children.every((m) => !m.visible)).toBe(true);
        expect(ships[0].x).not.toBe(initial);
        eye.set(ships[0].x, level + 50, ships[0].z);
        update();
        expect(close.visible).toBe(true);
        expect(fleet.stats().shipBytes).toBe(storage);
        fleet.reset();
        update();
        expect(ships[0].x).toBe(initial);
        expect(loader).toHaveBeenCalledTimes(2);
    } finally {
        fleet?.dispose();
        loader.mockRestore();
    }
});
