// Fictional shipping circuits on the Gulf chart in local kilometres.
// Tangent arcs join the legs. Follow the same speed on each circuit so
// vessels can never catch one another, even after a long flight or seek.
const km = 1000;

/** @param {number[][]} points @param {number} speed @param {number} offset */
function circuit(points, speed, offset) {
    const n = points.length;
    const joins = points.map(([x, z], i) => {
        const [ax, az] = points[(i + n - 1) % n],
            [bx, bz] = points[(i + 1) % n];
        const from = Math.atan2(z - az, x - ax),
            to = Math.atan2(bz - z, bx - x);
        const angle = Math.atan2(Math.sin(to - from), Math.cos(to - from));
        // Leave a straight between neighbouring arcs even on the shortest leg.
        const cut =
            km *
            0.46 *
            Math.min(Math.hypot(z - az, x - ax), Math.hypot(bz - z, bx - x));
        const radius = cut / Math.tan(angle / 2);
        return {
            x: x * km - Math.cos(from) * cut,
            z: z * km - Math.sin(from) * cut,
            endX: x * km + Math.cos(to) * cut,
            endZ: z * km + Math.sin(to) * cut,
            radius,
            from,
            to,
            angle
        };
    });
    let length = 0;
    const legs = joins.flatMap((p, i) => {
        const next = joins[(i + 1) % n];
        const corner = {
            x: p.x,
            z: p.z,
            yaw: p.from,
            r: p.radius,
            start: length
        };
        length += p.radius * p.angle;
        const line = { x: p.endX, z: p.endZ, yaw: p.to, r: 0, start: length };
        length += Math.hypot(next.x - p.endX, next.z - p.endZ);
        return [corner, line];
    });
    return { speed, legs, length, offset: offset * km };
}

export const shippingRoutes = [
    // Jebel Ali to northern approaches, returning offshore.
    circuit(
        [
            [-112, 85],
            [-32, 5],
            [2, -17],
            [0, -30],
            [-38, -5],
            [-118, 74],
            [-161, 103],
            [-161, 115]
        ],
        7.4,
        71.44
    ),
    // Fujairah and Sohar.
    circuit(
        [
            [62, -5],
            [62, 68],
            [77, 109],
            [111, 164],
            [125, 164],
            [90, 106],
            [72, 66],
            [76, -30],
            [68, -30]
        ],
        8.1,
        58.716713
    ),
    // Main Gulf transit around Musandam.
    circuit(
        [
            [-192, 20],
            [-110, -15],
            [-55, -32],
            [-4, -53],
            [30, -79],
            [52, -90],
            [76, -86],
            [86, -65],
            [90, 5],
            [115, 67],
            [163, 101],
            [189, 122],
            [196, 114],
            [166, 92],
            [123, 61],
            [98, 0],
            [95, -69],
            [86, -91],
            [59, -100],
            [36, -95],
            [-8, -63],
            [-57, -41],
            [-110, -30],
            [-192, 9]
        ],
        6.9,
        325
    ),
    // Offshore north of the main western transit.
    circuit(
        [
            [-173, -33],
            [-113, -39],
            [-67, -62],
            [-25, -69],
            [-28, -80],
            [-70, -75],
            [-119, -49],
            [-171, -49]
        ],
        6.3,
        103
    ),
    // Outer strait and Gulf of Oman.
    circuit(
        [
            [67, -124],
            [92, -113],
            [106, -88],
            [106, -22],
            [128, 35],
            [176, 56],
            [182, 44],
            [139, 23],
            [116, -25],
            [116, -90],
            [97, -124],
            [73, -137]
        ],
        7.8,
        53
    )
];

// Anchorages in small, irregular groups. The final field is orientation
// in chart degrees clockwise from east, with nearby bows roughly aligned.
const anchorages = [
    [-79, 64, -142],
    [-80.25, 65.45, -137],
    [-72, 55, -144],
    [-56, 40, -112],
    [-64, 44, -133],
    [-39, 26, -129],
    [-113, 94, -141],
    [-146, 123, -145],
    [54, 14, -109],
    [57.6, 20, -115],
    [55, 5, -116],
    [57.4, 30, -103],
    [74, 124, -121],
    [79, 134, -128],
    [51, -131, -148],
    [76, -144, -152],
    [37, -110, -142],
    [-107, -68, -130]
];

/** @typedef {{id:number, kind:'tanker'|'container',anchored:boolean,x:number,z:number,yaw:number,speed:number,route:number,phase:number}} Ship */

/** @param {Ship[]} ships @param {number} elapsedSeconds */
export function updateShipping(ships, elapsedSeconds) {
    for (const ship of ships) {
        if (ship.anchored) continue;
        const { length, legs } = shippingRoutes[ship.route];
        let distance = (ship.phase + elapsedSeconds * ship.speed) % length;
        if (distance < 0) distance += length;
        let i = legs.length - 1;
        while (i > 0 && legs[i].start > distance) i--;
        const { x, z, yaw, r, start } = legs[i];
        const delta = distance - start;
        if (r) {
            ship.yaw = yaw + delta / r;
            ship.x = x + r * (Math.sin(ship.yaw) - Math.sin(yaw));
            ship.z = z + r * (Math.cos(yaw) - Math.cos(ship.yaw));
        } else {
            ship.yaw = yaw;
            ship.x = x + delta * Math.cos(yaw);
            ship.z = z + delta * Math.sin(yaw);
        }
    }
}

// One 48-ship group per density step. Stagger additions on the same loops
// so a change in density leaves the original ships exactly in place.
const slots = [4, 5, 15, 3, 3];
/** @param {number} count @returns {Ship[]} */
export function createShipping(count) {
    /** @type {Ship[]} */
    const ships = [];
    for (let id = 0; id < count; id++) {
        const group = Math.floor(id / 48);
        const slot = id % 48;
        const anchored = slot >= 30;
        /** @type {Ship} */
        const ship = {
            id,
            kind: (id + group) % 3 === 1 ? 'container' : 'tanker',
            anchored,
            x: 0,
            z: 0,
            yaw: 0,
            speed: 0,
            route: -1,
            phase: 0
        };
        if (anchored) {
            const [x, z, bearing] = anchorages[slot - 30];
            const a = id * 2.4;
            const d = group === 0 ? 0 : group === 1 ? 2.16 : 3.85;
            ship.x = km * (x + d * Math.cos(a));
            ship.z = km * (z + d * Math.sin(a));
            ship.yaw = ((bearing + 7 * Math.sin(a)) * Math.PI) / 180;
        } else {
            let lane = 0,
                index = slot;
            // Put a different coast first in each of the first two slots.
            if (index === 1) index = 4;
            else if (index === 4) index = 1;
            while (index >= slots[lane]) {
                index -= slots[lane];
                lane++;
            }
            const { length, speed, offset } = shippingRoutes[lane];
            // Scatter the phases within reserved slots. Keep both lead ships
            // at fixed marks for repeatable camera and density comparisons.
            const jitter = id < 2 ? 0 : 0.095 * Math.sin(id * 8.46);
            ship.route = lane;
            ship.phase =
                offset + (length * (index + group / 3 + jitter)) / slots[lane];
            ship.speed = speed;
        }
        ships.push(ship);
    }
    updateShipping(ships, 0);
    return ships;
}
