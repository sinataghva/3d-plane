// The same signed 400 m cells are used in source data, baked pages and flight.
export const CELL = 400,
    CELLS = 6,
    PAGE = CELL * CELLS,
    SECTOR = 16;
export const CODE_MASK = (1 << 19) - 1,
    WOOD = 1 << 19;
export const TEXELS = 256,
    GUTTER = 2,
    EDGE = TEXELS + 2 * GUTTER,
    SLOTS = 4;
/** @param {number} n @param {number} size */
export const wrap = (n, size) => n - Math.floor(n / size) * size;
/** @param {number} x @param {number} z @param {number} size */
export const slot = (x, z, size) => wrap(x, size) + size * wrap(z, size);
