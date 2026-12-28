// Pick a stable nearby origin before writing batch offsets to Float32 storage.
/** @param {number} value */
export function anchor(value) {
    return Math.round(value / 256) * 256;
}

/** @param {import('three').Vector3} out @param {{x:number,y:number,z:number}} point */
export function setAnchor(out, point) {
    return out.set(anchor(point.x), anchor(point.y), anchor(point.z));
}
