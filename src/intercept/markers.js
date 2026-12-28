/** @param {import('./types').Game} state @param {import('./types').Aim[]} aims
 * @param {import('./types').Tactical} [picture] */
export function markers(state, aims, picture) {
    /** @param {CanvasRenderingContext2D} ctx @param {(p:number[])=>number[]} project @param {number} size */
    return function draw(ctx, project, size) {
        ctx.save();
        const r = size ? Math.max(4, size / 55) : 8;
        ctx.lineWidth = r * 0.38;
        ctx.lineJoin = 'round';
        for (const p of state.pins) {
            const [x, y] = project([p.x, p.z]);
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
        // The large chart has the fused tracks. Only visual contacts belong
        // on the minimap, regardless of how many other sensors have a report.
        if (picture && !size) {
            ctx.restore();
            return;
        }
        for (const a of aims) {
            if (!a.visual) continue;
            const d = state.drones.find((d) => d.id === a.id);
            if (!d) continue;
            const [x, y] = project([d.x, d.z]);
            ctx.beginPath();
            ctx.moveTo(x, y - r);
            ctx.lineTo(x + r, y);
            ctx.lineTo(x, y + r);
            ctx.lineTo(x - r, y);
            ctx.closePath();
            ctx.fillStyle = state.shots.some((s) => s.targetId === d.id)
                ? '#ffdb6c'
                : '#ff5a47';
            ctx.strokeStyle = '#281812';
            ctx.stroke();
            ctx.fill();
        }
        ctx.restore();
    };
}
