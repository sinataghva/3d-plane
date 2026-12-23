import { BufferGeometry } from 'three';

export const landmarkSizes = new Map(
    Object.entries({
        azadi: 60,
        stadium: 300,
        milad: 435,
        tabiat: 270,
        eiffel: 330,
        triomphe: 50,
        sacre: 85,
        notre: 128,
        pyramid: 36
    })
);

// Don't construct a large procedural mesh only to throw it away when the
// GLB arrives. Keep the factory available until the distant GLB loads.
/** @type {WeakMap<BufferGeometry,()=>BufferGeometry>} */
const fallbacks = new WeakMap();

/** @param {string} id @param {boolean} defer @param {()=>BufferGeometry} create */
export function landmarkBase(id, defer, create) {
    if (!defer || !landmarkSizes.has(id)) return create();
    const placeholder = new BufferGeometry();
    fallbacks.set(placeholder, create);
    return placeholder;
}

/** @param {BufferGeometry} geometry */
export function landmarkFallback(geometry) {
    return fallbacks.get(geometry)?.() ?? geometry;
}
