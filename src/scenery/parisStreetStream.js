import { batchDistanceSq } from './localBatch.js';
import { schedulePage } from './pageScheduler.js';
import { ROAD_BLEND_START } from './roadSurface.js';
import * as THREE from 'three';

const ranges = { low: 450, balanced: 900, high: 1380 };
const palette = [0x898987, 0xb5af9e].map((hex) => {
    const color = new THREE.Color(hex);
    return color.toArray().map((c) => Math.round(c * 255));
});

/** Decode terrain-clipped indexed ribbons baked by pack-paris-streets.mjs.
 * @param {ArrayBuffer} bytes @param {number} ox @param {number} oz
 * @param {number} sx @param {number} sz @param {THREE.Material} material
 * @param {import('./geography.js').Geography} world */
function streetCells(bytes, ox, oz, sx, sz, material, world) {
    const header = new Uint32Array(bytes, 0, 17),
        count = header[0];
    const packed = new Int16Array(bytes, header.byteLength, count * 4);
    let minY = Infinity,
        maxY = -Infinity;
    const positions = new Float32Array(count * 3);
    const colors = new Uint8Array(count * 3);
    const normals = new Int8Array(count * 3);
    for (let i = 0; i < count; i++) {
        const j = i * 4,
            k = i * 3;
        positions[k] = packed[j] / 10;
        positions[k + 1] = packed[j + 1] / 50 + (packed[j + 3] ? 0.035 : 0.06);
        positions[k + 2] = packed[j + 2] / 10;
        minY = Math.min(minY, positions[k + 1]);
        maxY = Math.max(maxY, positions[k + 1]);
        normals[k + 1] = 127;
        colors.set(palette[packed[j + 3]], k);
    }
    const offset = header.byteLength + count * 8;
    const indices =
        count > 65535
            ? new Uint32Array(bytes, offset)
            : new Uint16Array(bytes, offset);
    // The exported paths follow the old hillside. Drop only the triangles
    // replaced by the gardens, keeping the pack's cell offsets intact.
    for (const garden of [world.trocadero, world.invalides, world.versailles])
        if (
            garden &&
            garden.mask.some(
                ([x, z]) =>
                    x >= ox - 1 &&
                    x <= ox + sx + 1 &&
                    z >= oz - 1 &&
                    z <= oz + sz + 1
            )
        ) {
            for (let i = 0; i < indices.length; i += 3) {
                const a = indices[i] * 3,
                    b = indices[i + 1] * 3,
                    c = indices[i + 2] * 3;
                const x = (positions[a] + positions[b] + positions[c]) / 3;
                const z =
                    (positions[a + 2] + positions[b + 2] + positions[c + 2]) /
                    3;
                if (garden.height(ox + x, oz + z) !== undefined)
                    indices[i + 1] = indices[i + 2] = indices[i];
            }
        }
    const position = new THREE.BufferAttribute(positions, 3);
    const normal = new THREE.BufferAttribute(normals, 3, true);
    const color = new THREE.BufferAttribute(colors, 3, true);
    const group = new THREE.Group();
    let first = 0;
    // Combine each contiguous row of the pack into one draw. The shader
    // still fades every fragment by its own distance from the camera.
    for (let i = 0; i < 16; i += 4) {
        const length =
            header[i + 1] + header[i + 2] + header[i + 3] + header[i + 4];
        if (!length) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        geometry.setAttribute('color', color);
        geometry.setIndex(
            new THREE.BufferAttribute(
                indices.subarray(first, first + length),
                1
            )
        );
        first += length;
        // Cell borders coincide with terrain triangle boundaries in the export.
        const center = new THREE.Vector3(
            sx / 2,
            (minY + maxY) / 2,
            ((Math.floor(i / 4) + 0.5) * sz) / 4
        );
        geometry.boundingSphere = new THREE.Sphere(
            center,
            Math.hypot(sx / 2 + 1, sz / 8 + 1, (maxY - minY) / 2)
        );
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(ox, 0, oz);
        mesh.renderOrder = -2;
        group.add(mesh);
    }
    return group;
}

