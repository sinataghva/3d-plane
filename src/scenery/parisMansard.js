import { anchor } from '../rendering/localOrigin.js';
import * as THREE from 'three';
import { parisRoofCoordinates } from './parisMaterials.js';

/** @typedef {{i:number,j:number,nx:number,nz:number,length:number,side:number}} Edge */
/** @typedef {{x:number,y:number,z:number,nx:number,nz:number,length:number,inset:number}} Front */
const housing = new Set([
    '',
    'yes',
    'apartments',
    'residential',
    'house',
    'hotel',
    'terrace',
    'mixed_use'
]);

/** Use a conservative inner-Paris estimate when a local pack only has height and footprint.
 * @param {import('./geography.js').GeoFeature} f @param {number} x @param {number} z @param {number} area */
export function parisMansardCandidate(f, x, z, area) {
    return (
        !f.aeroway &&
        !f.palace &&
        housing.has(f.buildingType || '') &&
        (!f.roofShape || f.roofShape === 'mansard') &&
        (f.height || 0) >= 11 &&
        (f.height || 0) <= 30 &&
        area >= 65 &&
        area < 2800 &&
        ((x - 600) / 4900) ** 2 + ((z - 800) / 3950) ** 2 < 1
    );
}

// Offset the eaves along the mitre of each corner. Courtyard offsets run
// away from the hole regardless of the winding supplied by the source.
/** @param {number[][]} points @param {number[]} counts @param {number[][]} triangles */
export function planMansard(points, counts, triangles) {
    // Triangulation may have dropped duplicated endpoints in a source ring.
    if (
        points.length > 32 ||
        !triangles.length ||
        counts.reduce((a, b) => a + b, 0) !== points.length
    )
        return null;
    /** @type {Edge[]} */
    const edges = [];
    /** @type {number[][]} */
    const offsets = [];
    for (const count of counts) {
        const first = edges.length;
        let area = 0;
        for (let k = 0; k < count; k++) {
            const a = points[first + k],
                b = points[first + ((k + 1) % count)];
            area += a[0] * b[1] - b[0] * a[1];
        }
        if (Math.abs(area) < 1) return null;
        const side = Math.sign(area) * (first ? -1 : 1);
        for (let k = 0; k < count; k++) {
            const i = first + k,
                j = first + ((k + 1) % count);
            const dx = points[j][0] - points[i][0],
                dz = points[j][1] - points[i][1];
            const length = Math.hypot(dx, dz);
            if (length < 0.1) return null;
            edges.push({
                i,
                j,
                nx: (-side * dz) / length,
                nz: (side * dx) / length,
                length,
                side
            });
        }
        for (let k = 0; k < count; k++) {
            const a = edges[first + ((k + count - 1) % count)],
                b = edges[first + k];
            const d = 1 + a.nx * b.nx + a.nz * b.nz;
            if (d < 0.28) return null;
            offsets.push([(a.nx + b.nx) / d, (a.nz + b.nz) / d]);
        }
    }
    /** @param {number} width */
    const inset = (width) =>
        points.map(([x, z], i) => [
            x + width * offsets[i][0],
            z + width * offsets[i][1]
        ]);
    // Reject a fold anywhere along the offset. Signed triangle area varies
    // quadratically, so also check its minimum between the eave and the cap.
    for (const width of [5, 3.5, 2.4, 1.6, 1.05, 0.65]) {
        const cap = inset(width);
        if (
            edges.some(
                ({ i, j, nx, nz, side, length }) =>
                    side *
                        ((cap[j][0] - cap[i][0]) * nz -
                            (cap[j][1] - cap[i][1]) * nx) <
                    length * 0.08
            )
        )
            continue;
        if (
            triangles.some(([i, j, k]) => {
                const a = points[i],
                    b = points[j],
                    c = points[k];
                const u = offsets[i],
                    v = offsets[j],
                    w = offsets[k];
                const dx = b[0] - a[0],
                    dz = b[1] - a[1],
                    ex = c[0] - a[0],
                    ez = c[1] - a[1];
                const du = v[0] - u[0],
                    dv = v[1] - u[1],
                    eu = w[0] - u[0],
                    ev = w[1] - u[1];
                const A = du * ev - dv * eu,
                    B = du * ez + dx * ev - dv * ex - dz * eu,
                    C = dx * ez - dz * ex;
                const t =
                    A > 0
                        ? THREE.MathUtils.clamp(-B / (2 * A), 0, width)
                        : width;
                return C <= 0 || (A * t + B) * t + C < 0.01;
            })
        )
            continue;
        const lower = Math.min(1.25, width * 0.68);
        return {
            edges,
            cap,
            knee: inset(lower),
            lower,
            rise: 2.9 + (width - lower) * 0.28
        };
    }
    return null;
}

