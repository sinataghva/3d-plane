import { expect, it } from 'vitest';
import * as THREE from 'three';
import { addRegionDistanceFade, updateRegionDetail } from './regionDetail.js';
import { addBuildingWindowShader } from './buildingLights.js';

it('bounds Tehran building visibility and shadows without changing other regions', () => {
    const group = new THREE.Group();
    const material = new THREE.MeshLambertMaterial();
    addBuildingWindowShader(material);
    addRegionDistanceFade(material);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material);
    mesh.geometry.translate(5000, 0, 0);
    mesh.geometry.computeBoundingSphere();
    mesh.name = 'Buildings · spatial batch';
    group.add(mesh);
    const camera = new THREE.Vector3();
    updateRegionDetail(group, camera, 'low');
    expect(mesh.visible).toBe(false);
    updateRegionDetail(group, camera, 'balanced');
    expect(mesh.visible).toBe(true);
    expect(mesh.castShadow).toBe(false);
    expect(material.userData.regionDetailRange.value).toBe(6000);
    camera.x = 4500;
    updateRegionDetail(group, camera, 'high');
    expect(mesh.castShadow).toBe(true);
    mesh.material = new THREE.MeshLambertMaterial();
    camera.x = 50000;
    updateRegionDetail(group, camera, 'low');
    expect(mesh.visible).toBe(true);
});

it('releases distant Paris geometry and rebuilds it on returning to the same tile', async () => {
    const { createParisBuildingStream } =
        await import('./parisBuildingStream.js');
    const material = new THREE.MeshBasicMaterial();
    const tiles = new Map([
        ['0,0', []],
        ['60,0', []]
    ]);
    let builds = 0,
        releases = 0;
    const stream = createParisBuildingStream(tiles, () => {
        builds++;
        const geometry = new THREE.BoxGeometry();
        geometry.addEventListener('dispose', () => releases++);
        return new THREE.Mesh(geometry, material);
    });
    for (let i = 0; i < 10; i++) {
        const position = { x: i % 2 ? 30000 : 0, z: 0 };
        stream.update(position, 'low');
        stream.update(position, 'low');
        expect(stream.group.children.length).toBe(1);
    }
    expect(builds).toBe(10);
    expect(releases).toBe(9);
});

it('switches the shadows of resident Paris blocks without rebuilding them', async () => {
    const { createParisBuildingStream } =
        await import('./parisBuildingStream.js');
    const stream = createParisBuildingStream(
        new Map([['0,0', []]]),
        () => new THREE.Mesh()
    );
    const camera = { x: 0, z: 0 };
    stream.update(camera, 'low');
    const block = stream.group.children[0];
    expect(block.castShadow).toBe(false);
    for (const quality of ['high', 'low', 'balanced']) {
        stream.update(camera, quality);
        expect(stream.group.children[0]).toBe(block);
        expect(block.castShadow).toBe(quality !== 'low');
    }
});

it('preloads streamed Tehran blocks beyond their fade range, then evicts them', async () => {
    const { createParisBuildingStream } =
        await import('./parisBuildingStream.js');
    const stream = createParisBuildingStream(new Map([['12,0', []]]), () => {
        const geometry = new THREE.BoxGeometry(10, 10, 10).translate(
            6250,
            0,
            0
        );
        geometry.computeBoundingSphere();
        return new THREE.Mesh(geometry);
    });
    stream.update({ x: 0, z: 0 }, 'balanced', 6000);
    expect(stream.group.children.length).toBe(1);
    stream.update({ x: 0, z: 0 }, 'balanced', 6000);
    expect(stream.group.children[0].visible).toBe(false);
    stream.update({ x: 500, z: 0 }, 'balanced', 6000);
    expect(stream.group.children[0].visible).toBe(true);
    stream.update({ x: -3000, z: 0 }, 'balanced', 6000);
    expect(stream.group.children.length).toBe(0);
});
