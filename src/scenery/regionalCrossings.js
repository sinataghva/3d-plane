import { regionalGeometry } from './regionalGeometry.js';
import { Batch } from './parisArchitecture.js';
import * as THREE from 'three';
import {
    bridgeProfile,
    isSurfaceFeature,
    surfaceElevation
} from './surfaceFeatures.js';

// Match only mapped spans. Tehran and Luxeuil road structures own their
// existing decks. Their traffic must never follow a nearby railway profile.
/** @param {import('./geography.js').GeoData} data @param {(x:number,z:number)=>number} height */
export function regionalCrossings(data, height) {
    const group = new THREE.Group();
    /** @type {Map<number,{ax:number,az:number,dx:number,dz:number,length:number,profile:number[],rail:boolean,r:number,pier:boolean}[]>} */
    const cells = new Map();
    /** @type {Map<number,{batch:Batch,ox:number,oz:number}>} */
    const batches = new Map();
    const key = (x = 0, z = 0) =>
        Math.floor(x / 200) * 10000 + Math.floor(z / 200);
    if (data.regionalSites && !data.airfield?.includes('LFPB'))
        for (const f of data.features) {
            const rail = f.kind === 'rail';
            if (
                !f.line ||
                f.bridge !== 'yes' ||
                !isSurfaceFeature(f) ||
                (!rail &&
                    ![
                        'w226399141-0',
                        'w669578053-0',
                        'w318391135-0',
                        'w130639224-0'
                    ].includes(f.id))
            )
                continue;
            const p = f.points,
                first = p[0],
                last = p[p.length - 1];
            const span = Math.hypot(last[0] - first[0], last[1] - first[1]);
            if (span < 3 || span > 320) continue;
            f.deckRise = Math.min(rail ? 2.45 : 1.04, span * 0.043);
            const profile = bridgeProfile(f, height);
            if (!profile) continue;
            // The rail ribbon and physical slab sample identical short chords.
            const knots = [first];
            for (let i = 1; i < p.length; i++) {
                const [a, b] = p[i - 1],
                    [u, v] = p[i],
                    n = Math.ceil(Math.hypot(u - a, v - b) / 4);
                for (let j = 1; j <= n; j++)
                    knots.push([a + ((u - a) * j) / n, b + ((v - b) * j) / n]);
            }
            f.points = knots;
            const r = rail ? 2.12 : (f.width || 4) / 2 + 0.24;
            const tile = key(first[0] / 5, first[1] / 5);
            let block = batches.get(tile);
            if (!block) {
                block = {
                    batch: new Batch(),
                    ox: (Math.floor(first[0] / 1000) + 0.5) * 1000,
                    oz: (Math.floor(first[1] / 1000) + 0.5) * 1000
                };
                batches.set(tile, block);
            }
            const { batch: b, ox, oz } = block;
            for (let i = 1; i < knots.length; i++) {
                const [ax, az] = knots[i - 1],
                    [bx, bz] = knots[i],
                    dx = bx - ax,
                    dz = bz - az,
                    length = Math.hypot(dx, dz);
                if (length < 0.01) continue;
                const y = surfaceElevation(profile, ax, az, height(ax, az)),
                    v = surfaceElevation(profile, bx, bz, height(bx, bz));
                const a = (s = 0, k = 0) => [
                        ax - ox - (s * dz) / length,
                        y + k,
                        az - oz + (s * dx) / length
                    ],
                    q = (s = 0, k = 0) => [
                        bx - ox - (s * dz) / length,
                        v + k,
                        bz - oz + (s * dx) / length
                    ];
                b.quad(a(-r), q(-r), q(r), a(r), rail ? 0x867c6f : 0x85827b);
                b.quad(
                    a(-r, -0.56),
                    q(-r, -0.56),
                    q(r, -0.56),
                    a(r, -0.56),
                    0x6a635c
                );
                for (const s of [-r, r]) {
                    b.quad(a(s, -0.56), q(s, -0.56), q(s), a(s), 0xb9ac98);
                    b.bar(a(s, 0.45), q(s, 0.45), 0.12, 0x737777);
                    b.bar(a(s), a(s, 0.51), 0.13, 0x636661);
                }
                const pier = span > 40 && i % 8 === 0 && i < knots.length - 3;
                if (pier)
                    b.column(ax - ox, y - 6, az - oz, 0.69, 5.55, 0xaaa090);
                const seg = { ax, az, dx, dz, length, profile, rail, r, pier };
                for (
                    let x = Math.floor((Math.min(ax, bx) - r) / 200);
                    x <= Math.floor((Math.max(ax, bx) + r) / 200);
                    x++
                )
                    for (
                        let z = Math.floor((Math.min(az, bz) - r) / 200);
                        z <= Math.floor((Math.max(az, bz) + r) / 200);
                        z++
                    ) {
                        const k = x * 10000 + z,
                            list = cells.get(k) || [];
                        list.push(seg);
                        cells.set(k, list);
                    }
            }
        }
    const paint = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide
    });
    for (const { batch, ox, oz } of batches.values()) {
        const mesh = new THREE.Mesh(regionalGeometry(batch), paint);
        mesh.position.set(ox, 0, oz);
        mesh.receiveShadow = mesh.castShadow = true;
        group.add(mesh);
    }
    function sample(x = 0, z = 0, y = Infinity) {
        const cell = cells.get(key(x, z));
        if (cell)
            for (const {
                ax,
                az,
                dx,
                dz,
                length,
                profile,
                rail,
                r,
                pier
            } of cell) {
                if (!rail && y === Infinity) continue;
                const u = x - ax,
                    v = z - az,
                    t = (u * dx + v * dz) / length;
                if (
                    pier &&
                    y !== Infinity &&
                    u * u + v * v < 0.48 &&
                    y <= surfaceElevation(profile, ax, az, height(ax, az))
                )
                    return height(ax, az);
                if (
                    t < 0 ||
                    t > length ||
                    Math.abs(u * dz - v * dx) > r * length
                )
                    continue;
                const top = surfaceElevation(profile, x, z, height(x, z));
                if (y === Infinity || (y <= top + 0.12 && y >= top - 0.56))
                    return top;
            }
        return undefined;
    }
    return {
        group,
        railHeight: (x = 0, z = 0) => sample(x, z) ?? height(x, z),
        contains: (x = 0, z = 0, y = 0) => sample(x, z, y) !== undefined
    };
}
