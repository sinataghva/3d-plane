import * as THREE from 'three';
import relief from '../../data/tehran/alborz.json';

const { smoothstep } = THREE.MathUtils;

/** Distant relief only. No flight physics, collision or map tiles.
 * @param {import('./geography.js').Geography} world */
export function createTehranHorizon(world) {
    const { longitudes, latitudes, offset, step, values } = relief;
    const cols = longitudes.length,
        rows = latitudes.length;
    const [lat, lon] = world.data.origin;
    const mx = 111320 * Math.cos((lat * Math.PI) / 180);
    const xs = longitudes.map((v) => (v - lon) * mx);
    const zs = latitudes.map((v) => (lat - v) * 111320);
    const ox = (xs[0] + xs[cols - 1]) / 2,
        oz = (zs[0] + zs[rows - 1]) / 2;
    const geometry = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3);
    geometry.setAttribute('position', pos);
    const colors = new THREE.BufferAttribute(
        new Uint8Array(pos.count * 4),
        4,
        true
    );
    const rock = new THREE.Color(0x536985),
        snow = new THREE.Color(0xf0f6ff);
    const color = new THREE.Color();
    const strength = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
        const x = xs[i % cols],
            z = zs[Math.floor(i / cols)];
        // Keep clear of the playable DEM and its 3 km transition apron.
        const beyond = Math.max(world.minX - x, x - world.maxX, world.minZ - z);
        const edge = Math.min(
            x - xs[0],
            xs[cols - 1] - x,
            z - zs[0],
            zs[rows - 1] - z
        );
        const fade = smoothstep(beyond, 3100, 8700) * smoothstep(edge, 0, 8000);
        const height = offset + step * values[i] - world.baseElevation;
        strength[i] = fade * smoothstep(height * fade, 360, 2500);
        pos.setXYZ(i, x - ox, Math.max(0, height) * fade, z - oz);
    }
    // Visit the nearest rows first and work out from the city in each
    // direction. The nearer slopes write depth before the ones behind
    // them, so translucent layers don't accumulate into dark streaks.
    const triangles = new Uint16Array((cols - 1) * (rows - 1) * 6);
    let count = 0;
    const middle = xs.findIndex((x) => x >= 0);
    for (let row = rows - 2; row >= 0; row--) {
        for (let col = 0; col < cols - 1; col++) {
            const x = col < middle ? middle - 1 - col : col;
            const a = row * cols + x,
                b = a + cols;
            if (
                !(
                    strength[a] ||
                    strength[b] ||
                    strength[a + 1] ||
                    strength[b + 1]
                )
            )
                continue;
            triangles[count++] = a;
            triangles[count++] = b;
            triangles[count++] = a + 1;
            triangles[count++] = b;
            triangles[count++] = b + 1;
            triangles[count++] = a + 1;
        }
    }
    geometry.setIndex(
        new THREE.BufferAttribute(triangles.subarray(0, count), 1)
    );
    geometry.computeVertexNormals();
    const normals = geometry.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i),
            nx = normals.getX(i),
            ny = normals.getY(i),
            nz = normals.getZ(i);
        const sun = Math.max(0, -nx * 0.4 + ny * 0.22 + nz * 0.88);
        const cap = smoothstep(
            y + world.baseElevation - (1 - ny) * 4150 - 110 * sun,
            3150,
            4090
        );
        color
            .copy(rock)
            .lerp(snow, cap)
            .multiplyScalar(0.27 + sun * 0.73);
        const alpha = strength[i] * 0.83;
        colors.setXYZW(i, color.r, color.g, color.b, alpha);
    }
    geometry.setAttribute('color', colors);
    geometry.deleteAttribute('normal');
    const material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        fog: false,
        transparent: true,
        depthWrite: true,
        depthFunc: THREE.LessDepth
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(ox, 0, oz);
    mesh.name = 'Alborz with snow-capped Damavand';
    return mesh;
}
