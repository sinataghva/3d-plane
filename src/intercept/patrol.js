// Fictional game diagram in chart km from the NW corner. Boundaries describe
// defenders only. Wave generation has its own independent random sequence.
import { createWingman } from './squadron.js';
import { waveRandom } from './waves.js';
import { radarContact } from './contacts.js';

/** @typedef {import('./types').Friendly} Friendly */
/** @typedef {import('./types').Tactical} Tactical */
/** @typedef {Pick<import('../scenery/geography.js').Geography,'minX'|'minZ'|'width'|'depth'>} Bounds */
/** @typedef {Pick<import('../flight/physics.js').PlaneState,'position'|'yawAngle'>} Plane */
const width = 421.888,
    depth = 380.928;
// A and B share the bend west of Dubai. E and F share one diagonal.
// D is an inland AI reserve. Each point is in km from the chart origin.
const outlines = [
    [
        [0, 0],
        [81, 0],
        [83, 210],
        [125, 258],
        [142, depth],
        [0, depth]
    ],
    [
        [81, 0],
        [156, 0],
        [181, 224],
        [174, 270],
        [125, 258],
        [83, 210]
    ],
    [
        [156, 0],
        [255, 0],
        [242, 222],
        [219, 255],
        [181, 224]
    ],
    [
        [125, 258],
        [174, 270],
        [181, 224],
        [219, 255],
        [241, 327],
        [247, depth],
        [142, depth]
    ],
    [
        [255, 0],
        [345, 0],
        [345, 115],
        [288, 294],
        [241, 327],
        [219, 255],
        [242, 222]
    ],
    [
        [345, 0],
        [width, 0],
        [width, depth],
        [247, depth],
        [241, 327],
        [288, 294],
        [345, 115]
    ]
];
const patrols = [
    [61, 246],
    [139, 187],
    [209, 158],
    [175, 293],
    [259, 208],
    [349, 294]
];
const ground = [
    [48, 355],
    [238, 198],
    [292, 365]
];

/** @param {number[][]} points @param {number} x @param {number} z */
export function contains(points, x, z) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [a, b] = points[i],
            [c, d] = points[j];
        if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
            hit = !hit;
    }
    return hit;
}

/** @param {Friendly} site @param {import('./types').Point} p */
export function sees(site, p) {
    return site.kind === 'fighter'
        ? radarContact(site, site.yaw, p).radar
        : (site.x - p.x) ** 2 + (site.z - p.z) ** 2 <= site.range ** 2;
}

/** Choose a broad patrol area using friendly footprints alone. Score fixed
 * samples every 10 simulation seconds. Require a sustained advantage, then
 * finish the entire move and a dwell period before reconsidering.
 * @param {Friendly} awacs @param {Friendly[]} sources
 * @param {number[][]} centres @param {number[][]} samples */
export function supportFlight(awacs, sources, centres, samples) {
    let current = 0,
        candidate = -1,
        votes = 0,
        from = 0,
        since = 0,
        next = 0,
        duration = 0;
    const probe = { x: 0, y: 1200, z: 0 };
    function choose() {
        const scores = centres.map(() => 0);
        for (const [x, z] of samples) {
            probe.x = x;
            probe.z = z;
            if (sources.some((s) => s !== awacs && sees(s, probe))) continue;
            centres.forEach(([a, b], i) => {
                if (Math.hypot(a - x, b - z) < awacs.range - 12000) scores[i]++;
            });
        }
        const best = scores.indexOf(Math.max(...scores));
        return scores[best] >= scores[current] + 3 ? best : current;
    }
    return {
        /** @param {number} t */
        update(t) {
            if (t >= next) {
                next = t + 10;
                const best = choose();
                votes = candidate === best ? votes + 1 : 1;
                candidate = best;
                if (best !== current && votes >= 3) {
                    from = current;
                    current = best;
                    since = t;
                    const [a, b] = centres[from],
                        [x, z] = centres[current];
                    duration = Math.max(60, Math.hypot(x - a, z - b) / 110);
                    next = t + duration + 60;
                    votes = 0;
                }
            }
            const u = duration ? Math.min(1, (t - since) / duration) : 1;
            const f = u * u * (3 - 2 * u);
            const [a, b] = centres[from],
                [x, z] = centres[current];
            const angle = t / 100;
            awacs.x = a + (x - a) * f + 12000 * Math.sin(angle);
            awacs.z = b + (z - b) * f - 12000 * Math.cos(angle);
            const rate = duration ? (6 * u * (1 - u)) / duration : 0;
            awacs.yaw = Math.atan2(
                -((z - b) * rate + 120 * Math.sin(angle)),
                (x - a) * rate + 120 * Math.cos(angle)
            );
        },
        status: () => ({
            current,
            from,
            candidate,
            votes,
            since,
            duration,
            next
        })
    };
}

