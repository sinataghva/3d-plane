// Local metres. East is +X and south is +Z. Always floor signed cell
// coordinates so the compiler and both sides of the origin agree.
export const PACK = 2000,
    DISTRICT = 500,
    COLLISION = 250,
    MASK_SIZE = 128;
export const MAX_COLLISION_BYTES = 32 * 1024 ** 2;
/** @param {number} x @param {number} z */
export function districtIndex(
    x,
    z,
    originX = -MASK_SIZE / 2,
    originZ = -MASK_SIZE / 2
) {
    x -= originX;
    z -= originZ;
    if (x < 0 || x >= MASK_SIZE || z < 0 || z >= MASK_SIZE)
        throw RangeError('District outside the skyline mask: ' + x + ',' + z);
    return x + MASK_SIZE * z;
}
/** @param {{bounds:number[],origin:number[]}} data @param {number} size */
export function sceneryGrid(data, size) {
    const [south, west, north, east] = data.bounds;
    const mx = 111320 * Math.cos((data.origin[0] * Math.PI) / 180);
    const minX = (west - data.origin[1]) * mx,
        maxX = (east - data.origin[1]) * mx,
        minZ = (data.origin[0] - north) * 111320,
        maxZ = (data.origin[0] - south) * 111320;
    return {
        minX,
        maxX,
        minZ,
        maxZ,
        width: maxX - minX,
        depth: maxZ - minZ,
        terrainSegments: Math.max(256, size - 1)
    };
}

// Horizon pages group 3x3 flight packs. Position codes are relative to the
// individual 2 km block, with a separate vertical datum for each block.
export const HORIZON = 3 * PACK,
    HORIZONTAL_SCALE = 32,
    HEIGHT_SCALE = 8;
