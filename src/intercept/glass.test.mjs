import { createCanvas } from '@napi-rs/canvas';
import { Mesh, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { createSight, sightTarget } from './glass.js';

function setup() {
    const mesh = new Mesh(new PlaneGeometry(0.212, 0.2));
    mesh.position.set(182000, 750, -150000);
    mesh.rotation.set(0.15, 0.55, -0.65);
    mesh.scale.setScalar(0.44);
    const camera = new PerspectiveCamera();
    const local = (x, y, z) => mesh.localToWorld(new Vector3(x, y, z));
    camera.position.copy(local(0, 0, 0.632));
    const drone = { id: 4, ...local(500, 100, -6319.368) };
    const state = {
        status: 'running',
        time: 12,
        lock: 'locked',
        targetId: 4,
        drones: [drone],
        shots: []
    };
    const picture = { state, aims: [{ id: 4, distance: 6010 }] };
    const ctx = createCanvas(208, 208).getContext('2d');
    for (const op of ['arc', 'moveTo', 'fillText', 'setLineDash', 'translate'])
        vi.spyOn(ctx, op);
    const draw = createSight(picture, camera, { matches: true });
    return { ctx, state, drone, local, frame: () => draw(ctx, mesh) };
}

it('registers the diamond with a target on a translated, banked sight', () => {
    const { ctx, frame } = setup();
    frame();
    const [x, y] = ctx.moveTo.mock.calls[0];
    expect(x).toBeCloseTo((199.68 * 0.05) / 0.212);
    expect(y).toBeCloseTo(-17 - (199.68 * 0.01) / 0.2);
    expect(ctx.fillText.mock.calls[0][0]).toBe('LOCK 6.0 KM');
});

it('keeps off-glass cues inside the bezel and clears a lost lock', () => {
    const { ctx, frame, state, drone, local } = setup();
    Object.assign(drone, local(-3000, 0, -6319.368));
    frame();
    expect(ctx.translate.mock.calls[0][0]).toBeCloseTo(-78);
    state.lock = 'idle';
    frame();
    expect(ctx.fillText).toHaveBeenCalledTimes(1);
});

it('prioritises a new search over the in-flight cue and clears resolved shots', () => {
    const { ctx, frame, state } = setup();
    state.lock = 'idle';
    state.shots.push({ targetId: 4 });
    frame();
    expect(ctx.setLineDash).toHaveBeenCalled();
    state.lock = 'seeking';
    frame();
    expect(ctx.arc).toHaveBeenCalledTimes(1);
    state.lock = 'idle';
    state.drones = [];
    frame();
    expect(ctx.fillText.mock.calls.map(([text]) => text)).toEqual([
        'ENG',
        'SEARCH'
    ]);
});

it('reserves ENG for the most recent active player shot', () => {
    const { state, frame, ctx } = setup();
    state.lock = 'idle';
    const other = { shooter: 'P5', targetId: 4 };
    state.shots.push(other);
    frame();
    expect(ctx.fillText).not.toHaveBeenCalled();
    state.shots.push(
        { shooter: 'P6', targetId: 7 },
        { shooter: 'P6', targetId: 8 },
        other
    );
    expect(sightTarget(state)).toBe(8);
    state.shots.splice(2, 1);
    expect(sightTarget(state)).toBe(7);
    state.lock = 'locked';
    expect(sightTarget(state)).toBe(4);
});