/** @param {import('./geography.js').Geography} world */
export function createParisStreetStream(world) {
    const group = new THREE.Group();
    group.name = 'Paris local streets';
    const sx = world.width / 32,
        sz = world.depth / 32;
    const url =
        import.meta.env.BASE_URL +
        (world.data?.supplementalStreets ?? 'paris-detail/streets') +
        '/';
    const budget = world.data?.city?.budget;
    const focus = { value: new THREE.Vector3() },
        range = { value: ranges.high };
    const material = new THREE.MeshLambertMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2
    });
    material.userData.roadBlend = { range };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.streetFocus = focus;
        shader.uniforms.streetRange = range;
        shader.vertexShader =
            'varying vec3 streetPosition;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nstreetPosition=(modelMatrix * vec4(position,1.)).xyz;'
            );
        shader.fragmentShader =
            'varying vec3 streetPosition; uniform vec3 streetFocus; uniform float streetRange;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                '#include <color_fragment>\nfloat d=distance(streetPosition,streetFocus); if(d>=streetRange) discard; diffuseColor.a*=1.-smoothstep(streetRange*' +
                    ROAD_BLEND_START +
                    ',streetRange,d);'
            );
    };
    /** @typedef {{key:string,x:number,z:number,controller:AbortController,mesh?:THREE.Group,paint?:THREE.MeshLambertMaterial,lease?:import("./sceneryBudget.js").Lease,bytes?:ArrayBuffer,loading:boolean,retry:number}} Pack */
    /** @type {Map<string,Pack>} */ const packs = new Map();
    /** @type {Set<string>|undefined} */ let available;
    let manifestLoading = false,
        retryManifest = 0,
        scan = 0;
    const lifetime = new AbortController();
    async function manifest() {
        manifestLoading = true;
        try {
            const { signal } = lifetime;
            available = new Set(
                await schedulePage('detail', signal, async () => {
                    const response = await fetch(url + 'index.json', {
                        signal
                    });
                    if (!response.ok) throw Error();
                    return response.json();
                })
            );
        } catch {
            retryManifest = performance.now() + 5000;
        } finally {
            manifestLoading = false;
        }
    }
    async function load(/** @type {Pack} */ p) {
        p.loading = true;
        try {
            const { signal } = p.controller;
            let bytes = await schedulePage('detail', signal, async () => {
                const res = await fetch(url + p.key + '.gz', { signal });
                if (!res.ok) throw Error();
                return res.arrayBuffer();
            });
            const header = new Uint8Array(bytes, 0, 2);
            if (header[0] === 31 && header[1] === 139)
                bytes = await new Response(
                    new Blob([bytes])
                        .stream()
                        .pipeThrough(new DecompressionStream('gzip'))
                ).arrayBuffer();
            if (p.controller.signal.aborted) return;
            // Decoded vertex/index arrays and GPU copies coexist with the
            // packed source during upload. A denied tile keeps its base paint.
            if (budget) {
                p.lease = budget.reserve(
                    5 * bytes.byteLength,
                    bytes.byteLength,
                    true
                );
                if (!p.lease) {
                    p.retry = performance.now() + 800;
                    return;
                }
            }
            p.bytes = bytes;
        } catch {
            p.retry = performance.now() + 5000;
        } finally {
            p.loading = false;
        }
    }
    function drop(/** @type {Pack} */ p) {
        p.controller.abort();
        if (p.mesh) {
            group.remove(p.mesh);
            for (const cell of p.mesh.children)
                if (cell instanceof THREE.Mesh) cell.geometry.dispose();
        }
        p.paint?.dispose();
        p.lease?.release();
        packs.delete(p.key);
    }
    return {
        group,
        /** @param {{x:number,y:number,z:number}} pos @param {string} quality @param {number} dt */
        update(pos, quality, dt, scale = 1) {
            if (!available) {
                if (!manifestLoading && performance.now() >= retryManifest)
                    void manifest();
                return;
            }
            const radius =
                (ranges[/** @type {keyof typeof ranges} */ (quality)] ??
                    ranges.high) * scale;
            focus.value.set(pos.x, pos.y, pos.z);
            scan -= dt;
            if (scan <= 0 || range.value !== radius) {
                range.value = radius;
                scan = 0.15;
                const wanted = new Set();
                if (pos.y - world.height(pos.x, pos.z) < radius + 220) {
                    const reach = radius + 220;
                    for (
                        let z = Math.max(
                            0,
                            Math.floor((pos.z - reach - world.minZ) / sz)
                        );
                        z <=
                        Math.min(
                            31,
                            Math.floor((pos.z + reach - world.minZ) / sz)
                        );
                        z++
                    )
                        for (
                            let x = Math.max(
                                0,
                                Math.floor((pos.x - reach - world.minX) / sx)
                            );
                            x <=
                            Math.min(
                                31,
                                Math.floor((pos.x + reach - world.minX) / sx)
                            );
                            x++
                        ) {
                            const key = x + '-' + z;
                            if (!available.has(key)) continue;
                            const ox = world.minX + x * sx,
                                oz = world.minZ + z * sz;
                            const dx = Math.max(ox - pos.x, pos.x - ox - sx, 0),
                                dz = Math.max(oz - pos.z, pos.z - oz - sz, 0);
                            if (dx * dx + dz * dz > reach * reach) continue;
                            wanted.add(key);
                            if (!packs.has(key))
                                packs.set(key, {
                                    key,
                                    x: ox,
                                    z: oz,
                                    controller: new AbortController(),
                                    loading: false,
                                    retry: 0
                                });
                        }
                }
                for (const p of packs.values()) if (!wanted.has(p.key)) drop(p);
            }
            let loading = 0;
            /** @type {Pack|undefined} */ let ready, next;
            const score = (/** @type {Pack} */ p) =>
                (pos.x - p.x - sx / 2) ** 2 + (pos.z - p.z - sz / 2) ** 2;
            for (const p of packs.values()) {
                if (p.mesh) {
                    if (p.paint)
                        p.paint.opacity = Math.min(
                            1,
                            p.paint.opacity + dt / 0.55
                        );
                    for (const cell of p.mesh.children) {
                        if (!(cell instanceof THREE.Mesh)) continue;
                        const sphere = cell.geometry.boundingSphere;
                        cell.visible =
                            batchDistanceSq(
                                sphere.center,
                                cell.position,
                                focus.value
                            ) <
                            (radius + sphere.radius) ** 2;
                    }
                    continue;
                }
                if (p.loading) loading++;
                else if (p.bytes) {
                    if (!ready || score(p) < score(ready)) ready = p;
                } else if (
                    performance.now() >= p.retry &&
                    (!next || score(p) < score(next))
                )
                    next = p;
            }
            if (next && loading < 2) void load(next);
            if (ready?.bytes) {
                const paint = material.clone();
                paint.userData.roadBlend = material.userData.roadBlend;
                paint.onBeforeCompile = material.onBeforeCompile;
                paint.opacity = 0;
                ready.paint = paint;
                ready.mesh = streetCells(
                    ready.bytes,
                    Math.round(ready.x),
                    Math.round(ready.z),
                    sx,
                    sz,
                    paint,
                    world
                );
                ready.bytes = undefined;
                ready.lease?.ready();

                group.add(ready.mesh);
            }
        },
        dispose() {
            lifetime.abort();
            for (const p of packs.values()) drop(p);
            material.dispose();
        }
    };
}
