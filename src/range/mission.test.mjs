import { createBombFollow } from './weaponFollow.js';
import { test, expect, vi } from 'vitest';
import { FogExp2, Group, Scene, PerspectiveCamera, Vector3 } from 'three';
import { createMission, presets } from './mission.js';
import { rangeModels } from './models.js';
import { createTV, createMavericks } from './maverick.js';
import { createPlaneState } from '../flight/physics.js';
import { createBombSimulation } from '../flight/bombs.js';
import { contactDemand } from '../scenery/collisionPages.js';

const flat = () => 0;

test('Patrol vehicles complete a circuit and pass a wreck without moving it', () => {
    const m = createMission(flat, vi.fn());
    const [, , , , a, b] = m.targets;
    const start = a.position.clone(),
        other = b.position.clone();
    const lap = (Math.PI * 2) / 0.054;
    m.step(lap);
    expect(a.position.distanceTo(start)).toBeLessThan(0.001);
    m.step(0);
    expect(b.position.distanceTo(other)).toBeLessThan(0.001);
    m.step(lap / 4);
    expect(m.impact(start)).toBe(false);
    const wreck = a.position.clone();
    expect(m.impact(wreck)).toBe(true);
    m.step(lap / 2);
    expect(a.position.equals(wreck)).toBe(true);
    expect(b.position.distanceTo(wreck)).toBeGreaterThan(10);
    m.reset();
    expect(a.position.equals(start)).toBe(true);
    expect(b.position.equals(other)).toBe(true);
    expect(m.cleared).toBe(0);
});

test('Only fresh impacts advance the active stage and success restarts once', () => {
    const calls = vi.fn(),
        m = createMission(flat, calls);
    const [shed, , , , , , site] = m.targets;
    expect(m.impact(site.position)).toBe(false);
    expect(m.roof(shed.position.x, shed.position.z)).toBeGreaterThan(0);
    for (const t of m.current()) {
        expect(m.impact(t.position)).toBe(true);
        expect(m.impact(t.position)).toBe(false);
    }
    expect(m.cleared).toBe(6);
    expect(m.roof(shed.position.x, shed.position.z)).toBe(-Infinity);
    expect(m.objective).toBe(site.position);
    const { x, z } = site.position;
    expect(m.roof(x - 36, z - 17)).toBeGreaterThan(0);
    for (let i = 1; i <= 6; i++) {
        expect(m.hit(site)).toBe(true);
        expect(site.damageFraction).toBeCloseTo(i / 6);
        expect(m.complete).toBe(i === 6);
        for (const dx of [-36, 0, 36])
            for (const dz of [-17, 17])
                expect(Number.isFinite(m.roof(x + dx, z + dz))).toBe(i < 6);
    }
    expect(m.hit(site)).toBe(false);
    expect(
        calls.mock.calls.filter(([s]) => s.includes('successful'))
    ).toHaveLength(1);
    m.step(4.99);
    expect(m.complete).toBe(true);
    m.step(0.02);
    expect(m.round).toBe(2);
    expect(m.cleared).toBe(0);
    expect(m.targets.every((t) => !t.damage)).toBe(true);
});

test('Mixed stores refill independently only after the final release', () => {
    const m = createMission(flat, vi.fn()),
        plane = new Group();
    const launch = vi.fn();
    const agm = createMavericks(new Scene(), plane, vi.fn(), launch);
    const bombs = createBombSimulation(
        () => null,
        () => true
    );
    const s = createPlaneState('phantom');
    const mixed = presets[1];
    bombs.setCapacity(mixed.bombs);
    agm.reset(mixed.missiles);
    for (let i = 0; i < 12; i++) bombs.step(s, false, 100, 1 / 60, true);
    for (let i = 0; i < 3; i++) agm.launch(m.targets[i]);
    expect(agm.reload).toBe(0);
    expect(bombs.reload).toBe(30);
    bombs.step(s, false, 100, 7);
    agm.step(7);
    expect(agm.count).toBe(1);
    agm.launch(m.targets[4]);
    expect(agm.reload).toBe(30);
    expect(agm.launch(m.targets[3])).toBe(false);
    expect(launch.mock.calls).toEqual([[-1], [1], [-1], [1]]);
    agm.step(23);
    bombs.step(s, false, 100, 23);
    expect(bombs.remaining).toBe(12);
    expect(agm.count).toBe(0);
    agm.step(7);
    expect(agm.count).toBe(4);
});

