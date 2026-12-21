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
