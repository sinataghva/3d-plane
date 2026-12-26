import { PACK, COLLISION, MAX_COLLISION_BYTES } from './spatial.js';

/** @typedef {[number, number, number, number]} ContactSize */
/** @typedef {Record<string, ContactSize>} Directory */
/** @typedef {{format:number, span:number, spawn:{x:number,z:number}, streetPacks:boolean, pages?:Directory, sectors?:Directory, branches?:Directory, levels?:number}} ContactIndex */
/** @typedef {(x:number,z:number,y:number)=>boolean} Contact */
/** @typedef {(buffer:ArrayBuffer)=>Contact} Decoder */

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let i = 0; i < 8; i++)
        value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
});

// 12 km contact sectors. Signed 16×16 groups above them limit every
// directory to 256 children even when the map is densely occupied.
export const CONTACT_GROUP = 16;

/** @param {Directory} directory @param {string} [sector] @param {number} [span] */
export function checkDirectory(directory, sector, span = 6) {
    if (!directory || typeof directory !== 'object' || Array.isArray(directory))
        throw Error('Invalid contact directory');
    for (const [key, sizes] of Object.entries(directory)) {
        if (
            !/^-?\d+,-?\d+$/.test(key) ||
            key
                .split(',')
                .some((n) => !Number.isSafeInteger(+n) || String(+n) !== n) ||
            (sector && sectorOf(key, span) !== sector) ||
            !Array.isArray(sizes) ||
            sizes.length !== 4 ||
            !sizes.every((n) => Number.isSafeInteger(n) && n >= 0) ||
            sizes[0] === 0 ||
            sizes[0] > MAX_COLLISION_BYTES ||
            sizes[1] === 0 ||
            sizes[1] > 2 * MAX_COLLISION_BYTES ||
            sizes[2] > 0xffffffff ||
            sizes[3] > sizes[0]
        )
            throw Error('Invalid collision page: ' + key);
    }
    return directory;
}

/** @param {string} key @param {number} [span] */
export function sectorOf(key, span = 6) {
    const [x, z] = key.split(',').map(Number);
    return Math.floor(x / span) + ',' + Math.floor(z / span);
}

/** Decompress directly into the reserved buffer. Some hosts apply HTTP content
 * encoding themselves, in which case fetch has already decoded the body.
 * @param {string} url @param {ContactSize} sizes @param {AbortSignal} signal */
export async function readContact(url, [bytes, , checksum], signal) {
    const response = await fetch(url, { signal });
    if (!response.ok || !response.body) throw Error('Missing collision data');
    const reader = (
        /gzip/i.test(response.headers.get('Content-Encoding') || '')
            ? response.body
            : response.body.pipeThrough(new DecompressionStream('gzip'))
    ).getReader();
    const data = new Uint8Array(bytes);
    let offset = 0,
        crc = 0xffffffff;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > bytes) {
            await reader.cancel();
            throw Error('Oversized contact response');
        }
        data.set(value, offset);
        offset += value.length;
        for (let i = 0; i < value.length; i++)
            crc = crcTable[(crc ^ value[i]) & 255] ^ (crc >>> 8);
    }
    if (offset !== bytes || (crc ^ 0xffffffff) >>> 0 !== checksum)
        throw Error('Invalid contact response');
    return data.buffer;
}

/** Check the cell and nested records once before the page enters the synchronous
 * reader. A broken ring count can otherwise make traversal run past a cell.
 * @param {ArrayBuffer} buffer @param {string} key */
function checkCells(buffer, key) {
    const words = new Int16Array(buffer),
        view = new DataView(buffer);
    const cells = new Set();
    function invalid() {
        throw Error('Invalid collision cell in ' + key);
    }
    for (let i = 0; i < words.length; ) {
        const u = words[i],
            v = words[i + 1];
        const address =
            Math.floor((u * COLLISION) / PACK) +
            ',' +
            Math.floor((v * COLLISION) / PACK);
        const id = u + ',' + v;
        if (address !== key || cells.has(id)) invalid();
        cells.add(id);
        const length = view.getInt32(i * 2 + 4, true);
        i += 4;
        const end = i + length;
        if (length <= 0 || end > words.length) invalid();
        while (i < end) {
            if (i + 5 > end || !Number.isFinite(view.getFloat64(i * 2, true)))
                invalid();
            const rings = words[i + 4];
            if (rings < 1) invalid();
            i += 5;
            for (let r = 0; r < rings; r++) {
                // Legacy source data contains a two-point ring, which
                // contributes no area. Preserve its harmless parity result.
                if (i >= end || words[i] < 2) invalid();
                i += 1 + words[i] * 2;
            }
        }
        if (i !== end) invalid();
    }
}

/** @param {ArrayBuffer} raw @param {number} split @param {string} key @param {Decoder} decode */
export function decodeContact(raw, split, key, decode) {
    /** @param {ArrayBuffer} buffer */
    function parse(buffer) {
        checkCells(buffer, key);
        return decode(buffer);
    }
    const primary = split
        ? parse(split === raw.byteLength ? raw : raw.slice(0, split))
        : null;
    const local =
        split === raw.byteLength ? null : parse(split ? raw.slice(split) : raw);
    return { primary, local };
}
