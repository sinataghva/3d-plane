import { weaponImpacts } from '../effects/weaponImpacts.js';
import { calls } from './radio.js';
import { Vector3 } from 'three';

const COMPOUND_HP = 60;
const MAJOR_DAMAGE = 40;
export const TV_VIEW_RANGE = 30000;
export const TV_LOCK_RANGE = 25000;

export const presets = [
    { id: 'bombs', name: 'Bombs', bombs: 24, missiles: 0 },
    { id: 'mixed', name: 'Mixed', bombs: 12, missiles: 4 },
    { id: 'mavericks', name: 'Mavericks', bombs: 0, missiles: 6 }
];

// Local scenery coordinates. The city set is a stylized game landmark.
export const field = { x: 10380, z: 12620 };
export const wingHeights = [0.66, 1, 0.82, 0.8, 1.18, 0.54];
export const wingDepths = [0.66, 1, 0.85, 1, 0.76, 1];
// The same uneven roof profile drives the mesh and the collision surface.
// Each wing has a different weak spot, but they all share one damage fraction.
/** @param {number} wing @param {number} column @param {number} row */
export function roofDrop(wing, column, row) {
    const dx = column - (1 + ((wing * 5) % 6));
    const dz = row - (1 + ((wing * 3) % 5));
    const depth = Math.max(0, 1 - Math.hypot(dx, dz) / 4);
    return 7 + 25 * depth + 3 * Math.sin(17 * column + 7 * row + 13 * wing);
}

