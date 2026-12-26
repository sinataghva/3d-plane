import * as THREE from 'three';

/** Fit the actual glyph ink, including wider Persian digits, inside the decal.
 * @param {number} number @param {number} side @param {boolean} [mobile] */
export function createGoldenCrownNumber(number, side, mobile = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to draw display numbers');
    const text = side < 0 ? String(number) : '۱۲۳۴۵۶'[number - 1];
    ctx.font = 'bold 300px serif';
    const metrics = ctx.measureText(text);
    const width =
        metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
    const height =
        metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    const scale = Math.min(224 / width, 340 / height);
    ctx.translate(128, 192);
    ctx.scale(scale, scale);
    const x =
        (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2;
    const y =
        (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) /
        2;
    ctx.translate(x, y);
    return goldenCrownDecal(ctx, text, mobile, 14 / scale);
}

/** Draw the fin number or curved fuselage serial at the current origin.
 * @param {CanvasRenderingContext2D} ctx @param {string} text
 * @param {boolean} mobile @param {number} stroke
 * @param {boolean} [back] @param {number} [maxWidth] */
export function goldenCrownDecal(
    ctx,
    text,
    mobile,
    stroke,
    back = false,
    maxWidth
) {
    ctx.fillStyle = '#172128';
    if (mobile) {
        // Add a little weight to thin strokes before generating mipmaps.
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(text, 0, 0, maxWidth);
    }
    ctx.fillText(text, 0, 0, maxWidth);
    const map = new THREE.CanvasTexture(ctx.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    if (mobile) map.anisotropy = 4;
    // Keep fractional coverage on phones. A hard alpha cutoff can discard
    // every pixel of a small oblique digit. Test depth against the opaque jet.
    return new THREE.MeshStandardMaterial({
        map,
        userData: mobile ? { paintedMarking: true } : {},
        roughness: 0.46,
        transparent: mobile,
        depthWrite: !mobile,
        alphaTest: mobile ? 0 : 0.4,
        side: !mobile
            ? THREE.DoubleSide
            : back
              ? THREE.BackSide
              : THREE.FrontSide
    });
}
