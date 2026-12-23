import * as THREE from 'three';
import { cityPath, unpack } from './cityStream.js';
/** @param {string} url @param {THREE.PixelFormat} format @param {number} size @param {number} height @param {number} channels */
async function raster(url, size, height, format, channels) {
    const data = new Uint8Array(await (await unpack(url)).arrayBuffer());
    if (data.length !== size * height * channels)
        throw Error('Invalid raster ' + url);
    const t = new THREE.DataTexture(data, size, height, format);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
}
/** @param {string} id */
export async function ruralDetail(id) {
    if (id !== 'luxeuil' && id !== 'saint-cyr') return;
    const url = cityPath + id + '/',
        size = id === 'luxeuil' ? 2560 : 1536;
    try {
        const [forest, cover, grain] = await Promise.all([
            raster(url + 'forest', size, size, THREE.RedFormat, 1),
            raster(url + 'cover', 1536, 1344, THREE.RGFormat, 2),
            raster(cityPath + 'grain', 512, 512, THREE.RGBAFormat, 4)
        ]);
        grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
        grain.generateMipmaps = true;
        grain.minFilter = THREE.LinearMipmapLinearFilter;
        grain.anisotropy = 4;
        forest.generateMipmaps = true;
        forest.minFilter = THREE.LinearMipmapLinearFilter;
        return { forest, cover, grain };
    } catch (error) {
        console.warn('Missing rural detail', error);
    }
}
/** @param {import('./geography.js').Geography} world @param {THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>} terrain @param {NonNullable<Awaited<ReturnType<typeof ruralDetail>>>} detail */
export function attachRural(world, terrain, detail) {
    const { forest } = detail;
    const { minX, minZ, width, depth } = world;
    const span = Math.max(width, depth),
        size = forest.image.width;
    terrain.material.userData.rural = {
        ...detail,
        minX,
        minZ,
        width,
        depth,
        span
    };
    /** @param {number} x @param {number} z */
    return (x, z) => {
        const i = Math.floor(((x - minX) * size) / span),
            j = Math.floor(((z - minZ) * size) / span);
        return (
            i >= 0 &&
            i < size &&
            j >= 0 &&
            j < size &&
            forest.image.data?.[i + j * size] !== 153
        );
    };
}
