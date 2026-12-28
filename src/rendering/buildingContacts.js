import { CanvasTexture, LinearFilter, Vector2, MathUtils } from 'three';
import { unpackBuilding } from '../scenery/compactBuilding.js';

const SIZE = 768;
const STEP = 64;
const STROKES = [
    [10, 0.13],
    [6, 0.26],
    [3, 0.51],
    [1.4, 0.74]
];

/** @typedef {import('../scenery/geography.js').GeoFeature[]} Features */
/** @param {Features} features */
function outlines(features) {
    const path = new Path2D();
    for (const row of features) {
        const f = unpackBuilding(row);
        for (const ring of [f.points, ...f.holes]) {
            if (ring.length < 3) continue;
            path.moveTo(ring[0][0], ring[0][1]);
            for (let i = 1; i < ring.length; i++)
                path.lineTo(ring[i][0], ring[i][1]);
            path.closePath();
        }
    }
    return path;
}

// One metre per pixel. The shader fades out before the nearest edge,
// including the half-step by which the snapped center can trail the eye.
export function buildingContacts() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const c = canvas.getContext('2d', { alpha: false });
    if (!c) throw new Error('Missing canvas for building contact shading');
    const map = new CanvasTexture(canvas);
    map.flipY = false;
    map.generateMipmaps = false;
    map.minFilter = LinearFilter;
    const origin = new Vector2();
    /** @type {WeakMap<import('three').Object3D,{features:Features,arrival:number,path?:Path2D}>} */
    const batches = new WeakMap();
    let previous = '';
    return {
        map,
        origin,
        /** @param {import('three').Mesh} mesh @param {Features} features @param {number} arrival */
        register(mesh, features, arrival) {
            batches.set(mesh, { features, arrival });
        },
        /** @param {{x:number,z:number}} p @param {number} now @param {import('three').Group[]} groups */
        update(p, now, ...groups) {
            const x = Math.round(p.x / STEP) * STEP,
                z = Math.round(p.z / STEP) * STEP;
            let key = x + ':' + z;
            const visible = [];
            for (const group of groups)
                for (const mesh of group.children) {
                    if (!mesh.visible) continue;
                    const batch = batches.get(mesh);
                    if (!batch) continue;
                    const g = /** @type {import('three').Mesh} */ (mesh)
                        .geometry;
                    if (!g.boundingSphere) g.computeBoundingSphere();
                    const b = g.boundingSphere;
                    if (
                        !b ||
                        Math.hypot(
                            x - mesh.position.x - b.center.x,
                            z - mesh.position.z - b.center.z
                        ) >
                            b.radius + SIZE / 2 + 8
                    )
                        continue;
                    const age = now - g.attributes.buildingBorn.getX(0);
                    // Quantize only the canvas upload, never the casting geometry.
                    const step = Math.min(
                        6,
                        Math.floor((age / batch.arrival) * 6)
                    );
                    if (step <= 0) continue;
                    key += ';' + mesh.id + '@' + step;
                    visible.push({
                        batch,
                        alpha: MathUtils.smoothstep(step, 0, 6)
                    });
                }
            if (key === previous) return;
            previous = key;
            c.setTransform(1, 0, 0, 1, SIZE / 2 - x, SIZE / 2 - z);
            c.fillStyle = '#000';
            c.fillRect(x - SIZE / 2, z - SIZE / 2, SIZE, SIZE);
            c.strokeStyle = '#fff';
            c.lineJoin = 'round';
            for (const { batch, alpha } of visible) {
                batch.path ??= outlines(batch.features);
                for (const [width, opacity] of STROKES) {
                    c.globalAlpha = opacity * alpha;
                    c.lineWidth = width;
                    c.stroke(batch.path);
                }
            }
            c.globalAlpha = 1;
            origin.set(x, z);
            map.needsUpdate = true;
        }
    };
}