test('Ground hold survives a bank, then tracks only an explicit selection and drops at the stop', () => {
    const tv = createTV(flat),
        plane = new Group(),
        c = new PerspectiveCamera(50, 1.6, 0.1, 50000);
    const m = createMission(flat, vi.fn()),
        car = m.targets[4];
    plane.position.copy(car.position);
    plane.position.x -= 1011;
    plane.position.y = 380;
    const update = () => tv.update(c, plane, 1 / 60);
    update();
    const hold = tv.focus.clone();
    plane.rotateX(0.25);
    plane.position.x += 10;
    update();
    expect(tv.focus.equals(hold)).toBe(true);
    expect(tv.lock).toBe(null);
    expect(tv.select(c, m.current())).toBe(car);
    m.step(2);
    update();
    expect(tv.focus.z).toBeCloseTo(car.position.z);
    tv.cancel();
    expect(tv.lock).toBe(null);
    update();
    expect(tv.select(c, m.current())).toBe(car);
    plane.rotateY(Math.PI);
    expect(update()).toBe(true);
    expect(tv.lock).toBe(null);
    expect(tv.status).toBe('GIMBAL LIMIT');
    expect(update()).toBe(false);
    tv.reset();
    plane.rotation.set(0, 0, 0.7);
    update();
    expect(tv.status).toBe('NO GROUND');
    for (let i = 0; i < 42; i++) {
        tv.pan(0, 0.018);
        update();
    }
    expect(tv.status).toBe('GROUND HOLD');
});

test('A shot follows the moving prop and never transfers to another after a duplicate hit', () => {
    const m = createMission(flat, vi.fn()),
        car = m.targets[4];
    const hit = vi.fn((t) => m.hit(t));
    const plane = new Group();
    plane.position.copy(car.position);
    plane.position.x -= 720;
    const agm = createMavericks(new Scene(), plane, hit);
    agm.reset(6);
    agm.launch(car);
    agm.launch(car);
    expect(agm.follow(new PerspectiveCamera())).toBe(true);
    for (let i = 0; i < 500; i++) {
        m.step(1 / 60);
        agm.step(1 / 60);
    }
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0][1].z).toBeCloseTo(car.position.z);
    expect(m.cleared).toBe(1);
    expect(agm.flying).toBe(false);
    expect(agm.count).toBe(4);
});

test('A quick upward swipe moves beyond the entry point even during forward motion', () => {
    for (const fps of [30, 60, 120]) {
        const tv = createTV(flat),
            plane = new Group(),
            camera = new PerspectiveCamera(50, 1.5, 0.1, 50000);
        plane.position.y = 380;
        const step = () => {
            plane.position.x += 90 / fps;
            tv.update(camera, plane, 1 / fps);
        };
        step();
        const entry = tv.focus.x;
        tv.pan(0, -0.22);
        for (let i = 0; i < fps / 3; i++) step();
        expect(tv.focus.x).toBeGreaterThan(entry + 1200);
        const point = tv.focus.clone();
        for (let i = 0; i < fps / 2; i++) step();
        expect(tv.focus.equals(point)).toBe(true);
        tv.pan(0, 0.3);
        for (let i = 0; i < fps / 3; i++) step();
        expect(tv.focus.x).toBeLessThan(entry + 100);
    }
});

test('Follow orbits the missile and holds the last impact for 1.5 seconds', () => {
    const m = createMission(flat, vi.fn()),
        plane = new Group(),
        camera = new PerspectiveCamera();
    const target = m.targets[2];
    plane.position.copy(target.position);
    plane.position.x -= 500;
    const agm = createMavericks(new Scene(), plane, vi.fn());
    agm.reset(4);
    agm.launch(target);
    agm.step(0.5);
    agm.follow(camera);
    const before = camera.position.clone();
    const center = agm.followPosition.clone();
    agm.orbit(1.2, 0.3);
    agm.follow(camera);
    expect(camera.position.distanceTo(before)).toBeGreaterThan(5);
    expect(agm.followPosition.equals(center)).toBe(true);
    agm.step(1.61);
    expect(agm.flying).toBe(false);
    expect(agm.follow(camera)).toBe(true);
    expect(agm.followPosition.x).toBeCloseTo(target.position.x);
    const blast = agm.followPosition.clone();
    agm.step(1.45);
    expect(agm.followPosition.equals(blast)).toBe(true);
    expect(agm.canFollow).toBe(true);
    agm.step(0.06);
    expect(agm.follow(camera)).toBe(false);
    expect(agm.followPosition).toBeNull();
});

