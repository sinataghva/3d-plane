import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailLifetime } from './aircraftDetail.js';
import { disposeModel } from './modelResources.js';
import { createTigerGear } from './goldenCrown.js';
import { createMirageGear } from './mirage.js';

/** @typedef {{group:T.Group,type:'f5'|'airliner'|'mirage'|'robin',geometry:T.BufferGeometry,material:T.MeshLambertMaterial,spots:import('../scenery/parkedAircraft.js').ParkingSpot[]}} ParkedBatch */

/** Two projections keep the display team's artwork off the military aircraft.
 * This is a fictional apron scheme. Leave individual service numbers unset.
 * @param {boolean} wing */
function camouflage(wing) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const g = c.getContext('2d');
    if (!g) throw Error('Missing canvas for aircraft paint');
    if (!wing) g.scale(1, 0.5);
    g.fillStyle = '#be9d6c';
    g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 19; i++) {
        g.fillStyle = i % 2 ? '#52462e' : '#425032';
        const x = (i % 5) * 250 + 62 * Math.sin(i),
            y = Math.floor(i / 5) * 155 + 48 * Math.cos(i);
        g.beginPath();
        for (let j = 0; j <= 90; j++) {
            const a = (j * Math.PI) / 45,
                r = 1 + 0.22 * Math.sin(a * 3 + i) + 0.17 * Math.cos(a * 4 + i);
            g.lineTo(x + Math.cos(a) * r * 131, y + Math.sin(a) * r * 84);
        }
        g.fill();
    }
    for (const [r, col] of /** @type {[number,string][] } */ ([
        [22, '#aa2928'],
        [15, '#faf6e9'],
        [8, '#127653']
    ])) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(wing ? 324 : 727, wing ? 109 : 289, r, 0, 7);
        g.fill();
    }
    if (!wing) {
        for (const [i, tint] of ['#19613c', '#faf6e9', '#ba2935'].entries()) {
            g.fillStyle = tint;
            g.fillRect(107, 55 + i * 12, 121, 12);
        }
        // The two halves of this atlas differ only in lettering direction.
        g.drawImage(c, 0, 0, 1024, 256, 0, 512, 1024, 512);
        g.fillStyle = '#192223';
        g.font = 'bold 21px sans-serif';
        g.textAlign = 'center';
        g.fillText('IIAF', 562, 309);
        g.scale(-1, 1);
        g.fillText('IIAF', -562, 821);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

/** Flatten only the exterior. Merge opaque small parts by finish and share
 * the resulting draws across the whole visible row, including landing gear.
 * @param {T.Group} body @param {ParkedBatch['type']} type
 * @param {number} capacity */
function bake(body, type, capacity) {
    const solid = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.16,
        side: T.DoubleSide
    });
    const paint = () =>
        new T.MeshStandardMaterial({
            roughness: 0.5,
            metalness: 0.08,
            side: T.DoubleSide
        });
    const hull = paint(),
        wing = paint();
    /** @type {Map<T.Material,T.BufferGeometry[]>} */
    const parts = new Map();
    body.updateMatrixWorld(true);
    body.traverseVisible((o) => {
        if (!(o instanceof T.Mesh)) return;
        const m = o.material;
        const cockpit = o.userData.joint === 'Cockpit';
        if (cockpit && /Suit|Visor|Belt|Pale|Skin/.test(m.name)) return;
        const g = o.geometry.index
            ? o.geometry.toNonIndexed()
            : o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        const p = g.attributes.position;
        const military =
            type === 'f5' && !cockpit && /tiger|Ivory|CrownGreen/.test(m.name);
        const finish = military
            ? /Wing/.test(m.name)
                ? wing
                : hull
            : m.map || m.transparent
              ? m
              : solid;
        for (const key of Object.keys(g.attributes)) {
            if (
                key === 'position' ||
                key === 'normal' ||
                (key === 'color' && finish === solid) ||
                (key === 'uv' && finish !== solid)
            )
                continue;
            g.deleteAttribute(key);
        }
        if (military) {
            const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2);
            let side = 0;
            for (let i = 0; i < p.count; i++) {
                // Pick once per triangle to avoid interpolating between halves.
                if (i % 3 === 0)
                    side =
                        p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2) >= 0
                            ? 0.5
                            : 0;
                const x = p.getX(i),
                    y = p.getY(i),
                    z = p.getZ(i);
                uv.setXY(
                    i,
                    (x + 7.5) / 15,
                    finish === wing
                        ? 0.5 + z * 0.088 + (y - 1.6) * 0.115
                        : side +
                              T.MathUtils.clamp((y - 0.05) / 8.6, 0.001, 0.499)
                );
            }
            g.setAttribute('uv', uv);
        } else if (finish === solid && !g.attributes.color) {
            const colors = new T.BufferAttribute(
                new Float32Array(p.count * 3),
                3
            );
            for (let i = 0; i < p.count; i++)
                colors.setXYZ(i, m.color.r, m.color.g, m.color.b);
            g.setAttribute('color', colors);
        }
        if (!parts.has(finish)) parts.set(finish, []);
        parts.get(finish)?.push(g);
    });
    let bottom = Infinity;
    const draws = [];
    const amount = new T.InstancedBufferAttribute(
        new Float32Array(capacity),
        1
    );
    for (const [finish, pieces] of parts) {
        const geometry =
            pieces.length === 1 ? pieces[0] : mergeGeometries(pieces);
        if (!geometry) throw Error('Incompatible parked aircraft geometry');
        geometry.computeBoundingBox();
        bottom = Math.min(bottom, geometry.boundingBox?.min.y ?? 0);
        const mat = finish.clone();
        if (finish === wing || finish === hull) {
            const paint = camouflage(finish === wing);
            /** @type {T.MeshStandardMaterial} */ (mat).map = paint;
            mat.addEventListener('dispose', () => paint.dispose());
        }
        if (mat.transparent) mat.depthWrite = false;
        mat.userData.aircraftFade = { far: false };
        geometry.setAttribute('aircraftDetail', amount);
        const draw = new T.InstancedMesh(geometry, mat, capacity);
        draw.name = 'Parked detail · ' + type;
        draw.castShadow = !mat.transparent;
        draw.receiveShadow = true;
        draw.frustumCulled = false;
        draw.visible = false;
        draws.push(draw);
    }
    for (const draw of draws)
        draw.geometry.translate(0, (type === 'robin' ? 0 : 0.06) - bottom, 0);
    return { draws, amount };
}

