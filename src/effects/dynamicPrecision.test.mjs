import { expect, it } from 'vitest';
import * as T from 'three';
import { createBlueSmoke } from './blueSmoke.js';
import { addClouds } from './clouds.js';
import { createCondensation } from './condensation.js';
import { createImpacts } from './impacts.js';
import { createMavericks } from '../range/maverick.js';
import { createGoldenCrownDisplay } from '../display/goldenCrownDisplay.js';
import { createParisTrains } from '../scenery/parisTrains.js';

const seam = 500096;
const offsets = [-0.002, 0.002, -0.002];

function worldPoint(mesh, i, attribute = 'position') {
    const point = new T.Vector3().fromBufferAttribute(
        mesh.geometry.attributes[attribute],
        i
    );
    return mesh.localToWorld(point);
}

it('keeps the previous smoke puff in place as the emitter crosses an anchor and returns', () => {
    const scene = new T.Scene();
    const fx = createBlueSmoke(scene);
    const p = { x: seam, y: 6500.123, z: -seam + 0.013 };
    for (const dx of offsets) {
        p.x = seam + dx;
        fx.update(
            {
                position: p,
                smokeOn: true,
                yawAngle: 0,
                pitchAngle: 0,
                rollAngle: 0
            },
            1 / 60
        );
        for (const [i, puff] of fx.puffs.entries()) {
            const point = worldPoint(scene.children[0], i);
            expect(point.x).toBeCloseTo(puff.position.x, 4);
            expect(point.z).toBeCloseTo(puff.position.z, 4);
            expect(point.y).toBeCloseTo(puff.position.y + puff.age * 0.35, 4);
        }
    }
    fx.dispose();
});

it('keeps a nearby impact and condensation stable across camera anchor changes', () => {
    const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(),
        jet = new T.Group();
    jet.position.set(seam + 0.01, 450.115, -seam - 0.007);
    const fx = createImpacts(scene);
    const mist = createCondensation(scene, jet, 'rafale');
    fx.hit(jet.position, 'ground');
    fx.advance(0.1);
    const state = {
        isAirborne: true,
        position: jet.position,
        gForce: 5,
        speed: 3
    };
    const weather = { waterRH: 1, iceRH: 0, night: 0 };
    const snapshots = [];
    for (const dx of offsets) {
        camera.position.set(seam + dx, 451, -seam + 10);
        fx.render(camera, null);
        mist.update(
            snapshots.length ? 0 : 1 / 60,
            camera,
            weather,
            state,
            false
        );
        const plume = scene.getObjectByName('Impact plumes');
        const wing = scene.getObjectByName('Jet condensation');
        expect(plume.visible && wing.visible).toBe(true);
        const p = worldPoint(plume, 0, 'center');
        const q = worldPoint(wing, 0).lerp(worldPoint(wing, 1), 0.5);
        expect(p.distanceTo(jet.position)).toBeLessThan(80);
        expect(q.distanceTo(jet.position)).toBeLessThan(12);
        snapshots.push([p, q]);
    }
    for (const i of [0, 1]) {
        expect(snapshots[0][i].distanceTo(snapshots[1][i])).toBeLessThan(
            0.00005
        );
        expect(snapshots[0][i]).toEqual(snapshots[2][i]);
    }
    mist.dispose();
    fx.dispose();
});

it('keeps the pooled wake aligned with the world-space follow camera when crossing cells and relaunching', () => {
    const scene = new T.Scene();
    const plane = new T.Group();
    const m = createMavericks(scene, plane, () => {});
    for (const offset of [seam, -seam]) {
        plane.position.set(offset - 5.01, 341.125, -offset + 0.003);
        m.reset(1);
        expect(
            m.launch({
                position: new T.Vector3(offset + 2100, 10, -offset),
                top: 2,
                damage: 0,
                max: 1
            })
        ).toBe(true);
        const trail = scene.children.find((o) => o.isLine && o.visible);
        const history = Array.from({ length: 24 }, () =>
            m.followPosition.clone()
        );
        for (let i = 0; i < 60; i++) {
            m.step(1 / 60);
            history.push(m.followPosition.clone());
            history.shift();
            for (const k of [0, 10, 23]) {
                expect(
                    worldPoint(trail, k).distanceTo(history[k])
                ).toBeLessThan(0.00005);
            }
        }
    }
});

it('moves the formation ribbon in formation space and preserves the previous samples while paused', () => {
    const display = createGoldenCrownDisplay({
        runway: {
            points: [
                [seam, -seam],
                [seam + 1300, -seam + 1000]
            ]
        },
        height: () => 8
    });
    const { root, pilot } = display;
    const ribbon = root.children.find(
        (c) => c.children[0]?.geometry?.attributes.smokeColor
    ).children[0];
    const previous = worldPoint(ribbon, 2);
    const localSeam = Math.floor(pilot.states[0].position.x / 256) * 256 + 128;
    for (const dx of offsets) {
        pilot.states[0].position.x = localSeam + dx;
        display.update(0, false, 'high');
        const head = worldPoint(ribbon, 0);
        const lead = display.target();
        expect(head.distanceTo(lead)).toBeLessThan(10);
        expect(
            Math.abs(ribbon.geometry.attributes.position.getX(0))
        ).toBeLessThan(140);
        expect(worldPoint(ribbon, 2).distanceTo(previous)).toBeLessThan(
            0.00005
        );
    }
    display.seek(8);
    expect(worldPoint(ribbon, 2)).toEqual(previous);
});

it('retains the same train pose across distant paused camera cells', () => {
    const path = [
        [seam + 0.013, -seam, 0, 9],
        [seam + 0.013, -seam + 950, 0, 19]
    ];
    const trains = createParisTrains(
        { height: () => 0, quays: { bridges: { metroPaths: [path] } } },
        {}
    );
    const metro = trains.mesh.children[1];
    let last;
    for (const dx of offsets) {
        trains.update(new T.Vector3(seam + dx, 2, -seam), 'high', 0);
        const matrix = new T.Matrix4();
        metro.getMatrixAt(0, matrix);
        const position = metro.localToWorld(
            new T.Vector3().setFromMatrixPosition(matrix)
        );
        expect(position.x).toBeCloseTo(seam + 0.013, 4);
        if (last) expect(position.distanceTo(last)).toBeLessThan(0.00005);
        last = position;
    }
    trains.dispose();
});

it.each([true, false])(
    'keeps cloud shader inputs local across chart repetitions on gpu=%s',
    (gpu) => {
        const scene = new T.Scene(),
            camera = new T.PerspectiveCamera();
        scene.userData.gpu = gpu;
        const clouds = addClouds(scene, new T.Texture());
        const group = scene.children[0];
        const uniforms = group.children[0].material.uniforms;
        const span = uniforms.span.value;
        camera.position.set(17 * span + 0.125, 400, -17 * span - 0.25);
        clouds.update(0, camera);
        expect(uniforms.observer.value.toArray()).toEqual([0.125, -0.25]);
        expect(group.position.x).toBe(camera.position.x);
        expect(group.position.z).toBe(camera.position.z);
        const counts = () =>
            group.children.map((o) =>
                gpu ? o.geometry.drawRange.count : o.count
            );
        const before = counts();
        camera.position.set(0.125, 400, -0.25);
        clouds.update(0, camera);
        expect(counts()).toEqual(before);
        clouds.dispose();
    }
);