test('Missile contact forecasts start at launch and keep distinct flight identities', () => {
    const plane = new Group();
    const agm = createMavericks(new Scene(), plane, vi.fn());
    const [near, far] = createMission(flat, vi.fn()).targets;
    near.position.set(550, 0, 0);
    far.position.set(24000, 0, 0);
    const contacts = () => {
        const actors = [];
        agm.appendContacts(actors);
        return actors;
    };
    agm.reset(4);
    agm.launch(near);
    agm.launch(far);
    const first = contacts();
    expect(first).toHaveLength(2);
    expect(first[1].vx).toBeGreaterThan(2900);
    const history = new Map();
    const demand = contactDemand(first, history, 0, 0);
    expect(demand.predicted.has('5,0')).toBe(true);
    expect(demand.required.has('5,0')).toBe(false);
    expect(agm.followPreview.distanceTo(agm.followPosition)).toBeCloseTo(2000);
    agm.step(2.2);
    expect(contacts().map((p) => p.id)).toEqual([first[1].id]);
    expect(agm.followVelocity.x).toBeCloseTo(contacts()[0].vx);
    agm.launch(near);
    expect(contacts()[0].id).not.toEqual(first[0].id);
    agm.reset();
    expect(contacts()).toEqual([]);
    expect(agm.followPreview).toBeNull();
    expect(agm.followVelocity).toBeNull();
});

test('Follow preview uses the animated arc and stops at impact without moving the camera', () => {
    const agm = createMavericks(new Scene(), new Group(), vi.fn());
    const [target] = createMission(flat, vi.fn()).targets;
    target.position.set(-1100, 0, 470);
    agm.reset(1);
    agm.launch(target);
    const origin = agm.followPosition.clone();
    const ahead = agm.followPreview.clone();
    expect(agm.followPosition.equals(origin)).toBe(true);
    agm.step(1.5);
    expect(agm.followPosition.distanceTo(ahead)).toBeCloseTo(0);
    agm.step(2);
    const impact = agm.followPreview.clone();
    agm.step(0.6);
    expect(agm.followPosition.distanceTo(impact)).toBeCloseTo(0);
    expect(agm.followPreview).toBeNull();
    expect(agm.followVelocity).toBeNull();
});

test('TV allows a lock just inside 25 km and releases it at the boundary', () => {
    const m = createMission(flat, vi.fn());
    const shed = m.targets[0],
        plane = new Group();
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 50000);
    plane.position.copy(shed.position);
    plane.position.x -= 23999;
    plane.position.y = 7000;
    const update = () => tv.update(camera, plane, 1 / 60);
    const tv = createTV(flat);
    update();
    tv.pan(0, Math.atan(7000 / 23989) - Math.atan(0.38));
    for (let i = 0; i < 5; i++) update();
    expect(tv.select(camera, [shed])).toBe(shed);
    plane.position.x -= 1;
    expect(update()).toBe(true);
    expect(tv.lock).toBeNull();
    expect(tv.status).toBe('OUT OF RANGE');
    expect(tv.select(camera, [shed])).toBeNull();
    const groundTV = createTV(flat, (_, point) => ({
        position: point,
        damage: 0,
        max: 1,
        top: 0
    }));
    plane.position.y = 9500;
    groundTV.update(camera, plane, 1 / 60);
    expect(groundTV.status).toBe('OUT OF RANGE');
    expect(groundTV.select(camera, [])).toBeNull();
    plane.position.y = 8000;
    groundTV.reset();
    groundTV.update(camera, plane, 1 / 60);
    expect(groundTV.select(camera, [])).toBeTruthy();
});

test.each([
    [3, 0],
    [2, 2],
    [1, 4],
    [0, 6]
])(
    'Structural damage completes once with %i Mk-82 and %i Maverick hits',
    (bombs, missiles) => {
        const announce = vi.fn();
        const m = createMission(flat, announce);
        for (const t of m.current()) expect(m.hit(t, 'agm65')).toBe(true);
        const site = m.current()[0];
        const hit = (weapon) =>
            weapon === 'mk82' ? m.impact(site.position) : m.hit(site, weapon);
        const order = [
            ...Array(bombs).fill('mk82'),
            ...Array(missiles).fill('agm65')
        ];
        for (const weapon of order) {
            expect(m.complete).toBe(false);
            expect(hit(weapon)).toBe(true);
        }
        expect(m.complete).toBe(true);
        expect(site.damageFraction).toBe(1);
        expect(site.damage).toBe(site.max);
        expect(hit('mk82')).toBe(false);
        expect(hit('agm65')).toBe(false);
        expect(
            announce.mock.calls.filter(([, id]) => id === 'success')
        ).toHaveLength(1);
        m.step(5);
        expect(site.damageFraction).toBe(0);
    }
);

