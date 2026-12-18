import * as T from 'three';

/** @typedef {number[]} Point */
/** A grid of stations. The optional final two coordinates are texture UVs.
 * @param {Point[][]} rows @param {boolean} [reverse]
 * @param {(row:number,column:number)=>boolean} [omit] Skip cells across an opening. */
export function surface(rows, reverse = false, omit) {
    const vertices = [],
        uv = [],
        indices = [],
        size = rows[0].length;
    for (let i = 0; i < rows.length; i++)
        for (let j = 0; j < size; j++) {
            const [x, y, z, u = 0, v = 0] = rows[i][j];
            vertices.push(x, y, z);
            uv.push(u, v);
            if (i && j && !omit?.(i, j)) {
                const d = i * size + j,
                    a = d - size - 1,
                    b = d - 1,
                    c = d - size;
                if (reverse) indices.push(a, c, b, c, d, b);
                else indices.push(a, b, c, b, d, c);
            }
        }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}

/** @param {number} n @param {(t:number)=>Point} point */
export const arc = (n, point) =>
    Array.from({ length: n + 1 }, (_, i) => point(i / n));
