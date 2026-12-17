import * as THREE from 'three';
import { Batch } from './parisArchitecture.js';

// Distance from the buffers. The same set reverses after a platform stop.
// Run the last carriage clear of the boundary before the hidden interval.
/** @param {number} seconds @param {number} length */
export function trainDistance(seconds, length) {
    const end = 15 + (length + 120) / 36;
    const cycle = 2 * end + 18 + 32;
    const t = ((((seconds + end) % cycle) + cycle) % cycle) - end;
    if (t > end + 18) return Infinity;
    const travel = Math.max(-t, t - 18, 0);
    return travel < 30 ? 0.6 * travel * travel : 36 * (travel - 15);
}

/** @param {boolean} metro */
function coach(metro) {
    const b = new Batch(),
        trim = metro ? 0x21968e : 0xaf3256;
    b.box(0, 0.35, 0, 2.54, 0.56, 15.9, 0x353943);
    b.box(0, 0.85, 0, 2.85, 2.54, 17.42, 0xd3dadb);
    b.box(0, 1.63, 0, 2.88, 1.02, 17.48, 0x233349);
    b.box(0, 1.3, 0, 2.9, 0.32, 17.5, trim);
    b.box(0, 3.39, 0, 2.44, 0.22, 16.9, 0x959fa5);
    for (const s of [-1, 1]) {
        b.box(0, 3.61, s * 4, 1.95, 0.19, 3.6, 0x6a747b);
        b.box(0, 0, s * 5.8, 2.2, 0.43, 2.8, 0x292d32);
        b.box(0, 0.88, s * 6.8, 2.92, 2.39, 1.46, trim);
        b.box(0, 1.72, s * 6.8, 2.94, 0.88, 0.94, 0x293f4c);
    }
    for (let i = -3; i <= 3; i++)
        b.box(0, 1.63, i * 1.82, 2.91, 1.03, 0.15, 0x81919b);
    return b.geometry();
}

/** @param {number[][]} points @param {(x:number,z:number)=>number} height */
function track(points, height) {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i],
            [u, v] = points[i - 1];
        lengths.push(lengths[i - 1] + Math.hypot(x - u, z - v));
    }
    const length = lengths[lengths.length - 1];
    /** @param {number} distance @param {THREE.Vector3} out */
    function sample(distance, out) {
        if (distance < 0 || distance > length) return false;
        let l = 0,
            r = points.length - 1;
        while (r - l > 1) {
            const m = (l + r) >> 1;
            if (lengths[m] < distance) l = m;
            else r = m;
        }
        const a = points[l],
            b = points[r];
        if (b[2]) return false;
        const t = (distance - lengths[l]) / (lengths[r] - lengths[l]);
        const x = THREE.MathUtils.lerp(a[0], b[0], t),
            z = THREE.MathUtils.lerp(a[1], b[1], t);
        out.set(
            x,
            b[3] === undefined
                ? height(x, z) + 0.2
                : THREE.MathUtils.lerp(a[3], b[3], t),
            z
        );
        return true;
    }
    return { length, sample };
}

/** @param {import('./geography.js').Geography} world @param {Record<string,number[][]>} routes */
export function createParisTrains(world, routes) {
    const mesh = new THREE.Group(),
        paint = new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        });
    const services = Object.entries(routes).map(([id, path], i) => ({
        ...track(path, world.height),
        offset:
            id === 'gare-nord'
                ? -19
                : id === 'gare-lyon'
                  ? -25
                  : [4, -37, 32, -14, 20, -28, -42][i],
        metro: false
    }));
    for (const path of world.quays?.bridges.metroPaths ?? []) {
        services.push({
            ...track(path, world.height),
            offset: services.length % 2 ? -0.46 : -0.32,
            metro: true
        });
    }
    const sets = [false, true].map((metro) => {
        const cars = new THREE.InstancedMesh(
            coach(metro),
            paint,
            services.length * 6
        );
        cars.frustumCulled = false;
        mesh.add(cars);
        return cars;
    });
    let time = 0;
    const front = new THREE.Vector3(),
        back = new THREE.Vector3(),
        car = new THREE.Object3D();
    /** @param {THREE.Vector3} camera @param {string} quality @param {number} delta */
    function update(camera, quality, delta) {
        time += delta;
        const range =
            quality === 'low' ? 1150 : quality === 'balanced' ? 1700 : 2450;
        for (const set of sets) set.count = 0;
        for (const s of services) {
            const cars = sets[Number(s.metro)];
            const distance = s.metro
                ? ((time * 15 - s.length * s.offset) % (s.length + 320)) - 90
                : trainDistance(time + s.offset, s.length);
            if (!Number.isFinite(distance)) continue;
            for (let i = 0; i < (s.metro ? 5 : 6); i++) {
                const d = distance + 10 + 18 * i;
                if (
                    !s.sample(d + 7, front) ||
                    camera.distanceToSquared(front) > range * range ||
                    !s.sample(d - 7, back)
                )
                    continue;
                car.position.lerpVectors(front, back, 0.5);
                car.lookAt(front);
                car.updateMatrix();
                cars.setMatrixAt(cars.count++, car.matrix);
            }
        }
        for (const set of sets) {
            set.visible = set.count > 0;
            set.instanceMatrix.needsUpdate = true;
        }
    }
    return {
        mesh,
        update,
        reset() {
            time = 0;
        },
        dispose() {
            for (const set of sets) {
                set.dispose();
                set.geometry.dispose();
            }
            paint.dispose();
        }
    };
}