/** @param {NonNullable<ReturnType<typeof planMansard>>} plan @param {number[][]} points
 * @param {number} count @param {number[][]} triangles @param {number} top @param {THREE.Color} zinc
 * @param {(a:number[],b:number[],c:number[],color:THREE.Color,uv:number[])=>void} tri
 * @param {Front[]} fronts */
export function appendMansard(
    plan,
    points,
    count,
    triangles,
    top,
    zinc,
    tri,
    fronts
) {
    const { edges, knee, cap, rise, lower } = plan;
    const slate = new THREE.Color(0x485261).lerp(zinc, 0.16);
    const uv = parisRoofCoordinates([...points, ...knee, ...cap], count, false);
    for (const v of uv) v[2] = -4000;
    const n = points.length;
    /** @param {number[][]} p @param {number} y */
    const at = (p, y) => p.map(([x, z]) => [x, y, z]);
    const eave = at(points, top),
        bend = at(knee, top + 2.9),
        crown = at(cap, top + rise);
    for (const [a, b, c] of triangles)
        tri(crown[c], crown[b], crown[a], zinc, [
            ...uv[c + 2 * n],
            ...uv[b + 2 * n],
            ...uv[a + 2 * n]
        ]);
    for (const edge of edges) {
        const { i, j, side, length } = edge;
        const a = side > 0 ? j : i,
            b = side > 0 ? i : j;
        tri(eave[a], eave[b], bend[b], slate, [
            0,
            0,
            -3000,
            length,
            0,
            -3000,
            length,
            1,
            -3000
        ]);
        tri(eave[a], bend[b], bend[a], slate, [
            0,
            0,
            -3000,
            length,
            1,
            -3000,
            0,
            1,
            -3000
        ]);
        tri(bend[a], bend[b], crown[b], zinc, [
            ...uv[n + a],
            ...uv[n + b],
            ...uv[2 * n + b]
        ]);
        tri(bend[a], crown[b], crown[a], zinc, [
            ...uv[n + a],
            ...uv[2 * n + b],
            ...uv[2 * n + a]
        ]);
        if (i >= count || length < 8 || lower < 0.65) continue;
        // Leave the mitred corners clear, including on oblique street fronts.
        const { nx, nz } = edge;
        const span = Math.hypot(
            knee[j][0] - knee[i][0],
            knee[j][1] - knee[i][1]
        );
        const shift = Math.abs(
            (knee[i][0] + knee[j][0] - points[i][0] - points[j][0]) * nz -
                (knee[i][1] + knee[j][1] - points[i][1] - points[j][1]) * nx
        );
        const usable = Math.min(length, span - shift) - 2;
        if (usable < 5) continue;
        fronts.push({
            x: (points[i][0] + points[j][0]) / 2,
            y: top,
            z: (points[i][1] + points[j][1]) / 2,
            nx,
            nz,
            length: usable,
            inset: lower
        });
    }
}

