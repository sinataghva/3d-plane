import { groundPages } from '../scenery/groundPages.js';

// The heading-up transform is already in place. Keep committed flight
// imagery underneath the optional higher-resolution navigation tiles.
/** @param {CanvasRenderingContext2D} ctx
 * @param {import('../scenery/geography.js').Geography} world
 * @param {import('../scenery/cityStream.js').CityStream} stream
 * @param {{x:number,z:number}} position @param {number} scale @param {number} range */
export function drawPagedRadar(ctx, world, stream, { x, z }, scale, range) {
    const { minX, minZ, maxX, maxZ, width, depth } = world;
    const { surface, overview } = stream;
    const pager = groundPages(surface);
    ctx.scale(scale, scale);
    ctx.translate(-x, -z);
    ctx.beginPath();
    ctx.rect(minX, minZ, width, depth);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    // Cover even the rotated corners. If a window falls behind, fade the
    // whole image to its parent before a straight page edge can enter view.
    const radius = range * Math.SQRT1_2;
    /** @param {import('three').Vector4} rect */
    function opacity(rect) {
        const right = rect.x + rect.z,
            bottom = rect.y + rect.w;
        const margin = Math.min(
            rect.x <= minX ? Infinity : x - rect.x,
            rect.y <= minZ ? Infinity : z - rect.y,
            right >= maxX ? Infinity : right - x,
            bottom >= maxZ ? Infinity : bottom - z
        );
        return Math.max(0, Math.min(1, (margin - radius) / (range / 4)));
    }
    if (pager?.parent) {
        const { near, parent } = pager;
        const fine = opacity(near.rect);
        const coarse = fine < 1 ? opacity(parent.rect) : 0;
        if (fine < 1 && coarse < 1)
            ctx.drawImage(overview, minX, minZ, width, depth);
        if (coarse) {
            const r = parent.rect;
            ctx.globalAlpha = coarse;
            ctx.drawImage(parent.canvas, r.x, r.y, r.z, r.w);
        }
        if (fine) {
            const r = near.rect;
            ctx.globalAlpha = fine;
            ctx.drawImage(near.canvas, r.x, r.y, r.z, r.w);
        }
        ctx.globalAlpha = 1;
    } else {
        // WebGL keeps a full-region surface instead of moving windows.
        ctx.drawImage(
            surface.width > overview.width ? surface : overview,
            minX,
            minZ,
            width,
            depth
        );
    }
    stream.minimap?.draw(ctx, world, x, z, radius);
    // A real strip can be under one pixel wide at jet range.
    for (const runway of world.runways) {
        const points = runway.points;
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++)
            ctx.lineTo(points[i][0], points[i][1]);
        const strip = Math.max(runway.width || 45, 1.5 / scale);
        ctx.strokeStyle = '#fff2c4';
        ctx.lineWidth = strip + 1.8 / scale;
        ctx.stroke();
        ctx.strokeStyle = '#273c49';
        ctx.lineWidth = strip;
        ctx.stroke();
    }
}
