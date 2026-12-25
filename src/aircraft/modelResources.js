import * as T from 'three';

/** Dispose a separately owned model once, including shared image bitmaps.
 * @param {T.Object3D} root */
export function disposeModel(root) {
    const resources = new Set(),
        images = new Set();
    root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        resources.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            resources.add(m);
            for (const v of Object.values(m))
                if (v instanceof T.Texture) {
                    resources.add(v);
                    images.add(v.image);
                }
        }
    });
    for (const r of resources) r.dispose();
    for (const img of images) img?.close?.();
}
