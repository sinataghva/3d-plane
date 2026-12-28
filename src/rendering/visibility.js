// The last terrain ring must cover the entire fade even at a cell corner.
// Leave room behind it so the clipping plane never cuts through visible relief.
export const FADE_START = 30000;
export const FADE_END = 40000;
export const VIEW_FAR = FADE_END + 2000;
export const CLEAR_FACTOR = 0.000022 / 0.000165;
export const RELIEF_START = 14500;
export const RELIEF_END = 16000;
