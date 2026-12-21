import * as THREE from 'three';
import {
    BOMB_CONFIG,
    BOMB_MOUNTS,
    bombLaunch,
    advanceBomb,
    createBombSimulation
} from '../flight/bombs.js';
import { createBombSurfaces } from '../scenery/bombSurfaces.js';
import { createBombMarker } from './bombMarker.js';
import { createPhantomRacks } from '../aircraft/phantomLoadout.js';
import { createBombModel } from '../aircraft/bombModel.js';

/** @param {THREE.Scene} scene @param {THREE.Group} airplane
 * @param {import('../scenery/geography.js').Geography} world
 * @param {(kind:string,offset:THREE.Vector3)=>void} sound
 * @param {ReturnType<import('./impacts.js').createImpacts>} impacts */
export function createBombing(scene, airplane, world, sound, impacts) {
    /** @typedef {ReturnType<typeof import('../range/mission.js').createMission>} Mission */
    /** @type {Mission|undefined} */
    let mission;
    const surfaces = createBombSurfaces(
        world,
        (x, z) => mission?.roof(x, z) ?? -Infinity
    );
    const sim = createBombSimulation(surfaces.sweep, surfaces.inside);
    const group = new THREE.Group();
    group.name = 'Bombs and impact effects';
    scene.add(group);
    const template = createBombModel();
    const stores = BOMB_MOUNTS.map((p) => {
        const mesh = template.clone();
        mesh.position.set(.../** @type {[number,number,number]} */ (p));
        airplane.add(mesh);
        return mesh;
    });
    const racks = createPhantomRacks();
    airplane.add(racks.group);
    const falling = Array.from({ length: BOMB_CONFIG.maxActive }, () => {
        const mesh = template.clone();
        mesh.visible = false;
        group.add(mesh);
        return mesh;
    });
    const marker = createBombMarker(scene, surfaces);
    const hud = document.createElement('div');
    hud.id = 'bomb-readout';
    hud.className = 'bomb-readout';
    hud.setAttribute('aria-label', 'Bomb loadout');
    document.getElementById('flight-data')?.append(hud);
    if (!hud.isConnected) document.querySelector('#jet-readout')?.after(hud);
    const forward = new THREE.Vector3(1, 0, 0),
        direction = new THREE.Vector3(),
        previous = new THREE.Vector3();
    /** @type {ReturnType<typeof bombLaunch>|null} */ let preview = null;
    /** @type {{position:THREE.Vector3,kind:string}|null} */ let prediction =
        null;
    let elapsed = 0,
        nextPreview = 0,
        previewAge = 0,
        workMs = 0,
        peakWorkMs = 0;
    const abort = new AbortController();
    window.addEventListener('flight-input-clear', () => sim.clearInput(), {
        signal: abort.signal
    });
    /** @param {import('../flight/physics.js').PlaneState} state */
    function publish(state) {
        state.bombs = {
            remaining: sim.remaining,
            reloadSeconds: sim.reload,
            active: sim.active.length,
            prediction: prediction
                ? { ...prediction.position, kind: prediction.kind }
                : null
        };
        const readout =
            sim.reload > 0
                ? `Bombs 0/${sim.capacity} · Reloading ${Math.ceil(sim.reload)} s`
                : `Bombs ${sim.remaining}/${sim.capacity}${state.position.y - surfaces.height(state.position.x, state.position.z) < BOMB_CONFIG.minimumReleaseHeight ? ' · Below release height' : ''}`;
        if (hud.textContent !== readout) hud.textContent = readout;
        stores.forEach(
            (mesh, i) =>
                (mesh.visible =
                    !state.isCrashed &&
                    i < sim.capacity &&
                    i >= sim.capacity - sim.remaining)
        );
    }
    /** @param {import('../flight/physics.js').PlaneState} [state] */
    function clear(state) {
        sim.reset();
        preview = null;
        prediction = null;
        nextPreview = elapsed = 0;
        marker.hide();
        for (const mesh of falling) mesh.visible = false;
        impacts.clear();
        stores.forEach((mesh, i) => (mesh.visible = i < sim.capacity));
        if (state) publish(state);
    }
    return {
        sim,
        /** @param {Mission} next */
        setMission(next) {
            mission = next;
        },
        /** @param {number} count @param {import('../flight/physics.js').PlaneState} state */
        configure(count, state) {
            sim.setCapacity(count);
            racks.configure(count);
            clear(state);
            hud.hidden = count === 0;
        },
        reset: clear,
        /** @param {import('../flight/physics.js').PlaneState} state @param {boolean} pressed @param {number} dt @param {boolean} [pulse] @param {THREE.Vector3} [listener] */
        step(state, pressed, dt, pulse = false, listener) {
            elapsed += dt;
            for (const hit of sim.step(
                state,
                pressed,
                state.position.y -
                    surfaces.height(state.position.x, state.position.z),
                dt,
                pulse
            )) {
                const { x, z } = hit.position;
                const kind =
                    hit.kind === 'ground' && world.onRunway(x, z)
                        ? 'runway'
                        : hit.kind;
                const scored = mission?.impact(hit.position);
                const target = scored
                    ? mission?.targets.find(
                          (t) =>
                              t.sections === 1 &&
                              t.damage &&
                              Math.hypot(x - t.position.x, z - t.position.z) <
                                  t.radius
                      )
                    : undefined;
                impacts.hit(hit.position, kind, 'mk82', target);
                sound(
                    kind,
                    hit.position.clone().sub(listener ?? state.position)
                );
            }
            impacts.advance(dt);
            if (state.isCrashed) {
                prediction = preview = null;
                impacts.clear();
            }
            publish(state);
        },
        /** Prediction work is bounded per rendered frame; no whole-flight blocking loop.
         * @param {import('../flight/physics.js').PlaneState} state @param {boolean} [cockpit] */
        render(state, cockpit = false) {
            stores.forEach(
                (mesh, i) =>
                    (mesh.visible =
                        !cockpit &&
                        !state.isCrashed &&
                        i < sim.capacity &&
                        i >= sim.capacity - sim.remaining)
            );
            falling.forEach((mesh, i) => {
                const bomb = sim.active[i];
                mesh.visible = Boolean(bomb);
                if (bomb) {
                    mesh.position.copy(bomb.position);
                    direction.copy(bomb.velocity).normalize();
                    mesh.quaternion.setFromUnitVectors(forward, direction);
                }
            });
            if (state.isCrashed) {
                marker.hide();
                publish(state);
                return;
            }
            if (sim.capacity && !preview && elapsed >= nextPreview) {
                preview = bombLaunch(
                    state,
                    sim.remaining ? sim.capacity - sim.remaining : 0
                );
                previewAge = elapsed;
                nextPreview = elapsed + 0.1;
            }
            const start = performance.now();
            let steps = 0;
            while (preview && steps++ < 180 && performance.now() - start < 2) {
                previous.copy(preview.position);
                advanceBomb(preview);
                const hit = surfaces.sweep(previous, preview.position);
                if (
                    hit ||
                    preview.age >= BOMB_CONFIG.lifetime ||
                    !surfaces.inside(preview.position)
                ) {
                    prediction = hit;
                    preview = null;
                    break;
                }
            }
            workMs = performance.now() - start;
            peakWorkMs = Math.max(peakWorkMs, workMs);
            publish(state);
            // publish() updates store visibility for simulation; respect cockpit hiding again.
            if (cockpit) stores.forEach((mesh) => (mesh.visible = false));
        },
        /** @param {import('three').Camera} camera @param {import('../flight/physics.js').PlaneState} state @param {boolean} visible */
        projectMarker(camera, state, visible = true) {
            if (!visible) {
                marker.hide();
                return;
            }
            const belowReleaseHeight =
                state.position.y -
                    surfaces.height(state.position.x, state.position.z) <
                BOMB_CONFIG.minimumReleaseHeight;
            marker.update(
                !state.isCrashed &&
                    !belowReleaseHeight &&
                    elapsed - previewAge < 2
                    ? (prediction?.position ?? null)
                    : null,
                camera,
                sim.reload > 0,
                belowReleaseHeight,
                prediction?.kind ?? 'ground',
                state.yawAngle
            );
        },
        stats() {
            return {
                ...marker.stats(),
                bombsActive: sim.active.length,
                bombsRemaining: sim.remaining,
                bombReloadSeconds: sim.reload,
                bombPredictionKind: prediction?.kind ?? null,
                bombSplashCount: impacts.bombs.filter((e) => e.kind === 'water')
                    .length,
                bombEffects: impacts.bombs.length,
                bombSmokeCount: impacts.bombs.filter(
                    (e) => e.kind !== 'water' && e.age >= 1.8 && e.age < 11
                ).length,
                bombPredictionMs: workMs,
                bombPredictionPeakMs: peakWorkMs
            };
        },
        dispose() {
            abort.abort();
            hud.remove();
            scene.remove(group);
            stores.forEach((mesh) => airplane.remove(mesh));
            airplane.remove(racks.group);
            racks.dispose();
            template.geometry.dispose();
            template.material.map?.dispose();
            template.material.dispose();
            marker.dispose();
        }
    };
}
