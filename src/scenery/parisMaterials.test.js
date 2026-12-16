import { expect, test } from 'vitest';
import * as THREE from 'three';
import { addBuildingWindowShader } from './buildingLights.js';
import { addRegionDistanceFade, updateRegionDetail } from './regionDetail.js';
import {
    addParisBuildingDetail,
    parisBuildingStyle,
    parisRoofCoordinates
} from './parisMaterials.js';

test('Paris palettes repeat after eviction and keep utility façades unglazed', () => {
    const f = {
        id: 'w31495',
        height: 20,
        kind: 'building',
        name: '',
        line: false,
        points: [],
        holes: []
    };
    const style = parisBuildingStyle(f, 1400, 130, 800);
    expect(style).toEqual(parisBuildingStyle({ ...f }, 1400, 130, 800));
    expect(style).toMatchObject({ pitched: true, windows: true });
    expect(
        parisBuildingStyle({ ...f, buildingType: 'warehouse' }, 0, 0, 500)
    ).toMatchObject({ pitched: false, windows: false });
    expect(parisBuildingStyle({ ...f, height: 75 }, 0, 0, 500).pitched).toBe(
        false
    );
});

test('roof shading follows the longest side across triangles and courtyard holes', () => {
    const points = [
        [0, 0],
        [0, 30],
        [10, 30],
        [10, 0],
        [4, 12],
        [4, 15],
        [6, 14]
    ];
    const coords = parisRoofCoordinates(points, 4, true);
    expect(coords[0]).toEqual([0, 5, -2005]);
    expect(coords[1]).toEqual([30, 5, -2005]);
    expect(coords[4]).toEqual([12, 1, -2005]);
    expect(coords[6]).toEqual([14, -1, -2005]);
    expect(
        parisRoofCoordinates(points, 4, false).every((v) => v[2] === -2000)
    ).toBe(true);
    expect(
        parisRoofCoordinates(
            [
                [3, 5],
                [3, 5],
                [3, 5]
            ],
            3,
            true
        )
            .flat()
            .every(Number.isFinite)
    ).toBe(true);
});

test('Paris details preserve night lighting, fade with distance and switch off on Low', () => {
    const m = new THREE.MeshLambertMaterial();
    addBuildingWindowShader(m);
    addRegionDistanceFade(m);
    addParisBuildingDetail(m);
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
    mesh.name = 'Buildings · spatial batch';
    group.add(mesh);
    const shader = /** @type {THREE.WebGLProgramParametersWithUniforms} */ ({
        ...THREE.ShaderLib.lambert,
        uniforms: {}
    });
    m.onBeforeCompile(shader, /** @type {THREE.WebGLRenderer} */ ({}));
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance +=');
    expect(shader.fragmentShader).toContain('smoothstep(parisDetailRange.x');
    expect(shader.fragmentShader).toContain('smoothstep(0.34, 0.49');
    expect(shader.uniforms.townNightIntensity).toBe(
        m.userData.townNightIntensity
    );
    for (const [quality, range] of /** @type {const} */ ([
        ['low', [0, 0]],
        ['balanced', [400, 800]],
        ['high', [600, 1200]]
    ])) {
        updateRegionDetail(group, new THREE.Vector3(), quality);
        expect(shader.uniforms.parisDetailRange.value).toEqual(range);
    }
});