export const city = { x: 790, z: -2130 };
/** @param {number} angle */
export const circuit = (angle, lane = 0) => [
    field.x + (350 + lane) * Math.cos(angle),
    field.z + (224 + lane) * Math.sin(angle)
];
/** @param {(x:number,z:number)=>number} height @param {(text:string,voice?:import('./radio.js').Call)=>void} announce */
export function createMission(height, announce) {
    const center = new Vector3(field.x, height(field.x, field.z), field.z);
    const targets = [
        [-128, -80],
        [128, -80],
        [-128, 80],
        [128, 80],
        [0, 0],
        [0, 0],
        [city.x - field.x, city.z - field.z]
    ].map(([x, z], i) => {
        x += field.x;
        z += field.z;
        return {
            id: i + 1,
            name:
                i === 6
                    ? 'Pasteur'
                    : (i < 2 ? 'Shed ' : i < 4 ? 'Armor ' : 'Patrol ') +
                      (i + 1),
            position: new Vector3(x, height(x, z), z),
            moving: i === 4 || i === 5,
            yaw: 0,
            damage: 0,
            sections: i === 6 ? wingHeights.length : 1,
            max: i === 6 ? COMPOUND_HP : 1,
            get damageFraction() {
                return this.damage / this.max;
            },
            radius: i === 6 ? 68 : i < 4 ? 39 : 19,
            top: i === 6 ? 19 : i < 2 ? 10 : 4
        };
    });
    const practice = targets.slice(0, 6),
        second = targets.slice(6);
    let elapsed = 0,
        cleared = 0,
        restart = 0,
        round = 0;
    function move() {
        for (const t of [targets[4], targets[5]]) {
            if (t.damage) continue;
            const angle = elapsed * 0.054 + (t.id - 5) * Math.PI;
            const other = targets[t.id === 5 ? 5 : 4];
            const [u, v] = circuit(angle);
            const lane = other.damage
                ? Math.max(
                      0,
                      1 -
                          Math.hypot(
                              u - other.position.x,
                              v - other.position.z
                          ) /
                              80
                  ) * 14
                : 0;
            const [x, z] = circuit(angle, lane);
            t.position.set(x, height(x, z), z);
            t.yaw = Math.atan2(-224 * Math.cos(angle), -350 * Math.sin(angle));
        }
    }
    function reset() {
        elapsed = restart = cleared = 0;
        round++;
        for (const t of targets) t.damage = 0;
        move();
    }
    reset();
    const current = () => (cleared === 6 ? second : practice);
    /** @param {typeof targets[number]|undefined} t
     * @param {import('../effects/weaponImpacts.js').Weapon} [weapon] */
    function hit(t, weapon = 'agm65') {
        if (!t || !current().includes(t) || t.damage >= t.max) return false;
        const before = t.damage;
        t.damage = Math.min(t.max, t.damage + weaponImpacts[weapon].points);
        if (t === targets[6]) {
            if (t.damage === t.max) {
                restart = 5;
                announce(calls.success, 'success');
            } else {
                const id =
                    before === 0
                        ? 'direct'
                        : before < MAJOR_DAMAGE && t.damage >= MAJOR_DAMAGE
                          ? 'major'
                          : 'damage';
                announce(calls[id], id);
            }
        } else {
            cleared++;
            if (cleared === 6) announce(calls.handoff, 'handoff');
            else {
                const id = /** @type {const} */ (['hit1', 'hit2', 'hit3'])[
                    (cleared - 1) % 3
                ];
                announce(
                    calls[id] + ' · ' + t.name + ' · ' + cleared + '/6',
                    id
                );
            }
        }
        return true;
    }
    // Use the same oriented footprint for collision and near misses.
    // The wider TV selection tolerance does not determine damage.
    /** @param {typeof targets[number]} t @param {number} dx @param {number} dz */
    function practiceDistance(t, dx, dz) {
        const c = Math.cos(t.yaw),
            s = Math.sin(t.yaw);
        const shed = t.id <= 2;
        const x = Math.abs(dx * c - dz * s) - (shed ? 17.5 : 4.4);
        const z = Math.abs(dx * s + dz * c) - (shed ? 11.4 : 2.85);
        return Math.hypot(Math.max(0, x), Math.max(0, z));
    }
    /** @param {{x:number,z:number}} p
     * @param {import('../effects/weaponImpacts.js').Weapon} [weapon] */
    function impact(p, weapon = 'mk82') {
        if (cleared === 6) {
            // Only a named Maverick lock can score on the second objective.
            const site = targets[6];
            return (
                weapon === 'mk82' &&
                Math.hypot(p.x - site.position.x, p.z - site.position.z) <
                    site.radius &&
                hit(site, weapon)
            );
        }
        let scored = false;
        for (const t of practice) {
            if (t.damage === t.max) continue;
            const distance = practiceDistance(
                t,
                p.x - t.position.x,
                p.z - t.position.z
            );
            if (distance <= weaponImpacts[weapon].practiceRadius) {
                hit(t, weapon);
                scored = true;
            }
        }
        return scored;
    }
    return {
        targets,
        center,
        current,
        hit,
        impact,
        reset,
        checkpoint() {
            return {
                elapsed,
                restart,
                damage: targets.map((t) => t.damage),
                patrols: practice
                    .slice(4)
                    .map((t) => [t.position.x, t.position.z, t.yaw])
            };
        },
        /** @param {{elapsed:number,restart:number,damage:number[],patrols:number[][]}} saved */
        restore(saved) {
            if (
                !saved ||
                !Number.isFinite(saved.elapsed) ||
                saved.elapsed < 0 ||
                !Number.isFinite(saved.restart) ||
                saved.restart < 0 ||
                saved.restart > 5 ||
                !Array.isArray(saved.damage) ||
                saved.damage.length !== targets.length ||
                saved.damage.some(
                    (n, i) =>
                        !Number.isInteger(n) || n < 0 || n > targets[i].max
                ) ||
                !Array.isArray(saved.patrols) ||
                saved.patrols.length !== 2 ||
                saved.patrols.some(
                    (row) =>
                        !Array.isArray(row) ||
                        row.length !== 3 ||
                        !row.every(Number.isFinite) ||
                        Math.hypot(row[0] - field.x, row[1] - field.z) > 400
                )
            )
                return false;
            const score = saved.damage.slice(0, 6).filter(Boolean).length;
            if (
                (score < 6 && saved.damage[6]) ||
                Boolean(saved.restart) !== (saved.damage[6] === targets[6].max)
            )
                return false;
            elapsed = saved.elapsed;
            cleared = score;
            restart = saved.restart;
            targets.forEach((t, i) => {
                t.damage = saved.damage[i];
            });
            saved.patrols.forEach(([x, z, yaw], i) => {
                const t = targets[i + 4];
                t.position.set(x, height(x, z), z);
                t.yaw = yaw;
            });
            return true;
        },
        get round() {
            return round;
        },
        get cleared() {
            return cleared;
        },
        get complete() {
            return restart > 0;
        },
        get objective() {
            return cleared === 6 ? targets[6].position : center;
        },
        /** @param {number} dt */
        step(dt) {
            if (restart > 0) {
                restart -= dt;
                if (restart <= 0) reset();
                return;
            }
            elapsed += dt;
            move();
        },
        // Only the authored props extend the existing bomb collision surface.
        /** @param {number} x @param {number} z */
        roof(x, z) {
            if (Math.abs(x - field.x) > 400 && Math.abs(x - city.x) > 75)
                return -Infinity;
            for (const t of current()) {
                if (t.damage === t.max) continue;
                const dx = x - t.position.x,
                    dz = z - t.position.z;
                if (t.id === 7) {
                    if (Math.abs(dx) >= 54 || Math.abs(dz) >= 34) continue;
                    const wing = Math.floor((dx + 54) / 36) + (dz >= 0 ? 3 : 0);
                    const xLocal = dx - ((wing % 3) - 1) * 36;
                    const zLocal =
                        (dz - (wing < 3 ? -17 : 17)) / wingDepths[wing];
                    if (Math.abs(xLocal) >= 17 || Math.abs(zLocal) >= 15)
                        continue;
                    const column = Math.floor(((xLocal + 17) * 8) / 34);
                    const row = Math.floor(((zLocal + 15) * 7) / 30);
                    const drop = roofDrop(wing, column, row) * t.damageFraction;
                    return (
                        t.position.y +
                        3 +
                        wingHeights[wing] * Math.max(0, 15 - drop)
                    );
                } else if (practiceDistance(t, dx, dz) === 0)
                    return t.position.y + t.top;
            }
            return -Infinity;
        }
    };
}
