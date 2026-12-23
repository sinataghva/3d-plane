import * as THREE from 'three';
import { unpackBuilding } from './compactBuilding.js';
import { buildingBase } from './buildingFoundation.js';
import { tehranBuildingStyle } from './tehranBuildingStyle.js';
import { addRegionDistanceFade } from './regionDetail.js';
import { cityPath, unpack } from './cityStream.js';
/** @typedef {import('./geography.js').GeoFeature[]} Features */
/** @typedef {import('./cityStream.js').Position} Position */

// Publish whole 500 m batches, keeping the previous mesh while its
// replacement is built. Preload windows before a storey covers a pixel.
/** @param {Map<string,Features>} tiles @param {(features:Features,deadline:number)=>THREE.Mesh|undefined} full @param {THREE.MeshLambertMaterial} skin @param {import('./geography.js').Geography} world @param {THREE.Group} root */
export function districtStream(tiles, full, skin, world, root) {
    const group = new THREE.Group();
    /** @type {Map<string,THREE.Mesh>} */
    const meshes = new Map();
    group.name = 'Tehran neighbourhoods';
    const proxy = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        flatShading: true
    });
    addRegionDistanceFade(proxy, true);

    const layer = edgeLayer(root, meshes, skin.userData);
    const px = { value: 560 };
    for (const m of [skin, proxy]) {
        m.userData.districtPixels = px;
        m.userData.edgeFlag = layer.flag;
        m.userData.compactDistrict = m === proxy;
    }

    /** @type {WeakMap<Features,{v:number[],c:number[],ix:number[],sz:number[],i:number}>} */
    const jobs = new WeakMap();

    /** @param {Features} list @param {number} deadline */
    function compact(list, deadline) {
        let job = jobs.get(list);
        if (!job) {
            job = { v: [], c: [], ix: [], sz: [], i: 0 };
            jobs.set(list, job);
        }
        const { v, c, ix, sz } = job;
        const roof = new THREE.Color(),
            wall = new THREE.Color();
        while (job.i < list.length) {
            const f = unpackBuilding(list[job.i++]),
                style = tehranBuildingStyle(f);
            const base = buildingBase(f, world),
                height = f.height || 8,
                top = base + height;
            roof.setHex(style.roof);
            wall.setHex(style.wall);
            const rings = [f.points, ...f.holes].map((r) =>
                r.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, z))
            );
            const faces = THREE.ShapeUtils.triangulateShape(
                rings[0],
                rings.slice(1)
            );
            const size = Math.max(
                height,
                Math.sqrt(Math.abs(THREE.ShapeUtils.area(rings[0]))) * 0.68
            );
            const first = v.length / 3;
            for (const [a, b, d] of faces)
                ix.push(first + 3 * d, first + 3 * b, first + 3 * a);
            for (const ring of rings) {
                const start = v.length / 3;
                const bottoms = ring.map(
                    (p) => Math.min(base, world.height(p.x, p.y)) - 1
                );
                for (let i = 0; i < ring.length; i++) {
                    const p = ring[i],
                        j = start + 3 * i,
                        k = start + 3 * ((i + 1) % ring.length);
                    const low = Math.min(
                        bottoms[i],
                        bottoms[(i + 1) % ring.length],
                        bottoms[(i + ring.length - 1) % ring.length]
                    );
                    v.push(p.x, top, p.y, p.x, low, p.y, p.x, top, p.y);
                    for (const [
                        color,
                        factor
                    ] of /** @type {[THREE.Color,number][]} */ ([
                        [roof, 1],
                        [wall, 0.6],
                        [wall, 1]
                    ]))
                        c.push(
                            Math.round(255 * color.r * factor),
                            Math.round(255 * color.g * factor),
                            Math.round(255 * color.b * factor),
                            255
                        );
                    ix.push(j + 1, k + 1, k + 2, j + 1, k + 2, j + 2);
                    sz.push(size, size, size);
                }
            }
            if (job.i % 12 === 0 && performance.now() >= deadline) return;
        }
        jobs.delete(list);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.setAttribute('color', new THREE.Uint8BufferAttribute(c, 4, true));
        g.setAttribute('districtSize', new THREE.Float32BufferAttribute(sz, 1));
        g.setAttribute(
            'buildingBorn',
            new THREE.BufferAttribute(new Float32Array(sz.length), 1)
        );
        g.setIndex(ix);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, proxy);
        m.receiveShadow = true;
        m.name = 'Compact district';
        return m;
    }
    let last = '',
        dirty = true,
        cycle = 0;
    /** @type {{id:string,x:number,z:number}[]} */
    let wanted = [];
    /** @type {{id:string,near:boolean,priority:number}[]} */
    let queue = [];
    /** @param {THREE.Mesh} m */
    function drop(m) {
        group.remove(m);
        m.geometry.dispose();
    }
    /** @param {Position} p @param {string} quality */
    function update(p, quality, range = 6000) {
        proxy.userData.buildingClock.value = skin.userData.buildingClock.value;
        skin.userData.regionDetailRange.value =
            proxy.userData.regionDetailRange.value = range;
        px.value = root.userData.focalPixels || 560;
        const x = Math.floor(p.x / 500),
            z = Math.floor(p.z / 500),
            R = Math.ceil(range / 500 + Math.SQRT2);
        const key = x + ',' + z + '/' + R;
        if (dirty || last !== key || cycle++ % 10 === 0) {
            if (dirty || last !== key) {
                dirty = false;
                last = key;
                const keep = new Set();
                wanted = [];
                for (let i = -R; i <= R; i++)
                    for (let j = -R; j <= R; j++) {
                        if (i * i + j * j > R * R) continue;
                        const id = x + i + ',' + (z + j);
                        if (!tiles.has(id)) continue;
                        keep.add(id);
                        wanted.push({
                            id,
                            x: (x + i + 0.5) * 500,
                            z: (z + j + 0.5) * 500
                        });
                    }
                for (const [id, m] of meshes)
                    if (!keep.has(id)) {
                        drop(m);
                        meshes.delete(id);
                    }
            }
            queue = [];
            const threshold = Math.max(2340, (px.value * 3.2) / 1.1 + 760);
            for (const tile of wanted) {
                const { id } = tile,
                    d = Math.hypot(tile.x - p.x, tile.z - p.z),
                    m = meshes.get(id);
                const near = d < threshold + (m?.material === skin ? 520 : 0);
                if (!m || (m.material === skin) !== near)
                    queue.push({
                        id,
                        near,
                        priority: d + (m && !near ? 4200 : 0)
                    });
            }
            queue.sort((a, b) => a.priority - b.priority);
        }
        const deadline = performance.now() + 1;
        while (queue.length && performance.now() < deadline) {
            const { id, near } = queue[0],
                list = tiles.get(id);
            if (!list) {
                queue.shift();
                continue;
            }
            const m = (near ? full : compact)(list, deadline);
            if (!m) break;
            queue.shift();
            const old = meshes.get(id),
                born = old?.userData.districtBorn ?? performance.now() / 1000;
            if (old) drop(old);
            m.userData.districtBorn = born;
            m.geometry.attributes.buildingBorn.array.fill(born);
            meshes.set(id, m);
            group.add(m);
        }
        layer?.update(p, skin.userData.buildingClock.value);
        for (const m of meshes.values()) {
            const b = m.geometry.boundingSphere;
            if (!b) continue;
            const d =
                Math.hypot(
                    b.center.x - p.x,
                    b.center.y - (p.y ?? 0),
                    b.center.z - p.z
                ) - b.radius;
            m.visible = d < range;
            m.castShadow = quality !== 'low' && d < 1500;
        }
    }
    return {
        group,
        update,
        dispose: layer.dispose,
        invalidate() {
            dirty = true;
        }
    };
}

