import { batchDistanceSq, localBatch } from './localBatch.js';
import { PACK, DISTRICT, MASK_SIZE, districtIndex } from './spatial.js';
import * as THREE from 'three';
import { unpackBuilding } from './compactBuilding.js';
import { buildingBase } from './buildingFoundation.js';
import { districtBaseShade, districtStyle } from './districtStyle.js';
import { needsFacades, footprint } from './buildingLod.js';
import { addRegionDistanceFade } from './regionDetail.js';

/** @typedef {import('./geography.js').GeoFeature[]} Features */
/** @typedef {import('./cityStream.js').Position} Position */

// Publish whole 500 m batches, keeping the previous mesh while its
// replacement is built. Preload windows before a storey covers a pixel.
/** @param {Map<string,Features>} tiles @param {(features:Features,deadline:number)=>THREE.Mesh|undefined} full @param {THREE.MeshLambertMaterial} skin @param {import('./geography.js').Geography} world @param {THREE.Group} root
 * @param {ReturnType<typeof import('../rendering/flightNodes.js').installFlightNodes>} [shadows] */
export function districtStream(tiles, full, skin, world, root, shadows) {
    const group = new THREE.Group();
    /** @type {Map<string,THREE.Mesh>} */
    const meshes = new Map();
    group.name = 'Regional neighbourhoods';
    const proxy = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        flatShading: true
    });
    addRegionDistanceFade(proxy, true);

    const dry = world.data?.landscape === 'arid';
    const tehran = !!world.data?.airfield?.includes('OIII');
    const layer = edgeLayer(
        root,
        meshes,
        skin.userData,
        districtBaseShade(dry),
        world.data?.buildingStream ?? world.data?.city
    );
    const px = { value: 560 };
    for (const m of [skin, proxy]) {
        m.userData.districtPixels = px;
        m.userData.edgeFlag = layer.flag;
        m.userData.districtCells = layer.cells;
        m.userData.districtOrigin = layer.origin;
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
                { x, z, area } = footprint(f),
                style = districtStyle(
                    f,
                    x,
                    z,
                    area,
                    dry,
                    !!world.versailles,
                    tehran
                );
            const base = buildingBase(f, world),
                height = f.height || 8,
                top = base + height;
            roof.setHex(style.roof).multiplyScalar(style.district);
            wall.setHex(style.wall).multiplyScalar(style.district);
            const rings = [f.points, ...f.holes].map((r) =>
                r.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, z))
            );
            const faces = THREE.ShapeUtils.triangulateShape(
                rings[0],
                rings.slice(1)
            );
            const size = Math.max(height, Math.sqrt(area) * 0.68);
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
                        [wall, style.shade],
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
        const local = localBatch(v);
        g.setAttribute(
            'position',
            new THREE.BufferAttribute(local.position, 3)
        );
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
        m.position.set(local.x, 0, local.z);
        m.name = 'Compact district';
        return m;
    }
    const budget = world.data?.buildingStream?.budget?.geometry;
    // Remember the cost of a failed promotion without pinning its source.
    /** @type {WeakMap<Features,{near:boolean,bytes:number}>} */
    const deferred = new WeakMap();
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
        m.userData.lease?.release();
    }
    /** @param {Position} p @param {string} quality */
    function update(p, quality, range = 6000) {
        proxy.userData.buildingClock.value = skin.userData.buildingClock.value;
        skin.userData.regionDetailRange.value =
            proxy.userData.regionDetailRange.value = range;
        px.value = root.userData.focalPixels || 560;
        const x = Math.floor(p.x / DISTRICT),
            z = Math.floor(p.z / DISTRICT),
            R = Math.ceil(range / DISTRICT + Math.SQRT2);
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
                            x: (x + i + 0.5) * DISTRICT,
                            z: (z + j + 0.5) * DISTRICT
                        });
                    }
                for (const [id, m] of meshes)
                    if (!keep.has(id)) {
                        drop(m);
                        meshes.delete(id);
                    }
            }
            queue = [];
            for (const tile of wanted) {
                const { id } = tile,
                    d = Math.hypot(tile.x - p.x, tile.z - p.z),
                    m = meshes.get(id);
                const list = tiles.get(id);
                if (!list) continue;
                const near = needsFacades(
                    list.length,
                    px.value,
                    d,
                    m?.material === skin
                );
                const wait = deferred.get(list);
                if (
                    budget &&
                    wait?.near === near &&
                    !budget.fits(wait.bytes, near)
                )
                    continue;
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
            if (budget) {
                const bytes =
                    Object.values(m.geometry.attributes).reduce(
                        (sum, a) => sum + a.array.byteLength,
                        0
                    ) + (m.geometry.index?.array.byteLength ?? 0);
                // Keep the previous mesh leased until the replacement fits.
                const lease = budget.reserve(bytes, 0, near);
                if (!lease) {
                    m.geometry.dispose();
                    deferred.set(list, { near, bytes });
                    continue;
                }
                deferred.delete(list);
                lease.ready();
                m.userData.lease = lease;
            }
            if (old) drop(old);
            m.userData.districtId = id;
            m.userData.districtBorn = born;
            m.geometry.attributes.buildingBorn.array.fill(born);
            shadows?.register(m, list);
            meshes.set(id, m);
            group.add(m);
        }
        layer?.update(p, skin.userData.buildingClock.value);
        for (const m of meshes.values()) {
            const b = m.geometry.boundingSphere;
            if (!b) continue;
            const d =
                Math.sqrt(batchDistanceSq(b.center, m.position, p)) - b.radius;
            m.visible = d < range;
            m.castShadow = quality !== 'low' && d < 1500;
        }
    }
    return {
        group,
        update,
        dispose() {
            for (const mesh of meshes.values()) drop(mesh);
            meshes.clear();
            proxy.dispose();
            layer.dispose();
        },
        invalidate() {
            dirty = true;
        }
    };
}

