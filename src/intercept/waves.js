import { areas } from './lines.js';

export const WAVE_INTERVAL = 120;
export const GAME_SPEED = 200;

// Fictional game pins in km from the Gulf chart's north-west corner.
// Keep the first eight names in sync with the recorded French impact calls.
const targets = [
    { zone: 'A', name: areas[0], x: 61.34657240372477, z: 337.2947168613043 },
    { zone: 'B', name: areas[1], x: 151.87967999999998, z: 251.41248000000002 },
    { zone: 'B', name: areas[2], x: 168.7552, z: 239.98464 },
    { zone: 'C', name: areas[3], x: 194.06848, z: 217.12895999999998 },
    { zone: 'C', name: areas[4], x: 219.38175999999999, z: 194.27328 },
    { zone: 'E', name: areas[5], x: 257.35168, z: 262.84031999999996 },
    { zone: 'D', name: areas[6], x: 198.28735999999998, z: 354.26304 },
    { zone: 'F', name: areas[7], x: 297.17003575017236, z: 349.7455360333045 },
    { zone: 'A', name: 'Khalifa Port', x: 88.85, z: 297.42 },
    {
        zone: 'D',
        name: 'Al Madam',
        x: 201.58108787665043,
        z: 286.2901081293044
    },
    { zone: 'E', name: 'Dibba', x: 249.69288693213625, z: 204.24517531330423 },
    { zone: 'F', name: 'Saham', x: 311.80114517633433, z: 371.9560022453045 }
];
const origins = [
    { zone: 'A', name: 'Kish', x: 24.87643344950539, z: 104.62834710130454 },
    {
        zone: 'B',
        name: 'Bandar-e Lengeh',
        x: 112.11293750002004,
        z: 102.60637514930441
    },
    { zone: 'C', name: 'Qeshm', x: 206, z: 79 },
    { zone: 'E', name: 'Sirik', x: 334.45765441364847, z: 107.54095697730429 },
    {
        zone: 'F',
        name: 'Bandar-e Jask',
        x: 401.9000963268122,
        z: 204.84836273330433
    }
].map((site) => ({
    ...site,
    targets: targets.filter((t) => t.zone === site.zone || t.zone === 'D')
}));

// Size the render pools for the longest possible flight with no interceptions.
export const MAX_DRONES = Math.max(
    ...origins.map((site) => {
        const longest = Math.max(
            ...site.targets.map((t) => Math.hypot(t.x - site.x, t.z - site.z))
        );
        return (
            site.targets.length *
            Math.ceil((longest * 1000) / (GAME_SPEED * WAVE_INTERVAL))
        );
    })
);

/** @param {number} seed */
export function waveRandom(seed) {
    // Deterministic game draws, independent of weather and rendering.
    let n = seed >>> 0;
    return () => {
        n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
        return n / 4294967296;
    };
}

/** @param {{minX:number,minZ:number,width:number,depth:number}} world
 * @param {()=>number} random
 * @param {number[]} [remaining]
 * @param {()=>number} [targetRandom] Independent draw keeps the launch order stable. */
export function drawWave(world, random, remaining = [], targetRandom = random) {
    // Each sortie draws all five sites once per cycle, independent of defenders.
    if (!remaining.length) remaining.push(...origins.keys());
    const [index] = remaining.splice(
        Math.floor(random() * remaining.length),
        1
    );
    const site = origins[index];
    const x = world.minX + site.x * 1000;
    const z = world.minZ + site.z * 1000;
    const choices = site.targets.slice();
    return Array.from({ length: choices.length }, (_, i) => {
        const [target] = choices.splice(
            Math.floor(targetRandom() * choices.length),
            1
        );
        const endX = world.minX + target.x * 1000;
        const endZ = world.minZ + target.z * 1000;
        return {
            x,
            z,
            y: 1200 + i * 60,
            endX,
            endZ,
            distance: Math.hypot(endX - x, endZ - z),
            zone: site.zone,
            origin: site.name,
            city: target.name
        };
    });
}
