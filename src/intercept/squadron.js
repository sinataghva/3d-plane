/** @typedef {import('./types').Friendly} Friendly */
/** @typedef {import('./types').Report} Report */
/** @typedef {{departure:ReturnType<typeof import('./departure.js').createDeparture>,fire:(jet:Friendly,id:number)=>boolean}} Squadron */
const clamp = (/** @type {number} */ value, limit = 1) =>
    Math.max(-limit, Math.min(limit, value));
const angle = (/** @type {number} */ value) =>
    Math.atan2(Math.sin(value), Math.cos(value));

/** Arcade pilots only see fresh shared reports. A target remains reserved
 * by an airborne missile even when it crosses a sector boundary.
 * @param {Friendly} jet @param {number} index @param {Squadron} squad */
export function createWingman(jet, index, squad) {
    const homeX = jet.x,
        homeZ = jet.z;
    const cruise = 3650 + index * 180;
    let last = 0,
        next = 0,
        ready = 0,
        focus = 0;
    jet.ammo = 8;
    jet.reload = 0;
    jet.score = 0;
    /** @param {number} time @param {Report[]} tracks */
    return function fly(time, tracks) {
        const dt = time - last;
        last = time;
        if (squad.departure.update(jet, index, time) || dt <= 0) return;
        if (jet.reload) {
            jet.reload = jet.reload - dt < 1e-7 ? 0 : jet.reload - dt;
            if (!jet.reload) jet.ammo = 8;
        }
        let target = tracks.find(
            (r) =>
                r.id === jet.targetId &&
                r.owner === jet.id &&
                !r.engaged &&
                !r.age
        );
        if (time >= next || (!target && jet.targetId !== undefined)) {
            next = time + 0.25;
            let nearest = Infinity;
            for (const r of tracks) {
                if (r.owner !== jet.id || r.age || r.engaged) continue;
                const d = Math.hypot(jet.x - r.x, jet.z - r.z);
                // Keep the current contact through small ordering changes.
                const cost = d * (jet.targetId === r.id ? 0.76 : 1);
                if (cost < nearest) {
                    target = r;
                    nearest = cost;
                }
            }
            if (jet.targetId !== target?.id) focus = 0;
            jet.targetId = target?.id;
        }
        const orbit = time / 58 + index;
        let x = homeX + Math.cos(orbit) * 12000,
            z = homeZ - Math.sin(orbit) * 12000;
        const distance = target
            ? Math.hypot(target.x - jet.x, target.z - jet.z)
            : Infinity;
        if (target) {
            const travel = Math.min(48, distance / 490) * target.speed;
            const direction = (target.heading * Math.PI) / 180;
            x = target.x + Math.sin(direction) * travel;
            z = target.z - Math.cos(direction) * travel;
        }
        const speed = jet.speed ?? 155;
        const goal = target
            ? distance < 24000
                ? 270
                : 465
            : Math.hypot(x - jet.x, z - jet.z) > 26000
              ? 398
              : 220;
        jet.speed = speed + clamp(goal - speed, (goal > speed ? 8 : 11) * dt);
        const turn = angle(Math.atan2(jet.z - z, x - jet.x) - jet.yaw);
        const roll = jet.roll ?? 0;
        jet.roll = roll + clamp(clamp(-turn * 2.7, 1.1) - roll, 1.55 * dt);
        jet.yaw = angle(
            jet.yaw +
                clamp(
                    turn,
                    dt * (0.012 + (Math.abs(jet.roll) * 25) / jet.speed)
                )
        );
        const pitch = jet.pitch ?? 0;
        // A shared high cruise band keeps distant aircraft above coarse
        // terrain without loading any terrain pages for a teammate.
        const altitude = target ? Math.max(3300, target.y + 1900) : cruise;
        jet.pitch =
            pitch +
            clamp(clamp((altitude - jet.y) / 4200, 0.21) - pitch, dt * 0.24);
        jet.y += Math.sin(jet.pitch) * jet.speed * dt;
        const step = jet.speed * dt * Math.cos(jet.pitch);
        jet.x += Math.cos(jet.yaw) * step;
        jet.z -= Math.sin(jet.yaw) * step;
        jet.phase = jet.y < 2600 ? 'climb' : target ? 'intercept' : 'patrol';
        if (
            target &&
            jet.ammo &&
            time >= ready &&
            distance < 15800 &&
            Math.abs(turn) < 0.53 &&
            jet.y > 1700
        ) {
            focus += dt;
            if (focus >= 0.5 && squad.fire(jet, target.id)) {
                jet.ammo--;
                if (!jet.ammo) jet.reload = 30;
                ready = time + 2.6;
                jet.targetId = undefined;
                focus = 0;
            }
        } else focus = 0;
    };
}