// Local +Z points into the roof. Each repeated detail uses one draw call
// across all active neighbourhoods and shares the scene's light and fog.
/** @param {string} name @param {number[][]} boxes */
function instances(name, boxes) {
    const geometry = new THREE.BufferGeometry();
    const positions = [],
        colors = [];
    for (const [x, y, z, w, h, d, tint] of boxes) {
        const box = new THREE.BoxGeometry(w, h, d)
            .translate(x, y, z)
            .toNonIndexed();
        const color = new THREE.Color(tint);
        positions.push(...box.attributes.position.array);
        for (let i = 0; i < 36; i++) colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(
        geometry,
        new THREE.MeshLambertMaterial({ vertexColors: true }),
        4096
    );
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
}

export function createParisRoofDetails() {
    const dormers = instances('Paris · zinc dormers', [
        [0, 1.26, 0.54, 1.36, 1.98, 1.16, 0xabaa9f],
        [0, 1.27, -0.06, 1.03, 1.54, 0.1, 0x293340],
        [0, 2.3, 0.48, 1.62, 0.18, 1.52, 0x858d99]
    ]);
    const stacks = instances('Paris · chimney stacks', [
        [0, 0.33, 0, 0.62, 1.9, 1.8, 0xb79a80],
        [0, 1.32, 0, 0.74, 0.16, 1.92, 0xd4c4ae],
        ...[-0.58, 0, 0.58].map((z) => [0, 1.64, z, 0.27, 0.52, 0.27, 0x874631])
    ]);
    const rails = instances('Paris · upper balconies', [
        [0, 0, -0.33, 1, 0.16, 0.84, 0xcac1ae],
        [0, 0.47, -0.68, 1, 0.78, 0.08, 0x42413f]
    ]);
    const group = new THREE.Group();
    group.add(dormers, stacks, rails);
    /** @type {Map<THREE.BufferGeometry,{fronts:Front[],sphere?:THREE.Sphere}>} */
    const batches = new Map();
    const matrix = new THREE.Matrix4();
    /** @param {THREE.InstancedMesh} mesh @param {Front} f @param {number} offset
     * @param {number} depth @param {number} y @param {number} scale @param {number} [width] */
    function place(mesh, f, offset, depth, y, scale, width = scale) {
        const { x, z, nx, nz } = f;
        const thickness = mesh === dormers ? (scale * f.inset) / 1.25 : scale;
        matrix.set(
            nz * width,
            0,
            nx * thickness,
            x - group.position.x + nz * offset + nx * depth,
            0,
            scale,
            0,
            y,
            -nx * width,
            0,
            nz * thickness,
            z - group.position.z - nx * offset + nz * depth,
            0,
            0,
            0,
            1
        );
        if (mesh.count === mesh.instanceMatrix.count) {
            const array = new Float32Array(mesh.count * 32);
            array.set(mesh.instanceMatrix.array);
            mesh.dispose();
            mesh.instanceMatrix = new THREE.InstancedBufferAttribute(
                array,
                16
            ).setUsage(THREE.DynamicDrawUsage);
        }
        mesh.setMatrixAt(mesh.count++, matrix);
    }
    return {
        group,
        /** @param {THREE.BufferGeometry} geometry @param {Front[]} fronts @param {{x:number,y:number,z:number}} [origin] */
        register(geometry, fronts, origin) {
            if (!fronts.length) return;
            const sphere = geometry.boundingSphere?.clone();
            if (sphere && origin) sphere.center.add(origin);
            batches.set(geometry, { fronts, sphere });
            geometry.addEventListener('dispose', () =>
                batches.delete(geometry)
            );
        },
        /** @param {{x:number,y:number,z:number}} p @param {string} quality @param {number} now */
        update(p, quality, now) {
            dormers.count = stacks.count = rails.count = 0;
            if (quality === 'low') return;
            const range = quality === 'high' ? 325 : 205;
            group.position.set(anchor(p.x), 0, anchor(p.z));
            for (const [geometry, { fronts, sphere }] of batches) {
                if (
                    sphere &&
                    sphere.center.distanceToSquared(p) >
                        (range + sphere.radius) ** 2
                )
                    continue;
                const born = geometry.attributes.buildingBorn?.getX(0);
                const age =
                    born === undefined
                        ? 1
                        : THREE.MathUtils.smoothstep(now - born, 0.25, 0.85);
                for (const f of fronts) {
                    const d2 =
                        (p.x - f.x) ** 2 + (p.y - f.y) ** 2 + (p.z - f.z) ** 2;
                    if (d2 >= range * range) continue;
                    const fade =
                        age *
                        (1 -
                            THREE.MathUtils.smoothstep(
                                Math.sqrt(d2),
                                range * 0.52,
                                range
                            ));
                    if (fade < 0.002) continue;
                    const bays = Math.max(1, Math.floor(f.length / 3.65));
                    for (let k = 0; k < bays; k++) {
                        place(
                            dormers,
                            f,
                            ((k + 0.5) / bays - 0.5) * f.length,
                            0.08,
                            f.y,
                            fade
                        );
                    }
                    place(rails, f, 0, 0, f.y - 2.95, fade, f.length);
                    if (f.length >= 10 && f.inset >= 1)
                        place(
                            stacks,
                            f,
                            -f.length * 0.34,
                            f.inset + 0.8,
                            f.y + 2.92,
                            fade
                        );
                }
            }
            for (const mesh of [dormers, stacks, rails]) {
                mesh.instanceMatrix.clearUpdateRanges();
                mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
                mesh.instanceMatrix.needsUpdate = true;
            }
        }
    };
}
