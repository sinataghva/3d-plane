import { checksum } from './bundleFormat.js';
import { TERRAIN_BYTES } from './terrainFormat.js';

// Fine terrain and water contact arrive together. Uniform cells only need
// one byte. Mixed cells store one bit per 8 m square, in north-to-south rows.
export const SHORE_SIDE = 512;
export const SHORE_BYTES = (SHORE_SIDE * SHORE_SIDE) / 8;
export const SHORE_LIMIT = TERRAIN_BYTES + SHORE_BYTES + 4;

/** @param {Uint8Array} heights @param {Uint8Array} mask */
export function withShore(heights, mask) {
    const packet = new Uint8Array(heights.length + mask.length + 4);
    packet.set(heights);
    packet.set(mask, heights.length);
    new DataView(packet.buffer).setUint32(
        packet.length - 4,
        checksum(packet.subarray(0, -4)),
        true
    );
    return packet;
}

/** @param {Uint8Array} bytes */
export function splitShore(bytes) {
    const end = bytes.length - 4;
    const size = end > TERRAIN_BYTES + 1 ? SHORE_BYTES : 1;
    const start = end - size;
    if (
        start < 28 ||
        (size === 1 && bytes[start] > 1) ||
        new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength
        ).getUint32(end, true) !== checksum(bytes.subarray(0, end))
    )
        throw Error('Invalid shoreline packet');
    return { heights: bytes.subarray(0, start), mask: bytes.slice(start, end) };
}

/** @param {Uint8Array} mask @param {number} u @param {number} v */
export function seaAt(mask, u, v) {
    if (mask.length === 1) return mask[0] === 1;
    /** @param {number} f */
    const index = (f) =>
        Math.max(0, Math.min(SHORE_SIDE - 1, Math.floor(f * SHORE_SIDE)));
    const n = index(u) + index(v) * SHORE_SIDE;
    return !!(mask[n >> 3] & (1 << (n & 7)));
}
