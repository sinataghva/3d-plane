import * as T from 'three';

// UV x runs stern to bow. Make one soft, irregular foam mask for the
// whole fleet. The two bow waves spread out around the hull, with a
// separate turbulent ribbon behind the propeller. No scene colour read.
export function wakeMap() {
    const w = 512,
        h = 192,
        data = new Uint8Array(w * h * 4);
    let seed = 903;
    const random = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < w; i++) {
        const s = (1 - i / w) * 940 - 18;
        if (s < 0) continue;
        const behind = Math.max(0, s - 289);
        for (let j = 0; j < h; j++) {
            const t = (j / h - 0.5) * 410;
            const y = Math.abs(t + Math.sin(s * 0.081) * 2);
            const grain = random();
            const p = y - s * 0.189 - 6 * Math.sin(s * 0.023);
            const swell = Math.sin(
                s * 0.37 + y * 0.8 + Math.sin(s * 0.08 + t * 0.19) * 2
            );
            const bow =
                Math.exp(-Math.abs(p) / (5 + s * 0.013)) * (0.8 + 0.2 * swell);
            const inner =
                Math.exp(-Math.abs(y - 22 - s * 0.024) / 7) *
                Math.exp(-s / 310);
            const prop =
                Math.exp(-((y / (20 + behind * 0.053)) ** 2)) *
                T.MathUtils.smoothstep(behind, 0, 18) *
                (0.84 + 0.16 * swell);
            const wash =
                (bow + inner + prop) *
                (0.34 + 0.68 * grain) *
                (1 - T.MathUtils.smoothstep(s, 180, 905)) *
                T.MathUtils.smoothstep(s, 0, 14);
            const k = (i + j * w) * 4;
            data[k] = data[k + 1] = data[k + 2] = 255;
            data[k + 3] = Math.min(255, Math.round(265 * wash));
        }
    }
    const map = new T.DataTexture(data, w, h);
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
}

export function wakeGeometry() {
    // Ship centre at x=0, bow x=150. Offset slightly above the water
    // and use depth bias for the shallowest glancing angles.
    return new T.PlaneGeometry(940, 410)
        .rotateX(-Math.PI / 2)
        .translate(-302, 0.12, 0);
}
