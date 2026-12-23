import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { Raycaster, Vector3 } from 'three';
import { test, expect } from 'vitest';
import { createGeography } from './geography.js';
import {
    createRoadStructures,
    structureSurfaceReady
} from './roadStructureStream.js';
import {
    advanceTrafficCar,
    regionalTrafficNetwork,
    sampleTrafficPath
} from './roadTraffic.js';

const read = (name) =>
    JSON.parse(
        readFileSync(
            new URL('../../data/luxeuil/' + name + '.json', import.meta.url)
        )
    );
const world = createGeography(
    { ...read('map'), airfield: 'LFSX', crossings: read('region').crossings },
    read('elevation')
);
const { network, structures } = regionalTrafficNetwork(world);
const { edges, outgoing } = network;
const circle = (e) => e.road.junction === 'roundabout';
const carOn = (edge, id = 1) => ({
    id,
    edge: edges.indexOf(edge),
    path: edge.path,
    speed: 8,
    turn: 0,
    joining: false,
    distance: 0
});
const next = (car) =>
    advanceTrafficCar(
        car,
        network,
        (car.path.length - car.distance + 0.01) / car.speed
    );

test('Luxeuil keeps rural spacing and connected, directed roundabouts', () => {
    expect(edges.every((e) => e.spacing >= 180)).toBe(true);
    expect(
        edges.filter(
            (e) => e.road.name === 'Rue du Tissage' && e.road.oneway === 'yes'
        ).length
    ).toBeGreaterThan(0);
    expect(
        edges
            .filter((e) => e.road.oneway === 'yes' || circle(e))
            .every((e) => e.reverse === -1)
    ).toBe(true);
    const arcs = edges.filter(circle);
    expect(arcs.length).toBeGreaterThan(300);
    for (const e of arcs) {
        expect(outgoing.get(e.end).some((i) => circle(edges[i]))).toBe(true);
    }
    // An incoming street, multiple arcs of a formerly missing loop, then an exit.
    const ring = edges.filter((e) => e.road.id === 'w37079519-0');
    const entry = edges.find(
        (e) => !circle(e) && ring.some((r) => r.start === e.end)
    );
    let traversed = false;
    for (let id = 0; id < 30 && !traversed; id++) {
        const car = carOn(entry, id);
        let count = 0;
        for (let turn = 0; turn < 25; turn++) {
            next(car);
            if (!ring.includes(edges[car.edge])) {
                traversed = count >= 2;
                break;
            }
            if (car.joining) next(car);
            count++;
        }
    }
    expect(traversed).toBe(true);
});

test('raised river spans carry traffic and meet their banks on gentle grades', () => {
    const bridges = edges.filter((e) => e.road.bridge === 'yes');
    const spans = new Set(bridges.map((e) => e.road.id));
    expect(spans.size).toBe(8);
    for (const id of ['w224445052-0', 'w860060043-0', 'w224990868-0'])
        expect(spans.has(id)).toBe(true);
    expect(bridges).toHaveLength(spans.size * 2);
    expect(structures.profiles.size).toBe(spans.size * 3);
    expect(edges.some((e) => e.road.tunnel === 'yes')).toBe(false);
    for (const e of bridges) {
        const bank = edges.find((b) => b.end === e.start && b.road !== e.road);
        const car = carOn(bank);
        next(car);
        expect(edges[car.edge]).toBe(e);
        next(car);
        expect(car.joining).toBe(false);
        next(car);
        expect(edges[car.edge].road).not.toBe(e.road);
        expect(structures.profiles.has(edges[car.edge].road.id)).toBe(true);
    }
    for (const p of structures.profiles.values()) {
        for (let i = 1; i < p.samples.length; i++) {
            const [x, y, z] = p.samples[i],
                [a, b, c] = p.samples[i - 1];
            // Some approach ways extend over 2 km. Beyond the ramp a
            // hillside can exceed 8% only if both samples are at grade.
            if (y === structures.height(x, z) && b === structures.height(a, c))
                continue;
            expect(Math.abs(y - b) / Math.hypot(x - a, z - c)).toBeLessThan(
                0.08
            );
        }
        for (const [k, lift] of [
            [0, p.start],
            [-1, p.end]
        ]) {
            const [x, y, z] = p.samples.at(k);
            expect(y - structures.height(x, z)).toBeCloseTo(lift);
        }
    }
});

test('both lanes follow the rendered decks and banks as tiles load and unload', () => {
    const stream = createRoadStructures(world);
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    for (const p of structures.profiles.values()) {
        const f = p.feature;
        const [x, y, z] = p.samples[Math.floor(p.samples.length / 2)];
        const pos = { x, y, z };
        for (let i = 0; i < 100; i++) stream.update(pos, 'balanced');
        expect(structureSurfaceReady(f, x, z)).toBe(true);
        stream.group.updateMatrixWorld(true);
        for (const edge of edges.filter((e) => e.road === f)) {
            for (let j = 0; j <= 12; j++) {
                const { x, z } = sampleTrafficPath(
                    edge.path,
                    (edge.path.length * j) / 12
                );
                ray.ray.origin.set(x, structures.height(x, z) + 10, z);
                const hit = ray.intersectObject(stream.group, true)[0];
                expect(hit.object.castShadow).toBe(true);
                const surface = hit.point.y;
                expect(
                    Math.abs(surface - structures.elevation(f, x, z) - 0.12)
                ).toBeLessThan(0.06);
                if (f.bridge)
                    expect(
                        surface - 0.65 - structures.height(x, z) - 0.04
                    ).toBeGreaterThan(1.5);
            }
        }
        // The stream refreshes its distance selection every 15 frames.
        for (let i = 0; i < 15; i++)
            stream.update({ x: x + 5000, y, z }, 'balanced');
        expect(structureSurfaceReady(f, x, z)).toBe(false);
        stream.update(pos, 'high');
        expect(structureSurfaceReady(f, x, z)).toBe(true);
        stream.update(pos, 'low');
        expect(structureSurfaceReady(f, x, z)).toBe(false);
    }
    stream.dispose();
});

test('the raised banks leave side roads and tracks at grade', () => {
    const ordinary = structures.roads.filter(
        (f) => !structures.profiles.has(f.id)
    );
    for (const { feature } of structures.profiles.values()) {
        if (!feature.bridge) continue;
        for (const [x, z] of [feature.points[0], feature.points.at(-1)]) {
            expect(
                ordinary.some((f) =>
                    [f.points[0], f.points.at(-1)].some(
                        ([a, b]) => Math.hypot(a - x, b - z) < 65
                    )
                )
            ).toBe(false);
        }
    }
});