// Four triangles per building fill distant and still-loading cells. The
// readiness mask uses the same cell coordinates and arrival clock as the
// detailed batches, so they exchange coverage instead of growing in height.
/** @param {THREE.Group} root @param {Map<string,THREE.Mesh>} meshes @param {THREE.Material["userData"]} skin */
function edgeLayer(root, meshes, skin) {
    const flag = { value: 0 },
        controller = new AbortController();

    const group = new THREE.Group(),
        ages = new Uint8Array(128 * 128);
    const cells = new THREE.DataTexture(ages, 128, 128, THREE.RedFormat);
    cells.needsUpdate = true;
    group.name = 'Mapped city in the distance';
    root.add(group);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.userData.edgeCells = cells;
    material.userData.edgeNight = skin.townNightIntensity;
    material.userData.edgeReach = skin.regionDetailRange;
    material.userData.edgeFlag = flag;
    const corner = new THREE.Float32BufferAttribute(
        [
            -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 1, 0.5, 0.5, 1, 0.5, -0.5, 1, -0.5,
            0.5, 1, -0.5
        ],
        3
    );
    const indices = new THREE.Uint16BufferAttribute(
        [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5],
        1
    );

    let startTime = Infinity;
    async function load() {
        const response = await unpack(
            cityPath + 'tehran/horizon',
            controller.signal
        );
        const buffer = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        const count = new Int32Array(buffer, 0, 1)[0];
        const blocks = new Int32Array(buffer, 4, count * 4);
        const packed = new Uint16Array(buffer, 4 + blocks.byteLength);
        let total = 0;
        for (let i = 0; i < blocks.length; i += 4) {
            const [x, z, start, n] = blocks.subarray(i, i + 4);
            if (start !== total || n < 0 || 4 * (start + n) > packed.length)
                throw Error('Invalid city directory');
            if (!n) continue;
            const geo = new THREE.InstancedBufferGeometry();
            geo.setIndex(indices);
            geo.setAttribute('position', corner);
            const a = packed.subarray(4 * start, 4 * (start + n));
            geo.setAttribute(
                'edgeCode',
                new THREE.InstancedBufferAttribute(a, 4, true)
            );
            geo.instanceCount = n;
            let lo = Infinity,
                hi = -Infinity;
            for (let i = 2; i < a.length; i += 4) {
                const y = (a[i] - 8192) / 8;
                lo = Math.min(lo, y);
                hi = Math.max(hi, y + (a[i + 1] & 255));
            }
            geo.boundingSphere = new THREE.Sphere(
                new THREE.Vector3(x, (lo + hi) / 2, z),
                Math.hypot(1560, (hi - lo) / 2 + 12)
            );
            const m = new THREE.Mesh(geo, material);
            m.visible = false;
            group.add(m);
            total += n;
        }

        if (total * 4 !== packed.length) throw Error('Incomplete city');
        startTime = performance.now() / 1000;
    }
    load().catch((error) => {
        group.clear();
        if (!controller.signal.aborted) console.warn('Missing horizon', error);
    });
    function dispose() {
        controller.abort();
        cells.dispose();
        material.dispose();
    }
    /** @param {Position} p @param {number} now */
    function update(p, now) {
        flag.value = Math.min(1, Math.max(0, (now - startTime) / 0.82));
        if (!flag.value) return;
        ages.fill(0);
        for (const [id, m] of meshes) {
            let index = m.userData.edgeIndex;
            if (index === undefined) {
                const [x, z] = id.split(',').map(Number);
                index = m.userData.edgeIndex = x + 64 + 128 * (z + 64);
            }
            const a = Math.max(
                0,
                Math.min(1, (now - m.userData.districtBorn) / 0.82)
            );
            ages[index] = Math.round(255 * a * a * (3 - 2 * a));
        }
        cells.needsUpdate = true;
        for (const m of group.children) {
            if (!(m instanceof THREE.Mesh)) continue;
            const { center, radius } = m.geometry.boundingSphere;
            const d = Math.hypot(
                center.x - p.x,
                center.y - (p.y ?? 0),
                center.z - p.z
            );
            m.visible =
                d - radius < skin.regionDetailRange.value + 5800 &&
                d + radius > 650;
        }
    }
    return { flag, update, dispose };
}
