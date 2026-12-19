/** @type {WeakMap<object,ReturnType<typeof import('./mission.js').createMission>>} */
const missions = new WeakMap();
/** @param {import('../scenery/geography.js').Geography} world @param {ReturnType<typeof import('./mission.js').createMission>|null} mission */
export function setRangeMap(world, mission) {
    if (mission) missions.set(world, mission);
    else missions.delete(world);
}
/** Keep town and landmark captions clear of the active objective.
 * @param {number[][]} boxes @param {object} world @param {number} scale @param {(p:number[])=>number[]} project */
export function reserveRangeLabels(boxes, world, scale, project) {
    const m = missions.get(world);
    if (!m) return;
    if (m.cleared === 6 || scale * 160 <= 24) {
        const [x, y] = project([m.objective.x, m.objective.z]);
        boxes.push([x - 62, y - 34, x + 62, y + 14]);
    } else
        for (const t of m.current()) {
            const [x, y] = project([t.position.x, t.position.z]);
            boxes.push([x - 14, y - 14, x + 14, y + 14]);
        }
}
/** @param {CanvasRenderingContext2D} ctx @param {import('../scenery/geography.js').Geography} world @param {number} scale @param {(point:number[])=>number[]} project */
export function drawRange(ctx, world, scale, project, radar = false) {
    const m = missions.get(world);
    if (!m) return;
    const points =
        m.cleared === 6 || scale * 160 > (radar ? 3 : 24)
            ? m.current()
            : [
                  {
                      position: m.center,
                      name: 'Southern Range',
                      damage: undefined,
                      max: 0,
                      id: 0
                  }
              ];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px system-ui';
    for (const t of points) {
        const [x, y] = project([t.position.x, t.position.z]);
        const done = t.damage !== undefined && t.damage === t.max;
        const r = radar ? (points.length > 1 ? 2.45 : 6) : 11;
        ctx.fillStyle = done ? '#79e5c1' : '#ffd079';
        ctx.strokeStyle = '#152a30';
        ctx.lineWidth = radar ? 1 : 2;
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (!radar) {
            const name = done ? '✓' : t.id && t.id <= 6 ? String(t.id) : t.name;
            if (name.length > 2) {
                ctx.lineWidth = 4;
                ctx.strokeText(name, x, y - 21);
                ctx.fillText(name, x, y - 21);
            } else {
                ctx.fillStyle = '#13222b';
                ctx.fillText(name, x, y);
            }
        }
    }
    ctx.restore();
}
