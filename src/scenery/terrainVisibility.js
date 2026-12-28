import * as THREE from 'three';

// A tunnel temporarily replaces two grid faces. Keep the edit in the
// persistent patch data, never in the current camera's compacted draw list.
/** @typedef {{ids:number[],restore:()=>void}} Cut */
/** @type {WeakMap<THREE.BufferGeometry,(cell:number)=>Cut|null>} */
const cutters = new WeakMap();
/** @param {THREE.BufferGeometry} geometry @param {number} cell */
export function cutGridCell(geometry, cell) {
    const cut = cutters.get(geometry);
    if (cut) return cut(cell);
    const index = geometry.getIndex();
    if (!index) return null;
    const start = cell * 6;
    const ids = Array.from(index.array.subarray(start, start + 6));
    index.array.fill(0, start, start + 6);
    index.addUpdateRange(start, 6);
    index.needsUpdate = true;
    return {
        ids,
        restore() {
            index.array.set(ids, start);
            index.addUpdateRange(start, 6);
            index.needsUpdate = true;
        }
    };
}

// Partition the grid once. Only the index prefix changes in flight. Extra
// vertices from polygon cuts stay in every draw, with their original winding.
/** @param {THREE.BufferGeometry} geometry @param {number} segments */
export function terrainVisibility(
    geometry,
    segments,
    origin = new THREE.Vector3()
) {
    const index = geometry.getIndex();
    if (!index) return () => {};
    const position = geometry.getAttribute('position'),
        source = index.array;
    const stride = segments + 1,
        vertices = stride * stride,
        side = Math.ceil(segments / 8);
    const patches = Array.from({ length: side * side }, () => ({
        box: new THREE.Box3(),
        start: 0,
        end: 0,
        visible: false
    }));
    /** @param {number} k */
    function patch(k) {
        const a = source[k],
            b = source[k + 1],
            c = source[k + 2];
        if (a >= vertices || b >= vertices || c >= vertices) return;
        const x = Math.floor(Math.min(a % stride, b % stride, c % stride) / 8);
        const z = Math.floor(Math.min(a, b, c) / (stride * 8));
        return patches[x + z * side];
    }
    let fixed = 0;
    for (let k = 0; k < source.length; k += 3) {
        const p = patch(k);
        if (p) p.end += 3;
        else fixed += 3;
    }
    let offset = fixed;
    for (const p of patches) {
        p.start = offset;
        offset += p.end;
        p.end = p.start;
    }
    const sorted = new Uint32Array(source.length);
    const v = new THREE.Vector3();
    let extra = 0;
    for (let k = 0; k < source.length; k += 3) {
        const p = patch(k);
        for (let j = k; j < k + 3; j++) {
            const i = source[j];
            if (p) {
                p.box.expandByPoint(v.fromBufferAttribute(position, i));
                sorted[p.end++] = i;
            } else sorted[extra++] = i;
        }
    }
    for (const p of patches) p.box.translate(origin).expandByScalar(0.03);
    // Keep version-driven uploads. Three's WebGPU backend re-uploads the
    // entire dynamic index even when the visible patch set hasn't changed.
    let dirty = true;
    cutters.set(geometry, (cell) => {
        const x = cell % segments,
            z = Math.floor(cell / segments);
        const patch = patches[Math.floor(x / 8) + Math.floor(z / 8) * side];
        const a = x + z * stride,
            b = a + stride;
        // Match the PlaneGeometry winding. Earlier stadium and garden cuts can
        // shift the offsets, so search just this patch by original vertex IDs.
        const ids = [a, b, a + 1, b, b + 1, a + 1];
        for (let k = patch.start; k + 6 <= patch.end; k += 3) {
            if (sorted[k] !== a || !ids.every((id, j) => sorted[k + j] === id))
                continue;
            sorted.fill(0, k, k + 6);
            dirty = true;
            return {
                ids,
                restore() {
                    sorted.set(ids, k);
                    dirty = true;
                }
            };
        }
        return null;
    });

    // Keep full coverage for a simultaneous second view (cockpit TV).
    /** @param {THREE.Frustum|null} frustum */
    return function update(frustum) {
        let changed = dirty;
        dirty = false;
        for (const p of patches) {
            const show =
                p.end > p.start && (!frustum || frustum.intersectsBox(p.box));
            if (show !== p.visible) {
                changed = true;
                p.visible = show;
            }
        }
        if (!changed) return;
        let n = fixed;
        source.set(sorted.subarray(0, fixed));
        for (const p of patches)
            if (p.visible) {
                source.set(sorted.subarray(p.start, p.end), n);
                n += p.end - p.start;
            }
        geometry.setDrawRange(0, n);
        index.clearUpdateRanges();
        if (n) {
            index.addUpdateRange(0, n);
            index.needsUpdate = true;
        }
    };
}
