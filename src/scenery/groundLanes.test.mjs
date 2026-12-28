import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, MeshLambertMaterial } from 'three';
import { createGroundTextureDetail } from './groundTextureDetail.js';
import trafficData from '../../data/gulf/traffic.json';
import region from '../../data/gulf/region.json';
import { groundLaneIndex } from './groundLanes.js';
import { createRoadTraffic } from './roadTraffic.js';
import { sceneryBudget } from './sceneryBudget.js';

function setup(limit) {
    let add;
    const city = {
        laneIndex: groundLaneIndex({ 3: [5, 9, 14, 19] }),
        budget: sceneryBudget(false, limit),
        register(layer, fn) {
            if (layer === 'r') add = fn;
        },
        trafficReady: () => true
    };
    const elevationStream = { height: () => 0, sea: () => false };
    const traffic = createRoadTraffic({
        elevationStream,
        data: { city, airfield: 'OMAM', features: [] }
    });
    const tick = (delta = 0, y = 20, quality = 'high') =>
        traffic.update({ x: 0, y, z: 0 }, quality, delta);
    return { traffic, add, tick, elevationStream, budget: city.budget };
}

function highway(id, a, b) {
    return {
        id: 'g3-' + id,
        kind: 'road',
        class: 'motorway',
        width: 13,
        line: true,
        points: [
            [a, 0],
            [b, 0]
        ]
    };
}

describe('Gulf traffic on streamed ground pages', () => {
    it('uses the baked chart grid for both WebGL ground texture levels', () => {
        const material = new MeshLambertMaterial();
        const mapWidth = 264 * 512;
        const detail = createGroundTextureDetail(
            {
                minX: -206848,
                minZ: -190464,
                width: 421888,
                depth: 380928,
                data: {
                    airfield: 'OMAM',
                    landscape: 'arid',
                    features: [],
                    city: { index: { mapWidth } }
                }
            },
            material
        );
        expect(detail.stats()).toMatchObject({
            groundTextureResolution: mapWidth,
            groundCloseResolution: mapWidth * 2,
            groundTextureBytes: 0
        });
        detail.dispose();
        material.dispose();
    });
    it('can seed a late front page after an unseen road filled the cap', () => {
        const { add, traffic } = setup();
        const camera = new PerspectiveCamera(60, 1.8, 0.1, 1800);
        camera.position.set(0, 20, 0);
        camera.lookAt(400, 0, 0);
        traffic.setLimit(5);
        add([highway(1, -1500, -100)]);
        traffic.update(camera.position, 'high', 0, camera);
        expect(traffic.stats()).toMatchObject({
            trafficActive: 5,
            trafficCars: 0
        });
        add([highway(2, 100, 1500)]);
        traffic.update(camera.position, 'high', 0, camera);
        expect(traffic.stats()).toMatchObject({
            trafficActive: 5,
            trafficCars: 5
        });
        const before = traffic.snapshot();
        add([highway(3, -900, -50)]);
        traffic.update(camera.position, 'high', 0, camera);
        expect(traffic.snapshot()).toEqual(before);
        traffic.dispose();
    });
    it('matches the chart revision, with unique directions and no bridge entry', () => {
        expect(trafficData.version).toBe(region.delivery.version);
        const index = groundLaneIndex(trafficData.lanes);
        const ids = new Set();
        for (const [cell, codes] of Object.entries(trafficData.lanes)) {
            for (const code of codes) {
                const lane = index('g' + cell + '-' + (code >>> 2));
                ids.add(lane.first);
                if (lane.oneway === 'no') ids.add(lane.first + 1);
            }
        }
        expect(ids.size).toBe(13890 + 2 * 842);
        expect(index('g6525-564')?.oneway).toBe('yes');
        expect(index('g8566-1794')?.oneway).toBe('yes');
        expect(index('g8566-2001')).toBeUndefined();
    });

    it('shares duplicate directions and cars across page boundaries and releases the final owner', () => {
        const { add, traffic, tick, budget } = setup();
        const roads = [highway(1, -1200, 0), highway(2, 0, 1200)];
        const a = add(roads);
        tick();
        const cars = traffic.snapshot();
        const bytes = budget.stats().streamBytes;
        expect(bytes).toBeGreaterThan(0);
        expect(traffic.mesh.count).toBeGreaterThan(0);
        expect(traffic.mesh.count).toBeLessThanOrEqual(40);
        const b = add([...roads].reverse());
        expect(budget.stats().streamBytes).toBe(bytes);
        a();
        tick();
        expect(traffic.snapshot()).toEqual(cars);
        expect(traffic.stats().trafficLanes).toBe(2);
        const near = cars
            .filter((c) => c.roadId === 'g3-1')
            .sort((a, b) => b.x - a.x)[0];
        for (let i = 0; i < 40; i++) tick(0.1);
        const car = traffic.snapshot().find((c) => c.id === near.id);
        expect(car.roadId).toBe('g3-2');
        expect(car.x - near.x).toBeGreaterThan(91);
        expect(car.x - near.x).toBeLessThan(113);
        b();
        tick();
        expect(traffic.stats()).toMatchObject({
            trafficActive: 0,
            trafficCars: 0,
            trafficLanes: 0
        });
        expect(budget.stats().streamBytes).toBe(0);
        traffic.dispose();
    });

    it('obeys road directions and skips missing, narrow or restricted features', () => {
        const { add, traffic, tick } = setup();
        const drop = add([
            highway(4, -1100, 1100),
            highway(5, -1100, 1100),
            { ...highway(1, -1100, 1100), width: 5, class: 'residential' },
            { ...highway(2, -1100, 1100), tunnel: 'yes' }
        ]);
        tick();
        const car = traffic.snapshot()[0];
        expect(traffic.stats().trafficLanes).toBe(1);
        tick(0.1);
        expect(traffic.snapshot().find((c) => c.id === car.id).x).toBeLessThan(
            car.x
        );
        drop();
        const stop = add([highway(3, -1000, 1000)]);
        expect(traffic.stats().trafficLanes).toBe(2);
        stop();
        traffic.dispose();
    });

    it('limits instances, fades with altitude, masks sea and honors benchmark controls', () => {
        const { add, traffic, tick, elevationStream, budget } = setup();
        add([highway(1, -1700, 1700)]);
        tick(0, 20, 'balanced');
        expect(traffic.mesh.count).toBeLessThanOrEqual(20);
        tick(0, 1350);
        expect(traffic.mesh.count).toBeGreaterThan(0);
        expect(
            traffic.mesh.geometry.getAttribute('trafficFade').getX(0)
        ).toBeLessThan(0.51);
        tick(0, 1510);
        expect(traffic.mesh.count).toBe(0);
        elevationStream.sea = () => true;
        tick();
        expect(traffic.mesh.count).toBe(0);
        elevationStream.sea = () => false;
        tick(0, 20, 'low');
        expect(traffic.stats().trafficActive).toBe(0);
        traffic.setLimit(2);
        tick();
        expect(traffic.mesh.count).toBe(2);
        traffic.setLimit(0);
        tick();
        expect(traffic.stats().trafficActive).toBe(0);
        traffic.dispose();
        expect(budget.stats().streamBytes).toBe(0);
    });

    it('defers optional lanes when near terrain needs the budget', () => {
        const { add, traffic, tick, budget } = setup(512);
        const stop = add([highway(1, -1200, 1200)]);
        tick();
        expect(budget.stats().streamDeferrals).toBe(1);
        expect(traffic.stats().trafficLanes).toBe(0);
        stop();
        traffic.dispose();
    });
});