/** @param {Bounds} world @param {Plane} plane @param {number} seed
 * @param {boolean} demo @param {import('./squadron.js').Squadron} [squad] */
export function createPatrol(world, plane, seed, demo, squad) {
    const random = waveRandom(seed ^ 0x7db43231);
    /** @param {number[]} p */
    const chart = ([x, z]) => [
        world.minX + (x / width) * world.width,
        world.minZ + (z / depth) * world.depth
    ];
    const ids = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
    for (let i = 5; i > 0; i--) {
        const k = Math.floor(random() * (i + 1));
        [ids[i], ids[k]] = [ids[k], ids[i]];
    }
    // Redistribute a reserve draw uniformly across the five playable sectors.
    if (ids[3] === 'P6') {
        const j = [0, 1, 2, 4, 5][Math.floor(random() * 5)];
        [ids[3], ids[j]] = [ids[j], ids[3]];
    }
    const sectors = outlines.map((polygon, i) => ({
        zone: 'ABCDEF'[i],
        pilot: ids[i],
        points: polygon.map(chart)
    }));
    /** @param {string} id @param {Friendly['kind']} kind @param {number[]} pos @param {number} range @param {string} [zone] @returns {Friendly} */
    function sensor(id, kind, [x, z], range, zone = '') {
        return {
            id,
            kind,
            x,
            z,
            y: kind === 'ground' ? 0 : kind === 'awacs' ? 7500 : 3400,
            range,
            yaw: 0,
            zone
        };
    }
    const jets = sectors.map((s, i) =>
        sensor(s.pilot, 'fighter', chart(patrols[i]), 160000, s.zone)
    );
    const player = jets[ids.indexOf('P6')];
    const friends = jets
        .filter((j) => j !== player)
        .sort((a, b) => a.id.localeCompare(b.id));
    const sites = ground.map((p, i) =>
        sensor('G' + (i + 1), 'ground', chart(p), 85000)
    );
    const centres = [
        [155, 189],
        [110, 182],
        [212, 168],
        [270, 180]
    ].map(chart);
    const a1 = sensor('A1', 'awacs', centres[0], 180000);
    const sensors = [player, ...friends, ...sites, a1];
    const samples = Array.from({ length: 132 }, (_, i) =>
        chart([20 + 34 * (i % 12), 28 + 30 * Math.floor(i / 12)])
    );
    const support = supportFlight(a1, sensors, centres, samples);
    const pilots = squad
        ? friends.map((jet, i) => createWingman(jet, i, squad))
        : [];
    const routes = friends.map((jet) => ({
        jet,
        x: jet.x,
        z: jet.z,
        phase: random() * Math.PI * 2
    }));
    const start = { ...plane.position };
    /** @param {number} time @param {import('./types').Report[]} [tracks] */
    function move(time, tracks = []) {
        const p = plane.position;
        player.x = p.x;
        player.y = p.y;
        player.z = p.z;
        player.yaw = plane.yawAngle;
        for (const fly of pilots) fly(time, tracks);
        if (!squad)
            for (const { jet, x, z, phase } of routes) {
                // The airborne review starts facing north. Two test aircraft are
                // close enough to verify visual cues without waiting for a crossing.
                if (demo && (jet.id === 'P2' || jet.id === 'P5')) {
                    const left = jet.id === 'P2';
                    jet.x =
                        start.x + (left ? -62 : 245) + (left ? 2 : 4) * time;
                    jet.y = start.y + (left ? 25 : 16);
                    jet.z = start.z - (left ? 310 : 520) - time * 125;
                    jet.yaw = Math.atan2(125, left ? 2 : 4);
                } else {
                    const a = phase + time / 60;
                    jet.x = x + 13000 * Math.cos(a);
                    jet.z = z - 13000 * Math.sin(a);
                    jet.yaw = a + Math.PI / 2;
                }
            }
        support.update(time);
    }
    move(0);
    return { sectors, sensors, friends, move, status: support.status };
}
