import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { MAX_MODEL_BYTES } from './modelFormat.js';
const loader = new GLTFLoader();
const HEADER_BYTES = 12;

// Read the GLB 2.0 header first. Allocate the exact decoded buffer once, so
// promoting a landmark still fits its original uncompressed byte budget.
/** @param {Response} response */
export async function readModel(response) {
    if (!response.ok || !response.body) throw Error('Missing model');
    const stream = /gzip/i.test(response.headers.get('Content-Encoding') || '')
        ? response.body
        : response.body.pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const header = new Uint8Array(HEADER_BYTES);
    let bytes = header;
    let offset = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (bytes === header && offset + value.length >= HEADER_BYTES) {
                header.set(value.subarray(0, HEADER_BYTES - offset), offset);
                const view = new DataView(header.buffer);
                const size = view.getUint32(8, true);
                if (
                    view.getUint32(0, true) !== 0x46546c67 ||
                    view.getUint32(4, true) !== 2 ||
                    size <= HEADER_BYTES ||
                    size > MAX_MODEL_BYTES
                )
                    throw Error('Invalid model header');
                bytes = new Uint8Array(size);
                bytes.set(header);
            }
            if (offset + value.length > bytes.length)
                throw Error('Excess model bytes');
            bytes.set(value, offset);
            offset += value.length;
        }
        if (offset !== bytes.length) throw Error('Truncated model');
        return bytes.buffer;
    } catch (error) {
        await reader.cancel();
        throw error;
    }
}

/** Local, self-contained GLBs. Keep original paths in development.
 * @param {string} url */
export async function loadModel(url) {
    if (!import.meta.env.PROD) return loader.loadAsync(url);
    const bytes = await readModel(await fetch(url + '.gz'));
    return loader.parseAsync(bytes, url.slice(0, url.lastIndexOf('/') + 1));
}