// Four triangles per building fill distant and still-loading cells. The
// readiness mask uses the same cell coordinates and arrival clock as the
// detailed batches, so they exchange coverage instead of growing in height.
/** @param {THREE.Group} root @param {Map<string,THREE.Mesh>} meshes @param {THREE.Material["userData"]} skin @param {number} shade @param {import('./cityStream.js').CityStream} [stream] */
function edgeLayer(root, meshes, skin, shade, stream) {
    const flag = { value: 0 },
        origin = { value: new THREE.Vector2(-MASK_SIZE / 2, -MASK_SIZE / 2) };

    const group = new THREE.Group(),
        ages = new Uint8Array(2 * MASK_SIZE ** 2);
    const cells = new THREE.DataTexture(
        ages,
        MASK_SIZE,
        MASK_SIZE,
        THREE.RGFormat
    );
    cells.needsUpdate = true;
    group.name = 'Mapped city in the distance';
    root.add(group);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.userData.edgeCells = cells;
    material.userData.districtOrigin = origin;
    material.userData.edgeShade = shade;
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

    // An 8-bit arrival channel for each side of the handoff. A failed
    // horizon request must not suppress a working detailed district.
    let disposed = false;
    /** @typedef {ReturnType<typeof import('./buildingLod.js').skylineBlocks>} Blocks */
    stream?.register('h', (/** @type {Blocks} */ blocks) => {
        if (disposed) return () => {};
        const born = performance.now() / 1000;
        const batch = blocks.map(
            ({ x, y, z, codes, tints, length, ceiling }) => {
                const geo = new THREE.InstancedBufferGeometry();
                geo.setIndex(indices.clone());
                geo.setAttribute('position', corner.clone());
                geo.setAttribute(
                    'edgeCode',
                    new THREE.InstancedBufferAttribute(codes, 4, true)
                );
                geo.setAttribute(
                    'edgeTint',
                    new THREE.InstancedBufferAttribute(tints, 2, true)
                );
                geo.instanceCount = length;
                geo.boundingSphere = new THREE.Sphere(
                    new THREE.Vector3(PACK / 2, ceiling / 2, PACK / 2),
                    Math.hypot(PACK / Math.SQRT2 + 150, ceiling / 2 + 4)
                );
                const m = new THREE.Mesh(geo, material);
                m.position.set(x, y, z);
                m.visible = false;
                m.userData.born = born;
                group.add(m);
                return m;
            }
        );
        return () => {
            for (const m of batch)
                if (m.parent === group) {
                    group.remove(m);
                    m.geometry.dispose();
                }
        };
    });
    function dispose() {
        disposed = true;
        for (const m of group.children)
            if (m instanceof THREE.Mesh) m.geometry.dispose();
        group.clear();
        root.remove(group);
        cells.dispose();
        material.dispose();
    }
    /** @param {number} delta */
    function age(delta) {
        const a = Math.max(0, Math.min(1, delta / 0.82));
        return Math.round(255 * a * a * (3 - 2 * a));
    }
    /** @param {Position} p @param {number} now */
    function update(p, now) {
        flag.value = group.children.length ? 1 : 0;
        const ox = Math.floor(p.x / DISTRICT) - MASK_SIZE / 2,
            oz = Math.floor(p.z / DISTRICT) - MASK_SIZE / 2;
        origin.value.set(ox, oz);
        ages.fill(0);
        for (const m of meshes.values()) {
            const coord = (m.userData.cell ??= m.userData.districtId
                .split(',')
                .map(Number));
            ages[2 * districtIndex(coord[0], coord[1], ox, oz)] = age(
                now - m.userData.districtBorn
            );
        }
        for (const m of group.children) {
            if (!(m instanceof THREE.Mesh)) continue;
            const { center, radius } = m.geometry.boundingSphere;
            const d = Math.hypot(
                center.x + m.position.x - p.x,
                center.y + m.position.y - (p.y ?? 0),
                center.z + m.position.z - p.z
            );
            m.visible = d - radius < skin.regionDetailRange.value + 5800;
            if (!m.visible) continue;
            const a = age(now - m.userData.born);
            for (let i = 0; i < PACK / DISTRICT; i++)
                for (let j = 0; j < PACK / DISTRICT; j++) {
                    const k = districtIndex(
                        m.position.x / DISTRICT + i,
                        m.position.z / DISTRICT + j,
                        ox,
                        oz
                    );
                    ages[2 * k + 1] = a;
                }
        }
        cells.needsUpdate = true;
    }
    return { flag, origin, cells, update, dispose };
}
