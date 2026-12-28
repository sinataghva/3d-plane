import { CODE_MASK, WOOD } from './landGrid.js';
import { instancePool } from './instancePool.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Keep only the cells around the viewer. The outer margin is wider than
// the update step so the shader finishes the transition before eviction.
/** @param {import('./geography.js').Geography} world @param {Record<string,number[]|Uint32Array>} cells @param {{revision:number}} [stream] */
export function parisTrees(world, cells, stream) {
    const group = new THREE.Group(),
        range = { value: 0 };
    const crown = new THREE.IcosahedronGeometry(1, 0);
    const normal = crown.attributes.normal;
    for (let i = 0; i < normal.count; i++) {
        const point = new THREE.Vector3()
            .fromBufferAttribute(crown.attributes.position, i)
            .normalize();
        normal.setXYZ(i, point.x, point.y, point.z);
        const scale =
            1 + 0.123 * Math.sin(5 * point.x + 12 * point.z + 3 * point.y);
        crown.attributes.position.setXYZ(
            i,
            point.x * scale,
            point.y * (1 + 0.35 * (scale - 1)),
            point.z * scale
        );
    }
    crown.scale(0.4, 0.39, 0.39).translate(0, 0.63, 0);
    const trunk = new THREE.CylinderGeometry(
        0.018,
        0.029,
        0.52,
        3,
        1,
        true
    ).toNonIndexed();
    trunk.translate(0, 0.24, 0);
    const geometry = mergeGeometries([crown, trunk]);
    const pos = geometry.getAttribute('position'),
        colors = [];
    for (let i = 0; i < pos.count; i++) {
        const shade = 0.3 + 0.86 * pos.getY(i) + 0.065 * Math.cos(i * 5);
        colors.push(
            ...(i < crown.attributes.position.count
                ? [shade, shade, shade]
                : [0.57, 0.32, 0.26])
        );
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
    paint.userData.treeRange = range;
    paint.onBeforeCompile = (shader) => {
        shader.uniforms.treeRadius = range;
        shader.vertexShader =
            'uniform float treeRadius;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
            #include <begin_vertex>
            float d = length((modelViewMatrix * instanceMatrix[3]).xyz);
            transformed *= 1.0-smoothstep(treeRadius*.7,treeRadius,d);
        `
            );
    };
    const dry = world.data?.landscape === 'arid';
    const palette = (
        dry
            ? [0x697940, 0x596339, 0x718045, 0x44633f, 0x788948]
            : [0x687947, 0x53643b, 0x697e4d, 0x485e3e, 0x586c46, 0x71834d]
    ).map((c) => new THREE.Color(c));
    /** @type {Map<string, THREE.InstancedMesh>} */
    const active = new Map();
    const matrix = new THREE.Matrix4();
    const pool = instancePool(geometry, paint);
    let version = -1,
        lastX = Infinity,
        lastZ = Infinity;
    /** @param {{x:number,z:number}} camera @param {string} quality */
    function update({ x, z }, quality, scale = 1) {
        const radius =
            Math.min(1, Math.round(scale * 10) / 10) *
            (dry ? [650, 960, 1370] : [740, 1120, 1490])[
                quality === 'high' ? 2 : quality === 'low' ? 0 : 1
            ];
        if (
            version === (stream?.revision ?? 0) &&
            range.value === radius &&
            Math.hypot(x - lastX, z - lastZ) < 90
        )
            return;
        version = stream?.revision ?? 0;
        lastX = x;
        lastZ = z;
        range.value = radius;
        const keep = new Set();
        const limit = radius + 90 + Math.SQRT2 * 200;
        for (
            let i = Math.floor((x - limit) / 400);
            i <= Math.floor((x + limit) / 400);
            i++
        ) {
            for (
                let j = Math.floor((z - limit) / 400);
                j <= Math.floor((z + limit) / 400);
                j++
            ) {
                const key = i + ',' + j,
                    cell = cells[key];
                if (
                    !cell ||
                    Math.hypot(400 * i + 200 - x, 400 * j + 200 - z) > limit
                )
                    continue;
                keep.add(key);
                if (active.has(key)) continue;
                const mesh = pool.acquire(
                    cell.length,
                    i * 400 + 200,
                    j * 400 + 200
                );
                let n = 0;
                for (const raw of cell) {
                    const code = raw & CODE_MASK;
                    const street = code >= 160000,
                        p = code % 160000;
                    const u = i * 400 + (p % 400),
                        v = j * 400 + Math.floor(p / 400),
                        y = world.height(u, v);
                    if (
                        world.onRunway(u, v) ||
                        world.versailles?.local(u, v) ||
                        world.obstacle(u, v, y + 0.5)
                    )
                        continue;
                    const seed =
                        (Math.imul(u, 73856093) ^ Math.imul(v, 19349663)) >>> 0;
                    const h = street ? 5.5 + (seed % 6) : 8 + (seed % 9),
                        w =
                            h *
                            (street
                                ? 0.64
                                : raw & WOOD && seed % 4 === 0
                                  ? 0.51
                                  : 0.77 + (seed % 31) * 0.01);
                    matrix
                        .makeScale(w, h, w)
                        .setPosition(
                            u - mesh.position.x,
                            y - 0.22,
                            v - mesh.position.z
                        );
                    mesh.setMatrixAt(n, matrix);
                    mesh.setColorAt(
                        n++,
                        palette[(seed >>> 8) % palette.length]
                    );
                }
                mesh.count = n;
                group.add(mesh);
                active.set(key, mesh);
            }
        }
        for (const [key, mesh] of active)
            if (!keep.has(key)) {
                group.remove(mesh);
                pool.release(mesh);
                active.delete(key);
            }
    }
    return { group, update };
}
