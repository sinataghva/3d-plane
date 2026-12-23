/** Focal length in drawing-buffer pixels, including camera zoom.
 * @param {import('three').PerspectiveCamera} camera @param {HTMLCanvasElement} canvas */
export function focalPixels(camera, canvas) {
    return 0.5 * canvas.height * camera.projectionMatrix.elements[5];
}
/** Keep the regional streaming limits while scaling close detail around a
 * 1080p, 75 degree reference view. @param {number} pixels */
export function detailScale(pixels) {
    return Math.max(0.84, Math.min(1.24, Math.sqrt(pixels / 704)));
}

/** Leave room for a fast jet to move between streaming scans. In dense
 * areas the first excluded tile can be much closer than the nominal radius.
 * @param {number} radius @param {number} scale @param {number} [excluded] */
export function roadReach(radius, scale, excluded = Infinity) {
    return Math.max(1, Math.min(radius * scale, excluded) - 100);
}
