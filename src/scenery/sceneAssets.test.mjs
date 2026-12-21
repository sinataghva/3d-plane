import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { stadiumBowlPoint } from './azadiStadium.js';
import { detailScale, focalPixels } from './projectedDetail.js';

async function asset(key) {
    const bytes = readFileSync(
        new URL('../../public/scenery/' + key + '.glb', import.meta.url)
    );
    const { scene } = await new GLTFLoader().parseAsync(
        bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength
        ),
        ''
    );
    return scene;
}
test('shed panels rise from both eaves towards one continuous ridge', async () => {
    const model = await asset('shed');
    for (const side of [-1, 1]) {
        const p = model.getObjectByName('roof' + side).geometry.attributes
            .position;
        for (const x of [-16, -8, 0, 8, 16]) {
            const ridge = [],
                edge = [];
            for (let i = 0; i < p.count; i++) {
                if (Math.abs(p.getX(i) - x) > 0.12) continue;
                const z = side * p.getZ(i);
                if (Math.abs(z) < 0.25) ridge.push(p.getY(i));
                if (z > 10.9) edge.push(p.getY(i));
            }
            expect(Math.max(...edge)).toBeGreaterThan(7.5);
            expect(Math.min(...ridge)).toBeLessThan(11);
            expect(Math.min(...ridge) - Math.max(...edge)).toBeGreaterThan(2);
        }
        expect(model.getObjectByName('gable' + side)).toBeDefined();
        expect(model.getObjectByName('wall' + side)).toBeDefined();
    }
});
test('both stadium meshes have outward-tapering white panels on each tier', async () => {
    for (const key of ['stadium', 'stadium-far']) {
        const mesh = (await asset(key)).getObjectByName('base');
        mesh.updateMatrixWorld(true);
        // Look down on the first seating block next to the end of the track.
        function white(angle, depth) {
            const [x, z] = stadiumBowlPoint(angle, depth);
            const [hit] = new Raycaster(
                new Vector3(x, 80, z),
                new Vector3(0, -1, 0)
            ).intersectObject(mesh);
            return mesh.geometry.attributes.color.getX(hit.face.a) > 0.8;
        }
        for (const [base, middle, beyond] of [
            [0.05, 0.22, 0.39],
            [0.57, 0.65, 0.85]
        ]) {
            expect(white(0.1, base), key).toBe(true);
            expect(white(0.05, base), key).toBe(true);
            expect(white(0.1, middle), key).toBe(true);
            expect(white(0.05, middle), key).toBe(false);
            expect(white(0.1, beyond), key).toBe(false);
        }
    }
});
test('all distant landmarks have fewer triangles and preserve world scale', async () => {
    for (const key of [
        'azadi',
        'stadium',
        'tabiat',
        'milad',
        'eiffel',
        'sacre',
        'notre',
        'pyramid',
        'triomphe'
    ]) {
        const [hi, lo] = await Promise.all([asset(key), asset(key + '-far')]);
        const [a, b] = [hi, lo].map((s) => s.getObjectByName('base').geometry);
        expect(b.index.count, key).toBeLessThan(a.index.count);
        expect(
            b.boundingBox.min.distanceTo(a.boundingBox.min),
            key
        ).toBeLessThan(a.boundingSphere.radius * 0.06);
        expect(
            b.boundingBox.max.distanceTo(a.boundingBox.max),
            key
        ).toBeLessThan(a.boundingSphere.radius * 0.06);
    }
});
test('projected detail accounts for zoom and render height without unbounded tile demand', () => {
    const camera = new PerspectiveCamera(75, 1, 1, 1000);
    const old = focalPixels(camera, { height: 1080 });
    camera.zoom = 3;
    camera.updateProjectionMatrix();
    expect(focalPixels(camera, { height: 720 })).toBeCloseTo(old * 2);
    expect(detailScale(old)).toBeCloseTo(1);
    expect(detailScale(old * 30)).toBe(1.24);
    expect(detailScale(old * 0.1)).toBe(0.84);
});
