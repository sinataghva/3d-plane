import { schedulePage } from './pageScheduler.js';
import * as THREE from 'three';
import { cityPath, unpack } from './cityStream.js';
import { landStream } from './landStream.js';
import { EDGE, GUTTER, PAGE, SLOTS, TEXELS, wrap } from './landGrid.js';

/** @param {Uint8Array} data @param {number} width @param {number} height @param {boolean} [mip] */
function raster(data, width, height, mip = false) {
    const mono = data.length === width * height;
    if (!mono && data.length !== width * height * 4)
        throw Error('Invalid land raster');
    const t = new THREE.DataTexture(
        data,
        width,
        height,
        mono ? THREE.RedFormat : THREE.RGBAFormat
    );
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = mip;
    t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
}
const size = SLOTS * EDGE;

/** @param {import('./landStream.js').Landscape} manifest @param {string} url @param {import('./sceneryBudget.js').Budget} budget */
async function createSurface(manifest, url, budget) {
    const { width, height, wood, cover } = manifest;
    // CPU backing, GPU allocation including mip levels and decode scratch.
    const extra = (wood ? width * height : 1) + (cover ? 512 * 512 * 4 : 0);
    const lease = budget.reserve(
        8 * size * size + Math.ceil(extra * 2.4) + 512,
        extra,
        true
    );
    if (!lease) return;
    /** @param {string} file */
    const bytes = async (file) =>
        new Uint8Array(await (await unpack(file)).arrayBuffer());
    try {
        const [base, pattern] = await Promise.all([
            wood ? bytes(url + 'canopy') : new Uint8Array([153]),
            cover ? bytes(cityPath + 'grain') : null
        ]);
        const overview = raster(
            base,
            wood ? width : 1,
            wood ? height : 1,
            true
        );
        const grain = pattern ? raster(pattern, 512, 512, true) : null;
        if (grain) {
            grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
            grain.anisotropy = 4;
        }
        const backing = new Uint8Array(size * size * 4),
            atlas = raster(backing, size, size);
        const ages = new Uint8Array(4 * SLOTS * SLOTS),
            readiness = raster(ages, SLOTS * 2, SLOTS * 2);
        readiness.wrapS = readiness.wrapT = THREE.RepeatWrapping;
        lease.ready();
        return {
            material: { ...manifest, overview, grain, atlas, readiness },
            /** @param {number} x @param {number} z @param {number} amount */
            fade(x, z, amount) {
                const k = 2 * wrap(x, SLOTS) + 4 * SLOTS * wrap(z, SLOTS),
                    value = Math.round(amount * 255);
                if (ages[k] === value) return;
                ages[k] =
                    ages[k + 1] =
                    ages[k + 2 * SLOTS] =
                    ages[k + 2 * SLOTS + 1] =
                        value;
                readiness.needsUpdate = true;
            },
            /** @param {number} i @param {number} j @param {Uint8Array} bytes @param {unknown} renderer */
            upload(i, j, bytes, renderer) {
                const x = wrap(i, SLOTS) * EDGE,
                    z = wrap(j, SLOTS) * EDGE;
                for (let row = 0; row < EDGE; row++)
                    backing.set(
                        bytes.subarray(row * EDGE * 4, (row + 1) * EDGE * 4),
                        4 * (x + (z + row) * size)
                    );
                // Keep the CPU mirror for first draw and device recreation.
                const backend = /** @type {any} */ (renderer)?.backend;
                const gpu = backend?.get(atlas);
                if (
                    gpu?.texture &&
                    !gpu.texture.isDefaultTexture &&
                    gpu.texture.width === size &&
                    gpu.texture.height === size &&
                    backend.device?.queue
                )
                    backend.device.queue.writeTexture(
                        { texture: gpu.texture, origin: { x, y: z } },
                        bytes,
                        { bytesPerRow: 4 * EDGE },
                        [EDGE, EDGE]
                    );
                else atlas.needsUpdate = true;
            },
            dispose() {
                for (const t of [overview, grain, atlas, readiness])
                    t?.dispose();
                lease.release();
            }
        };
    } catch (error) {
        lease.release();
        console.warn('Missing ground detail', error);
    }
}

/** @param {string} url @param {boolean} gpu @param {import('./sceneryBudget.js').Budget} budget */
export async function ruralDetail(url, gpu, budget) {
    /** @type {import('./landStream.js').Landscape} */
    const manifest = await (await unpack(url + 'landscape')).json();
    if (
        manifest.page !== PAGE ||
        manifest.gutter !== GUTTER ||
        manifest.texels !== TEXELS
    )
        throw Error('Incompatible land grid');
    const surface =
        gpu && (manifest.wood || manifest.cover)
            ? await createSurface(manifest, url, budget)
            : undefined;
    const stream = landStream(
        manifest,
        gpu,
        budget,
        (name, signal) =>
            schedulePage(
                name.startsWith('index') ? 'flight' : 'detail',
                signal,
                async () => (await unpack(url + name, signal)).arrayBuffer()
            ),
        surface
    );
    return Object.assign(stream, {
        material: surface?.material,
        close() {
            stream.dispose();
            surface?.dispose();
        }
    });
}