test('Mixed damage lowers every roof and announces skipped milestones', () => {
    const announce = vi.fn();
    const m = createMission(flat, announce);
    for (const t of m.current()) m.impact(t.position);
    const site = m.current()[0];
    const { x, z } = site.position;
    const roofs = () =>
        [-36, 0, 36].flatMap((dx) =>
            [-17, 17].map((dz) => m.roof(x + dx, z + dz))
        );
    const intact = roofs();
    m.impact(site.position);
    expect(site.damage).toBe(23);
    const damaged = roofs();
    damaged.forEach((y, i) => {
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(intact[i]);
    });
    m.hit(site, 'agm65');
    expect(site.damage).toBe(33);
    roofs().forEach((y, i) => expect(y).toBeLessThanOrEqual(damaged[i]));
    m.impact(site.position);
    expect(site.damage).toBe(56);
    expect(roofs().every(Number.isFinite)).toBe(true);
    expect(announce.mock.calls.at(-1)[1]).toBe('major');
    expect(m.complete).toBe(false);
    m.hit(site, 'agm65');
    expect(m.complete).toBe(true);
});

test.each([
    ['mk82', 7],
    ['agm65', 3]
])(
    '%s practice misses are measured from all six outlines at impact',
    (weapon, radius) => {
        const m = createMission(flat, vi.fn());
        m.step(13);
        for (const t of m.current()) {
            const side = t.id <= 2 ? 11.4 : 2.85;
            const point = (gap) => ({
                x: t.position.x + Math.sin(t.yaw) * (side + gap),
                z: t.position.z + Math.cos(t.yaw) * (side + gap)
            });
            expect(m.impact(point(radius + 0.1), weapon)).toBe(false);
            expect(t.damage).toBe(0);
            const p = point(radius - 0.1);
            expect(m.roof(p.x, p.z)).toBe(-Infinity);
            expect(m.impact(p, weapon)).toBe(true);
            expect(m.impact(p, weapon)).toBe(false);
        }
        expect(m.cleared).toBe(6);
        expect(m.impact(m.objective, 'agm65')).toBe(false);
        expect(m.current()[0].damage).toBe(0);
    }
);

test('A near miss uses the corner distance and ignores the old patrol position', () => {
    const m = createMission(flat, vi.fn());
    const shed = m.targets[0].position,
        patrol = m.targets[4];
    const old = patrol.position.clone();
    m.step(8);
    expect(m.impact(old)).toBe(false);
    expect(m.impact({ x: shed.x + 17.5 + 6, z: shed.z + 11.4 + 6 })).toBe(
        false
    );
    const near = { x: shed.x + 17.5 + 4, z: shed.z + 11.4 + 4 };
    expect(m.impact(near, 'agm65')).toBe(false);
    expect(m.impact(near, 'mk82')).toBe(true);
    expect(m.cleared).toBe(1);
});

test.each([true, false])(
    'All wings accumulate damage together, collapse and reset with reduced motion %s',
    (reduced) => {
        vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
        try {
            const m = createMission(flat, vi.fn());
            const scene = new Scene();
            const render = rangeModels(scene, m, flat, {
                width: 50000,
                depth: 36000,
                minX: -25000,
                minZ: -18000
            });
            const wings = scene.children[1].children.filter(
                (child) => child.isGroup
            );
            expect(wings).toHaveLength(6);
            for (const t of m.current()) m.hit(t);
            const site = m.current()[0];
            const check = (fraction) => {
                for (const wing of wings) {
                    const [building, debris] = wing.children;
                    expect(building.visible).toBe(fraction < 1);
                    expect(building.morphTargetInfluences[0]).toBeCloseTo(
                        fraction
                    );
                    expect(building.material.color.r < 1).toBe(fraction > 0);
                    expect(building.geometry.attributes.color.itemSize).toBe(4);
                    expect(debris.visible).toBe(fraction > 0);
                    if (fraction) expect(debris.scale.y).toBeCloseTo(fraction);
                }
            };
            render(site.position, 0);
            check(0);
            for (let i = 1; i <= 6; i++) {
                m.hit(site);
                render(site.position, 0.01);
                if (reduced) check(i / 6);
                else {
                    const progress =
                        wings[0].children[0].morphTargetInfluences[0];
                    expect(progress).toBeGreaterThan((i - 1) / 6);
                    expect(progress).toBeLessThan(i / 6);
                }
                render(site.position, 1);
                check(i / 6);
            }
            m.step(5);
            render(site.position, 0);
            check(0);
        } finally {
            vi.unstubAllGlobals();
        }
    }
);