/** @param {ParkedBatch} batch @param {import('./fleet.js').AircraftLibrary} library
 * @param {boolean} gpu
 * @param {import('./aircraftDetail.js').PrepareAircraft} [prepare] */
export function streamParking(batch, library, gpu, prepare) {
    const { type, group, geometry, material, spots } = batch;
    const capacity = spots.length;
    const length = { robin: 8, mirage: 14, f5: 14, airliner: 37 }[type];
    // Preserve the original collision and vehicle reservations. Compact only
    // the visible instances, with independent coverage for each stand.
    /** @type {{matrix:T.Matrix4,ball:T.Sphere,px:number,tint:T.Color}[]} */
    const stands = [];
    for (const mesh of [...group.children]) {
        if (!(mesh instanceof T.InstancedMesh)) continue;
        for (let i = 0; i < mesh.count; i++) {
            const matrix = new T.Matrix4();
            mesh.getMatrixAt(i, matrix);
            const center = new T.Vector3().setFromMatrixPosition(matrix);
            const index =
                Math.abs(Math.round(center.x * 17 + center.z * 31)) % 3;
            const tint = new T.Color([0xffffff, 0xeee7db, 0xe3ebf2][index]);
            stands.push({
                matrix,
                ball: new T.Sphere(center, length * 0.72),
                px: 0,
                tint
            });
        }
        group.remove(mesh);
        mesh.dispose();
    }
    group.userData.streaming = true;
    const proxy = new T.InstancedMesh(geometry, material, capacity);
    const fade = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
    geometry.setAttribute('aircraftDetail', fade);
    material.userData.aircraftFade = { far: true };
    proxy.name = 'Parked proxy · ' + type;
    proxy.frustumCulled = false;
    proxy.castShadow = proxy.receiveShadow = true;
    group.add(proxy);
    /** @type {ReturnType<typeof bake>|undefined} */
    let high;
    const life = detailLifetime(async (stillWanted) => {
        const body = new T.Group();
        /** @type {()=>void} */
        let cleanup;
        if (type === 'airliner') {
            const { createExhibitAirliner } =
                await import('./exhibitAirliners.js');
            if (!stillWanted()) return { release() {} };
            const jet = createExhibitAirliner('mercure', 'OPEN SKIES');
            jet.rotation.y = Math.PI / 2;
            jet.scale.set(34 / 30.55, 1.045, 37 / 34.84);
            body.add(jet);
            cleanup = () => disposeModel(body);
        } else {
            const handle = await library.acquire(type);
            if (!stillWanted()) return handle;
            cleanup = handle.release;
            body.add(handle.model.clone());
        }
        function release() {
            for (const mesh of high?.draws ?? []) {
                mesh.removeFromParent();
                // This batch owns the geometry. Free all passes before
                // instance disposal detaches the WebGPU draw listeners.
                mesh.geometry.dispose();
                mesh.dispose();
                mesh.material.dispose();
            }
            high = undefined;
            cleanup();
        }
        let gear;
        try {
            // Bake neutral legs, independent of the pilot and display poses.
            if (type === 'mirage') gear = createMirageGear();
            if (type === 'f5') gear = createTigerGear();
            if (gear) body.add(gear);
            high = bake(body, type, capacity);
            // The instance color changes the shader layout. Allocate it
            // before preparing the zero-coverage panels.
            if (prepare && stands.length)
                for (const mesh of high.draws)
                    mesh.setColorAt(0, stands[0].tint);
            group.add(...high.draws);
            return { preparation: prepare?.(high.draws), release };
        } catch (e) {
            release();
            throw e;
        } finally {
            if (gear) disposeModel(gear);
        }
    });
    return {
        /** @param {T.PerspectiveCamera} camera @param {T.Frustum} frustum @param {number} focal @param {number} now */
        update(camera, frustum, focal, now) {
            let peak = 0;
            for (const stand of stands) {
                stand.px = frustum.intersectsSphere(stand.ball)
                    ? (length * focal) /
                      Math.max(1, camera.position.distanceTo(stand.ball.center))
                    : 0;
                peak = Math.max(peak, stand.px);
            }
            const ready = life.update(peak, now);
            let near = 0,
                far = 0;
            for (const { px, matrix, tint } of stands) {
                if (px < 1.5) continue;
                const f = ready * T.MathUtils.smoothstep(px, 32, 55);
                const alpha = gpu ? f : Number(f >= 0.5);
                if (alpha < 1) {
                    proxy.setMatrixAt(far, matrix);
                    fade.setX(
                        far++,
                        Math.max(alpha, 1 - T.MathUtils.smoothstep(px, 1.5, 5))
                    );
                }
                if (high && alpha > 0) {
                    for (const mesh of high.draws) {
                        mesh.setMatrixAt(near, matrix);
                        mesh.setColorAt(near, tint);
                    }
                    high.amount.setX(near++, alpha);
                }
            }
            proxy.count = far;
            proxy.visible = far > 0;
            if (far) fade.needsUpdate = proxy.instanceMatrix.needsUpdate = true;
            if (!high) return;
            high.amount.needsUpdate = true;
            for (const mesh of high.draws) {
                mesh.count = near;
                mesh.visible = near > 0;
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
        },
        settle: life.settle,
        dispose() {
            life.dispose();
            proxy.removeFromParent();
            geometry.dispose();
            proxy.dispose();
            material.dispose();
        }
    };
}
