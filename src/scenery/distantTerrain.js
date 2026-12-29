import * as THREE from 'three';
import { CELLS, PARENT, STRIDE, triangleHeight } from './terrainFormat.js';
import { FADE_END, RELIEF_START, RELIEF_END } from '../rendering/visibility.js';

// A fixed, page-aligned lattice. Each coarse triangle has the same diagonal as
// the local terrain. The outermost local posts land on this surface exactly.
const span = CELLS * 64;
const cells = CELLS / PARENT;
const step = span / cells;
const radius = Math.ceil(FADE_END / span);
const side = radius * 2 + 1;
const posts = side * cells + 1;

/** @typedef {{minX:number,minZ:number,width:number,depth:number}} Bounds */
/** @param {Bounds} bounds @param {(x:number,z:number)=>number} height */
export function reliefGrid(bounds, height) {
    const { minX, minZ, width, depth } = bounds;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(
        new Float32Array(posts ** 2 * 3),
        3
    );
    const uv = new THREE.BufferAttribute(new Float32Array(posts ** 2 * 2), 2);
    const faces = new THREE.BufferAttribute(
        new Uint16Array((posts - 1) ** 2 * 6),
        1
    );
    const normal = new THREE.BufferAttribute(
        new Float32Array(posts ** 2 * 3),
        3
    );
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', uv);
    geometry.setIndex(faces);
    const patch = new Float32Array(STRIDE ** 2);
    /** @param {THREE.BufferGeometry} g @param {number} tx @param {number} tz */
    function bake(g, tx, tz) {
        let attr = g.getAttribute('reliefHeight');
        if (!attr) {
            attr = new THREE.BufferAttribute(
                new Float32Array((CELLS + 1) ** 2),
                1
            );
            g.setAttribute('reliefHeight', attr);
        }
        for (let j = 0; j <= cells; j++)
            for (let i = 0; i <= cells; i++)
                patch[(j + 1) * STRIDE + i + 1] = height(
                    tx * span + i * step,
                    tz * span + j * step
                );
        for (let j = 0, k = 0; j <= CELLS; j++)
            for (let i = 0; i <= CELLS; i++)
                attr.setX(k++, triangleHeight(patch, i / PARENT, j / PARENT));
        attr.needsUpdate = true;
    }

    // Cache one block of indices per page. Admission, eviction and held
    // cameras only change the holes in this mesh, never the relief samples.
    const blocks = new Uint16Array(faces.array.length);
    const blockSize = 6 * cells * cells;
    for (let t = 0, k = 0; t < side * side; t++) {
        const base = (Math.floor(t / side) * posts + (t % side)) * cells;
        for (let j = 0; j < cells; j++)
            for (let i = 0; i < cells; i++) {
                const a = base + j * posts + i,
                    b = a + posts;
                blocks[k++] = a;
                blocks[k++] = b;
                blocks[k++] = a + 1;
                blocks[k++] = a + 1;
                blocks[k++] = b;
                blocks[k++] = b + 1;
            }
    }
    const occupied = new Uint8Array(side * side);
    const origin = new THREE.Vector3();
    const eye = new THREE.Vector2();
    let left = NaN,
        top = NaN;
    /** @param {{x:number,z:number}} p @param {(tx:number,tz:number)=>boolean} visible */
    function update(p, visible) {
        eye.set(p.x - minX, p.z - minZ);
        const x0 = Math.floor(eye.x / span) - radius,
            z0 = Math.floor(eye.y / span) - radius;
        const moved = x0 !== left || z0 !== top;
        if (moved) {
            left = x0;
            top = z0;
            origin.set(minX + left * span, 0, minZ + top * span);
            for (let j = 0, k = 0; j < posts; j++)
                for (let i = 0; i < posts; i++, k++) {
                    const x = left * span + i * step,
                        z = top * span + j * step;
                    position.setXYZ(k, i * step, height(x, z), j * step);
                    uv.setXY(k, x / width, 1 - z / depth);
                }
            position.needsUpdate = uv.needsUpdate = true;
            // Keep normals independent of which neighbours have arrived.
            // Central differences avoid walking all 56,448 faces every crossing.
            for (let j = 0, k = 0; j < posts; j++)
                for (let i = 0; i < posts; i++, k++) {
                    const x =
                        i === 0 || i === posts - 1
                            ? 0
                            : position.getY(k - 1) - position.getY(k + 1);
                    const z =
                        j === 0 || j === posts - 1
                            ? 0
                            : position.getY(k - posts) -
                              position.getY(k + posts);
                    const y = 2 * step,
                        inv = 1 / Math.sqrt(x * x + y * y + z * z);
                    normal.setXYZ(k, x * inv, y * inv, z * inv);
                }
            normal.needsUpdate = true;
        }
        let dirty = moved;
        for (let t = 0; t < occupied.length; t++) {
            const skip = Number(
                visible(left + (t % side), top + Math.floor(t / side))
            );
            if (occupied[t] !== skip) dirty = true;
            occupied[t] = skip;
        }
        if (!dirty) return;
        let len = 0;
        for (let t = 0; t < occupied.length; t++) {
            if (occupied[t]) continue;
            const start = t * blockSize;
            faces.array.set(blocks.subarray(start, start + blockSize), len);
            len += blockSize;
        }
        geometry.setDrawRange(0, len);
        faces.needsUpdate = true;
    }
    return { geometry, origin, eye, bake, update };
}

