import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';

async function resize(bytes, width) {
    const source = await loadImage(bytes);
    if (source.width <= width) return bytes;
    const canvas = createCanvas(
        width,
        Math.round((source.height * width) / source.width)
    );
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, canvas.height);
    return canvas.toBuffer('image/png');
}

function chunk(bytes, kind, pad = 0) {
    const n = (bytes.length + 3) & ~3;
    const header = Buffer.alloc(8);
    header.writeUInt32LE(n);
    header.write(kind, 4);
    return Buffer.concat([header, bytes, Buffer.alloc(n - bytes.length, pad)]);
}

// Resize before decoding on the phone. Preserve the authored geometry,
// animation and material indices, including four-byte buffer alignment.
export async function mobileAircraft(dir) {
    const file = readFileSync('public/aircraft/rafale.glb');
    const end = 20 + file.readUInt32LE(12);
    const gltf = JSON.parse(file.subarray(20, end));
    const bin = file.subarray(end + 8);
    const images = new Map(gltf.images.map((i) => [i.bufferView, i]));
    const pieces = [];
    let offset = 0;
    for (const [index, view] of gltf.bufferViews.entries()) {
        const start = view.byteOffset || 0;
        let bytes = bin.subarray(start, start + view.byteLength);
        if (images.has(index)) {
            const smaller = await resize(bytes, 1536);
            if (smaller !== bytes) images.get(index).mimeType = 'image/png';
            bytes = smaller;
        }
        view.byteOffset = offset;
        view.byteLength = bytes.length;
        const pad = -bytes.length & 3;
        pieces.push(bytes, Buffer.alloc(pad));
        offset += bytes.length + pad;
    }
    gltf.buffers[0].byteLength = offset;
    const result = Buffer.concat([
        file.subarray(0, 12),
        chunk(Buffer.from(JSON.stringify(gltf)), 'JSON', 32),
        chunk(Buffer.concat(pieces), 'BIN')
    ]);
    result.writeUInt32LE(result.length, 8);
    writeFileSync(dir + 'rafale.glb', result);
    writeFileSync(
        dir + 'day.png',
        await resize(readFileSync('public/aircraft/day.webp'), 1024)
    );
}
