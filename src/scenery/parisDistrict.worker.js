import { districtGeometry } from './parisDistrict.js';

/** @type {import('./parisDistrict.js').Grid} */
let grid;
let excluded = new Set();
self.onmessage = async ({ data }) => {
    if (data.grid) {
        grid = data.grid;
        excluded = new Set(data.excluded);
        return;
    }
    const { key, bytes } = data;
    try {
        const stream = new Blob([bytes]).stream();
        const source =
            bytes[0] === 31 && bytes[1] === 139
                ? stream.pipeThrough(new DecompressionStream('gzip'))
                : stream;
        const rows = await new Response(source).json();
        const result = districtGeometry(rows, grid, excluded);
        const transfer = [
            result.position,
            result.color,
            result.size,
            result.indices,
            result.offsets
        ].map((a) => a.buffer);
        self.postMessage({ key, result }, { transfer });
    } catch {
        self.postMessage({ key });
    }
};
