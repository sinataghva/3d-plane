import * as T from 'three';
import {
    mergeGeometries,
    mergeVertices
} from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * One vertex-painted mesh per store. The body and fins share a material
 * and the paint bands follow the skin without extra decal surfaces.
 * @param {number[][]} profile Axial position, radius and paint, aft to nose.
 * @param {{outline:number[][],color:number}[]} fins
 */
export function storeGeometry(profile, fins) {
    const body = new T.LatheGeometry(
        profile.map(([x, r]) => new T.Vector2(r, x)),
        32,
        -Math.PI / 2
    ).rotateZ(-Math.PI / 2);
    const paint = profile.map(([, , color]) => new T.Color(color));
    const colors = new T.BufferAttribute(
        new Float32Array(body.attributes.position.count * 3),
        3
    );
    for (let i = 0; i < colors.count; i++) {
        const c = paint[i % paint.length];
        colors.setXYZ(i, c.r, c.g, c.b);
        // Wrap from the top, placing the two side labels at 1/4 and 3/4.
        const { position, uv } = body.attributes;
        uv.setXY(i, 0.5 + position.getX(i) / 2.5, 1 - uv.getX(i));
    }
    body.setAttribute('color', colors);
    /** @type {T.BufferGeometry[]} */ const parts = [body];
    for (const { outline, color } of fins) {
        const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
        const fin = new T.ExtrudeGeometry(shape, {
            depth: 0.01,
            bevelSize: 0.003,
            bevelThickness: 0.003,
            bevelSegments: 1
        }).translate(0, 0, -0.005);
        const c = new T.Color(color);
        const tint = new T.BufferAttribute(
            new Float32Array(fin.attributes.position.count * 3),
            3
        );
        for (let i = 0; i < tint.count; i++) tint.setXYZ(i, c.r, c.g, c.b);
        fin.setAttribute('color', tint);
        // The fins only sample unmarked paint.
        fin.attributes.uv.array.fill(0);
        // Keep the bevel normals when merging with the indexed body.
        const panel = mergeVertices(fin);
        parts.push(panel);
        for (let i = 1; i < 4; i++)
            parts.push(panel.clone().rotateX((i * Math.PI) / 2));
        fin.dispose();
    }
    const result = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    return result;
}

/** Paint onto the same skin that carries the coloured bands.
 * @param {'MK 82'|'AGM-65'} label */
export function storeMarkings(label) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const missile = label === 'AGM-65';
    for (const side of [1, -1]) {
        ctx.save();
        ctx.translate(missile ? 718 : 538, side === 1 ? 128 : 384);
        ctx.scale(side, side);
        ctx.fillStyle = missile ? '#444a4c' : '#55553e';
        ctx.textAlign = 'center';
        ctx.font = 'bold 22px monospace';
        ctx.fillText(label, 0, 7);
        ctx.fillRect(-42, 14, 84, 2);
        if (missile) {
            ctx.strokeStyle = '#899196';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-278, -62, 91, 36, 6);
            ctx.stroke();
            for (const x of [-271, -194])
                for (const y of [-56, -32]) ctx.fillRect(x, y, 3, 3);
        }
        ctx.restore();
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}