test('TV separates distant facades at 8× and restores the shared camera after drawing', () => {
    const ground = 480;
    const tv = createTV(() => ground);
    const plane = new Group();
    const camera = new PerspectiveCamera(60, 1.6, 0.1, 150000);
    const scene = new Scene();
    scene.fog = new FogExp2(0xffffff, 0.0001);
    plane.position.y = ground + 810;
    for (let i = 0; i < 3; i++) tv.magnify(1);
    tv.update(camera, plane, 1 / 60);
    tv.focus.set(5147, ground, 0);
    tv.update(camera, plane, 1 / 60);
    const original = camera.projectionMatrix.clone();
    const held = tv.focus.clone();
    // Two surfaces 10 cm apart should no longer share a 24-bit depth value.
    const depth = (distance) => {
        const p = new Vector3(0, 0, -distance).applyMatrix4(
            camera.projectionMatrix
        );
        return Math.round((p.z + 1) * 0.5 * 0xffffff);
    };
    tv.render(
        {
            render() {
                expect(depth(5200.1)).toBeGreaterThan(depth(5200));
                expect(camera.near).toBeLessThan(810);
                expect(scene.fog.density).toBeLessThan(0.0001);
            }
        },
        scene,
        camera
    );
    expect(camera.near).toBe(0.1);
    expect(camera.projectionMatrix.equals(original)).toBe(true);
    expect(scene.fog.density).toBe(0.0001);
    expect(tv.focus.equals(held)).toBe(true);
    expect(tv.zoom).toBe(8);
    plane.position.y = ground + 4;
    tv.reset();
    tv.update(camera, plane, 1 / 60);
    tv.render(
        {
            render() {
                expect(camera.near).toBeGreaterThanOrEqual(0.1);
                expect(camera.near).toBeLessThan(4);
            }
        },
        scene,
        camera
    );
});

test('Bomb follow ignores older impacts, orbits and holds the exact latest contact', () => {
    const s = createPlaneState('phantom');
    s.position.y = 90;
    s.speed = 2;
    const sim = createBombSimulation(
        (a, b) =>
            b.y <= 0
                ? {
                      position: a.clone().lerp(b, a.y / (a.y - b.y)),
                      kind: 'ground'
                  }
                : null,
        () => true
    );
    const view = createBombFollow(flat);
    const camera = new PerspectiveCamera();
    const tick = (drop = false) => {
        const hits = sim.step(s, drop, 90);
        view.step(sim.latest, 1 / 60);
        return hits;
    };
    expect(view.canFollow).toBe(false);
    tick(true);
    const first = sim.latest;
    for (let i = 0; i < 60; i++) tick();
    tick(true);
    const second = sim.latest;
    expect(second).not.toBe(first);
    for (let i = 0; i < 600 && sim.active.length === 2; i++) tick();
    expect(sim.active).toEqual([second]);
    expect(view.followPosition).toBe(second.position);
    expect(view.follow(camera)).toBe(true);
    const start = camera.position.clone();
    view.orbit(1, 0.15);
    view.follow(camera);
    expect(start.distanceTo(camera.position)).toBeGreaterThan(2);
    let impact;
    for (let i = 0; i < 600 && !impact; i++) [impact] = tick();
    expect(view.flying).toBe(false);
    expect(view.followPosition).toBe(impact.position);
    expect(view.followPosition.y).toBeCloseTo(0);
    view.step(sim.latest, 1.49);
    expect(view.follow(camera)).toBe(true);
    view.step(sim.latest, 0.02);
    expect(view.followPosition).toBeNull();
    expect(view.follow(camera)).toBe(false);
    tick(true);
    expect(view.flying).toBe(true);
    sim.clearActive();
    tick();
    expect(view.canFollow).toBe(false);
});

test('range checkpoint restores disabled patrols and the current objective without replaying hits', () => {
    const scene = createMission(
        () => 0,
        () => {}
    );
    scene.step(11);
    scene.hit(scene.targets[4]);
    scene.step(20);
    const checkpoint = JSON.parse(JSON.stringify(scene.checkpoint()));
    const restored = createMission(
        () => 0,
        () => {
            throw Error('unexpected announcement');
        }
    );
    expect(restored.restore(checkpoint)).toBe(true);
    expect(restored.cleared).toBe(1);
    expect(restored.checkpoint()).toEqual(checkpoint);
    restored.step(1);
    scene.step(1);
    expect(restored.checkpoint()).toEqual(scene.checkpoint());
    expect(
        restored.restore({ ...checkpoint, damage: [0, 0, 0, 0, 0, 0, 1] })
    ).toBe(false);
});
