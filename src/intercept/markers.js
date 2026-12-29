// Impact pins are independent of the fused reports on either display.
/** @param {import('./types').Game} state */
export function markers(state) {
    /** @param {CanvasRenderingContext2D} ctx @param {(p:number[])=>number[]} project
     * @param {number} size @param {number[][]} [boxes] */
    return function draw(ctx, project, size, boxes) {
        ctx.save();
        const r = size ? Math.max(3, size / 45) : 8;
        ctx.lineWidth = r * 0.38;
        ctx.lineJoin = 'round';
        for (const p of state.pins) {
            const [x, y] = project([p.x, p.z]);
            const pad = 1.6 * r;
            boxes?.push([x - pad, y - pad, x + pad, y + pad]);
            ctx.fillStyle = '#b93128';
            ctx.strokeStyle = '#ffedb9';
            ctx.beginPath();
            ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x - r * 0.6, y - r * 0.6);
            ctx.lineTo(x + r * 0.6, y + r * 0.6);
            ctx.moveTo(x - r * 0.6, y + r * 0.6);
            ctx.lineTo(x + r * 0.6, y - r * 0.6);
            ctx.stroke();
        }
        ctx.restore();
    };
}
