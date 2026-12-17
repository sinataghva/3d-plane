// Speeds in HUD km/h, vertical speeds in m/s and heights in metres AGL.
// Each row gives approach speed, sprint speed, climb rate and high cruise.
/** @type {Record<string, number[]>} */
const ranges = {
    cessna: [145, 190, 1.6, 160],
    mirage: [390, 740, 7, 620],
    phantom: [395, 680, 7, 540],
    rafale: [310, 750, 8, 620],
    'golden-crown': [300, 540, 5, 550],
    'alpha-jet': [270, 490, 5, 500],
    atlas: [260, 440, 3, 480]
};

/** @typedef {{soloOut:boolean, inheritedSolos?:boolean, settled:number, breakAge:number, rollElapsed:number, completedRolls:number}} Formation */
/** @typedef {{airborne:boolean, speed:number, height:number, vertical:number, bank:number, heading:number, power:number, gear:boolean, boost:boolean, smoke:boolean, formation?:Formation, remaining?:number}} Measurements */

/** One director per controlled aircraft. No route, scene or camera information.
 * @param {string} aircraft */
export function createMusicDirector(aircraft) {
    const [slow, fast, climb, high] = ranges[aircraft];
    /** @type {(Measurements & {time:number}) | undefined} */
    let last;
    /** @type {number | undefined} */
    let speed;
    let bearing = 0,
        sampledAt = -1,
        turnRate = 0;
    let phase = '',
        candidate = '',
        since = 0;
    /** @type {number | undefined} */
    let airborneSince;
    /** @type {number | undefined} */
    let groundedSince;
    let opening = true,
        heardAnthem = false,
        breaking = false,
        landed = false;
    let saluteAfter = 0,
        dropAfter = 0,
        until = 0;
    let special = '';
    /** @param {string} name @param {number} now @param {number} duration */
    function accent(name, now, duration) {
        special = name;
        until = now + duration;
    }
    /** @param {Measurements} m @param {number} now */
    return function read(m, now, anthemPlaying = false) {
        if (anthemPlaying) heardAnthem = true;
        const previous = last ?? m;
        const dt = Math.max(0.001, now - (last?.time ?? now));
        last = { ...m, time: now };
        const f = m.formation;
        const roll = !!(
            f &&
            f.rollElapsed > 0 &&
            previous.formation &&
            (!previous.formation.rollElapsed ||
                previous.formation.completedRolls !== f.completedRolls)
        );
        speed ??= m.speed;
        speed += (m.speed - speed) * (1 - Math.exp(-dt / 0.8));
        // A 120 Hz display may present every 60 Hz physics tick twice.
        // Measure the heading over a window, including through north.
        if (sampledAt < 0 || now - sampledAt >= 0.25) {
            const yaw = m.heading - bearing;
            turnRate =
                sampledAt < 0
                    ? 0
                    : Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) /
                      (now - sampledAt);
            bearing = m.heading;
            sampledAt = now;
        }
        const turning =
            Math.abs(m.bank) > (phase === 'turn' ? 0.22 : 0.39) &&
            turnRate > (phase === 'turn' ? 0.012 : 0.022);
        const rising = m.vertical > climb * (phase === 'climb' ? 0.55 : 1);
        const sprint =
            speed > fast * (phase === 'sprint' || phase === 'pass' ? 0.9 : 1);
        const lowHeight = aircraft === 'cessna' ? 65 : 180;
        const low = m.height < lowHeight * (phase === 'pass' ? 1.2 : 1);
        // A dip in a steep turn is not a landing. Once established, tolerate
        // small corrections in pitch, power and height on final.
        const onFinal = phase === 'approach';
        const approach =
            Math.abs(m.bank) < (onFinal ? 0.35 : 0.22) &&
            m.height < lowHeight * (onFinal ? 1.2 : 1) &&
            m.vertical < (onFinal ? 0.6 : -climb * 0.28) &&
            speed < slow * (m.gear ? 1.1 : 1) * (onFinal ? 1.06 : 1) &&
            m.power < (onFinal ? 0.78 : 0.68);
        let next = 'cruise';
        if (!m.airborne) {
            groundedSince ??= now;
            if (airborneSince != null && now - groundedSince > 0.36) {
                if (!landed && now - airborneSince > 2) {
                    accent('touchdown', now, 3.7);
                    landed = true;
                }
                airborneSince = undefined;
            }
            next =
                m.power > 0.7 && speed > 18 && m.speed >= speed
                    ? 'runway'
                    : 'taxi';
        } else {
            airborneSince ??= now;
            groundedSince = undefined;
            if (!previous.airborne && !landed && airborneSince === now)
                accent('liftoff', now, 4);
            if (landed && rising && m.power > 0.7) until = 0;
            if (now - airborneSince > 2 && m.height > 8) landed = false;
            if (approach) next = 'approach';
            else if (turning) next = 'turn';
            else if (m.boost) next = 'boost';
            else if (rising) next = 'climb';
            else if (sprint) next = low ? 'pass' : 'sprint';
            else if (m.vertical < -climb * (phase === 'descent' ? 0.55 : 1))
                next = 'descent';
            else if (m.height > high * (phase === 'high' ? 0.85 : 1))
                next = 'high';
            else if (f) next = 'formation';
            else if (
                aircraft === 'atlas' &&
                speed < (phase === 'dropRun' ? 410 : 390) &&
                m.height > (phase === 'dropRun' ? 85 : 100)
            )
                next = 'dropRun';
            if (m.smoke && !previous.smoke && now >= until)
                accent('smoke', now, 7);
            if (
                m.remaining != null &&
                previous.remaining != null &&
                m.remaining < previous.remaining &&
                now > dropAfter
            ) {
                accent('drop', now, 14);
                dropAfter = now + 18;
            }
        }
        if (next !== candidate) {
            candidate = next;
            since = now;
        }
        // Require a sustained change before offering a new phrase. A powered
        // go-around and deliberate boost need less confirmation.
        const goAround = phase === 'approach' && rising && m.power > 0.78;
        const dwell = !m.airborne
            ? 0.55
            : goAround || next === 'boost'
              ? 1.8
              : 3;
        if (!phase || now - since >= dwell) phase = next;
        if (f) {
            // Taking over mid-show must not count as ordering a break.
            if (f.inheritedSolos) return { cue: phase, roll };
            const french = aircraft === 'alpha-jet';
            const separated = french ? f.breakAge < 12 : f.soloOut;
            const returning = french && f.breakAge < 26;
            if (
                separated ||
                returning ||
                (breaking && f.settled < (french ? 0.5 : 1))
            ) {
                breaking = true;
                opening = false;
                until = 0;
                return {
                    cue: separated ? (french ? 'fan' : 'solos') : 'rejoin',
                    roll
                };
            }
            if (breaking) {
                breaking = false;
                // A rejoin under the current refrain already has its
                // resolution. Avoid playing the same refrain twice in a row.
                if (!anthemPlaying && now >= saluteAfter) {
                    if (french && !heardAnthem) accent('anthem', now, 9);
                    else accent('salute', now, french ? 21 : 9);
                    saluteAfter = now + 60;
                }
            } else if (
                opening &&
                f.settled > 4 &&
                !turning &&
                Math.abs(m.vertical) < climb
            ) {
                opening = false;
                accent('anthem', now, french ? 9 : 16);
            }
        }
        return { cue: now < until ? special : phase, roll };
    };
}
