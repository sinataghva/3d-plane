// Address one 2×2 block directly, without fetching a region-wide index.
// Each slot has a signed byte count (negative for an external overflow
// member) and a checksum. The last header word binds lengths to the key.
export const BLOCK_BYTES = 128 * 1024,
    MEMBER_BYTES = 256 * 1024,
    HEADER_BYTES = 36;

/** @param {string} name */
export function bundleEntry(name) {
    const road = /^r([1-9]\d*)-(\d+)\.gz$/.exec(name);
    const image = /^surface-([01])-(\d+)-(\d+)\.webp$/.exec(name) ?? [];
    if (!road && !image.length) return;
    const x = road ? +road[2] % +road[1] : +image[2];
    const z = road ? Math.floor(+road[2] / +road[1]) : +image[3];
    const family = road ? 'r' + road[1] : 's' + image[1];
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z))
        throw Error('Invalid scenery address');
    return {
        key:
            'bundles/' +
            family +
            '-' +
            Math.floor(x / 2) +
            '-' +
            Math.floor(z / 2) +
            '.bin',
        slot: (x % 2) + 2 * (z % 2)
    };
}

/** FNV-1a for accidental corruption and wrong-key responses.
 * @param {Uint8Array} data */
export function checksum(data, seed = 2166136261) {
    for (let i = 0; i < data.length; i++)
        seed = Math.imul(seed ^ data[i], 16777619);
    return seed >>> 0;
}

/** @param {string} key @param {Uint8Array} bytes */
export function headerChecksum(key, bytes) {
    return checksum(
        bytes.subarray(0, 32),
        checksum(new TextEncoder().encode(key))
    );
}

/** @param {string} key @param {Uint8Array<ArrayBuffer>} data */
export function decodeBlock(key, data) {
    if (data.length < HEADER_BYTES || data.length > BLOCK_BYTES)
        throw Error('Invalid scenery block size');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (view.getUint32(32, true) !== headerChecksum(key, data))
        throw Error('Invalid scenery block header');
    let offset = HEADER_BYTES;
    const slots = Array.from({ length: 4 }, (_, i) => {
        const length = view.getInt32(i * 8, true),
            hash = view.getUint32(i * 8 + 4, true);
        if (Math.abs(length) > MEMBER_BYTES || offset + length > data.length)
            throw Error('Invalid scenery member size');
        if (length <= 0) return { length, hash };
        const bytes = data.subarray(offset, offset + length);
        if (checksum(bytes) !== hash) throw Error('Corrupt scenery member');
        offset += length;
        return { length, hash, bytes };
    });
    if (offset !== data.length) throw Error('Unexpected scenery block suffix');
    return slots;
}
