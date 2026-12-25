/** @typedef {{size:number,values:number[]|Uint16Array,minimumDm?:number}} Elevation */
/** @param {Elevation} dem @param {number} index */
export function elevationAt(dem, index) {
    const value = dem.values[index];
    return dem.minimumDm === undefined ? value : (dem.minimumDm + value) / 10;
}

// Supported source sheets top out at 513² samples. Group those small inputs
// into a single lossless transfer. Never round a higher precision provider.
/** @param {Elevation} dem */
export function compactElevation(dem) {
    if (dem.minimumDm !== undefined) return dem;
    if (dem.size * dem.size !== dem.values.length)
        throw Error('Incomplete elevation coverage');
    let min = Infinity,
        max = -Infinity;
    for (const h of dem.values) {
        if (!Number.isFinite(h)) throw Error('Invalid elevation');
        const dm = h * 10;
        if (!Number.isSafeInteger(dm) || dm / 10 !== h) return dem;
        min = Math.min(min, dm);
        max = Math.max(max, dm);
    }
    if (max - min > 65535) return dem;
    const values = Uint16Array.from(dem.values, (h) => h * 10 - min);
    return { size: dem.size, minimumDm: min, values };
}

/** @typedef {{width:number,depth:number,terrainSegments?:number,minX:number,minZ:number,height:(x:number,z:number)=>number,terrainHeight?:(x:number,z:number)=>number}} Grid */
/** @type {WeakMap<Grid,ReturnType<typeof heightPages>>} */
const surfaces = new WeakMap();

/** Physics, vehicles, road decoration and effects share an immutable lattice.
 * Pages are evaluated only for requested cells, with one shared endpoint in
 * each direction. Eviction changes neither diagonal nor arithmetic precision.
 * @param {Grid} world */
export function renderedSurface(world) {
    let sample = surfaces.get(world);
    if (!sample) {
        sample = heightPages(world);
        surfaces.set(world, sample);
    }
    return sample;
}

/** @param {Grid} world @param {number} [limit] */
export function heightPages(world, limit) {
    const segments = world.terrainSegments ?? 256,
        cells = 32,
        stride = cells + 1;
    const stepX = world.width / segments,
        stepZ = world.depth / segments;
    const cols = Math.ceil(segments / cells),
        source = world.terrainHeight ?? world.height;
    // Mesh construction and authored features revisit distant vertices.
    // Avoid rebuilding a small sheet repeatedly during startup. Larger
    // sheets keep a fixed working set independent of the total extent.
    const all = cols * cols;
    const capacity =
        limit ?? (all * stride * stride * 4 <= 1152 * 1024 ? all : 96);
    /** @type {Map<number,Float32Array>} */
    const pages = new Map();
    let last = -1,
        misses = 0;
    /** @type {Float32Array} */ let heights;
    /** @param {number} px @param {number} pz */
    function select(px, pz) {
        const id = px + pz * cols;
        if (id === last) return;
        let page = pages.get(id);
        if (page) pages.delete(id);
        else {
            misses++;
            if (pages.size >= capacity) {
                const first = pages.keys().next().value;
                if (first === undefined)
                    throw RangeError('Invalid height page budget');
                page = pages.get(first);
                pages.delete(first);
            }
            page ??= new Float32Array(stride * stride);
            const left = px * cells,
                top = pz * cells;
            for (let j = 0; j <= cells && top + j <= segments; j++)
                for (let i = 0; i <= cells && left + i <= segments; i++)
                    page[j * stride + i] = source(
                        world.minX + (left + i) * stepX,
                        world.minZ + (top + j) * stepZ
                    );
        }
        pages.set(id, page);
        last = id;
        heights = page;
    }
    /** @param {number} x @param {number} z */
    function sample(x, z) {
        const gx = Math.max(
                0,
                Math.min(segments - 1e-6, (x - world.minX) / stepX)
            ),
            gz = Math.max(
                0,
                Math.min(segments - 1e-6, (z - world.minZ) / stepZ)
            );
        const ix = Math.floor(gx),
            iz = Math.floor(gz),
            fx = gx - ix,
            fz = gz - iz,
            px = Math.floor(ix / cells),
            pz = Math.floor(iz / cells);
        select(px, pz);
        const i = (iz - pz * cells) * stride + (ix - px * cells);
        return fx + fz <= 1
            ? heights[i] +
                  fx * (heights[i + 1] - heights[i]) +
                  fz * (heights[i + stride] - heights[i])
            : heights[i + stride + 1] +
                  (1 - fx) * (heights[i + stride] - heights[i + stride + 1]) +
                  (1 - fz) * (heights[i + 1] - heights[i + stride + 1]);
    }
    sample.stats = () => ({
        pages: pages.size,
        bytes: pages.size * stride * stride * 4,
        misses
    });
    return sample;
}
