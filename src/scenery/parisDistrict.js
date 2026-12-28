import { localBatch } from './localBatch.js';
import { Color, ShapeUtils, Vector2 } from 'three';
import { parisBuildingStyle } from './parisMaterials.js';

/** @typedef {[string,number,number[][],number[][][]]} Row */
/** @typedef {{minX:number,minZ:number,width:number,depth:number,heights:Float32Array}} Grid */

/** Batch real footprints, including courtyard holes, without generating the
 * close mesh's windows, pitched roofs, fittings or collision structures.
 * @param {Row[]} rows @param {Grid} grid @param {Set<string>} excluded */
export function districtGeometry(rows, grid, excluded) {
    const stride = Math.sqrt(grid.heights.length),
        segments = stride - 1;
    const position = [],
        color = [],
        size = [],
        indices = [];
    const offsets = new Uint32Array(rows.length + 1);
    const tint = new Color();
    let minY = Infinity,
        maxY = -Infinity,
        minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
    for (const [index, [id, height, points, holes]] of rows.entries()) {
        offsets[index] = size.length;
        if (excluded.has(id) || points.length < 4) continue;
        const rings = [points, ...holes].map((ring) =>
            ring.slice(0, -1).map(([x, z]) => new Vector2(x, z))
        );
        const triangles = ShapeUtils.triangulateShape(rings[0], rings.slice(1));
        const vertices = rings.flat();
        const area = Math.abs(ShapeUtils.area(rings[0]));
        let x = 0,
            z = 0;
        for (const v of rings[0]) {
            minX = Math.min(minX, v.x);
            maxX = Math.max(maxX, v.x);
            minZ = Math.min(minZ, v.y);
            maxZ = Math.max(maxZ, v.y);
            x += v.x;
            z += v.y;
        }
        x /= rings[0].length;
        z /= rings[0].length;
        const style = parisBuildingStyle(
            {
                id,
                height,
                points,
                holes,
                kind: 'building',
                name: '',
                line: false
            },
            x,
            z,
            area
        );
        // Interpolate on the same pair of triangles as the rendered DEM.
        const u = Math.max(
            0,
            Math.min(
                segments - 0.001,
                (segments * (x - grid.minX)) / grid.width
            )
        );
        const v = Math.max(
            0,
            Math.min(
                segments - 0.001,
                (segments * (z - grid.minZ)) / grid.depth
            )
        );
        const i = Math.floor(u) + stride * Math.floor(v),
            a = u % 1,
            b = v % 1,
            h = grid.heights;
        const base =
            a + b <= 1
                ? h[i] * (1 - a - b) + h[i + 1] * a + h[i + stride] * b
                : h[i + stride + 1] * (a + b - 1) +
                  h[i + 1] * (1 - b) +
                  h[i + stride] * (1 - a);
        const top = base + (height || 8);
        minY = Math.min(minY, base - 3);
        maxY = Math.max(maxY, top);
        const extent = Math.max(height || 8, Math.sqrt(area));
        const first = size.length,
            n = vertices.length;
        for (let band = 0; band < 3; band++) {
            tint.setHex(band === 2 ? style.roof : style.wall).multiplyScalar(
                style.district * (band === 0 ? 0.39 : 1)
            );
            const rgb = tint
                .toArray()
                .map((c) => Math.min(255, Math.round(c * 255)));
            for (const p of vertices) {
                position.push(p.x, band === 0 ? base - 3 : top, p.y);
                color.push(...rgb, 255);
                size.push(extent);
            }
        }
        let start = first;
        // Outer walls face the street. Courtyard walls face into the hole.
        for (const ring of rings) {
            const reverse =
                ShapeUtils.isClockWise(ring) !== (ring === rings[0]);
            for (let k = 0; k < ring.length; k++) {
                const l = start + k,
                    r = start + ((k + 1) % ring.length);
                if (reverse) indices.push(l, l + n, r, r, l + n, r + n);
                else indices.push(l, r, l + n, r, r + n, l + n);
            }
            start += ring.length;
        }
        const roof = first + 2 * n;
        for (const [a, b, c] of triangles)
            indices.push(roof + c, roof + b, roof + a);
    }
    offsets[rows.length] = size.length;
    return {
        ...localBatch(position),
        color: new Uint8Array(color),
        size: new Float32Array(size),
        indices:
            size.length > 65535
                ? new Uint32Array(indices)
                : new Uint16Array(indices),
        offsets,
        minX,
        maxX,
        minZ,
        maxZ,
        minY,
        maxY
    };
}