/** @param {import('./geography.js').Geography} world
 * @param {THREE.MeshLambertMaterial} material @param {HTMLImageElement | ImageBitmap} image */
export function createDistantTerrain(world, material, image) {
    const { width, depth, minX, minZ, baseElevation } = world;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Cannot prepare terrain overview');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    // The maritime chart uses blue water. A visual mask keeps the coarse
    // DEM from pulling the sea up cliffs. It never feeds collision or flight.
    const sea = new Uint8Array(Math.ceil((canvas.width * canvas.height) / 8));
    if (world.elevationStream?.grid.shore) {
        const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < rgba.length / 4; i++)
            if (rgba[4 * i + 2] > rgba[4 * i] + 12) sea[i >> 3] |= 1 << (i & 7);
    }
    const grid = reliefGrid(world, (x, z) => {
        const i = THREE.MathUtils.clamp(
            Math.floor((x / width) * canvas.width),
            0,
            canvas.width - 1
        );
        const j = THREE.MathUtils.clamp(
            Math.floor((z / depth) * canvas.height),
            0,
            canvas.height - 1
        );
        const bit = i + j * canvas.width;
        if (sea[bit >> 3] & (1 << (bit & 7))) return -baseElevation;
        return world.overviewHeight(x + minX, z + minZ) - baseElevation;
    });
    const mesh = new THREE.Mesh(
        grid.geometry,
        new THREE.MeshLambertMaterial({ map })
    );
    mesh.name = 'Distant terrain';
    mesh.frustumCulled = false;
    const span = new THREE.Vector2(width, depth);
    material.userData.relief = { map, span, eye: grid.eye };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, {
            reliefMap: { value: map },
            reliefSpan: { value: span },
            reliefEye: { value: grid.eye }
        });
        shader.vertexShader =
            `attribute float reliefHeight;
            uniform vec2 reliefSpan, reliefEye;
            varying float reliefMix;\n` +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
                #include <begin_vertex>
                vec2 offsetXZ = vec2(uv.x, 1.0-uv.y)*reliefSpan-reliefEye;
                reliefMix = smoothstep(${RELIEF_START}.0, ${RELIEF_END}.0, length(offsetXZ));
                transformed.y = mix(transformed.y, reliefHeight, reliefMix);`
            );
        shader.fragmentShader =
            'uniform sampler2D reliefMap; varying float reliefMix;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
                #include <color_fragment>
                diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(reliefMap, vMapUv).rgb, reliefMix);`
            );
    };
    return {
        mesh,
        bake: grid.bake,
        /** @param {{x:number,z:number}} eye @param {(x:number,z:number)=>boolean} visible */
        update(eye, visible) {
            grid.update(eye, visible);
            mesh.position.copy(grid.origin);
        },
        dispose() {
            mesh.geometry.dispose();
            mesh.material.dispose();
            map.dispose();
        }
    };
}
