import { afterEach, expect, it, vi } from 'vitest';
import { findMission } from '../missions/catalog.js';
import { packPath, regions } from '../scenery/regions.js';
import { createFlightAutomation } from './automation.js';
import { createPlaneState, resetPlaneState } from '../flight/physics.js';
import { draftMission, inspectFlight } from './draftFlight.js';

afterEach(() => vi.unstubAllGlobals());

it('opens an isolated draft with the display jet and no public assignment', async () => {
    const input = {
        icao: 'ZZZZ',
        grid: { origin: [25, 55] },
        departure: { runwayRef: '09/27' }
    };
    const request = vi.fn(async () => globalThis.Response.json(input));
    vi.stubGlobal('fetch', request);
    const flight = await draftMission();
    expect(request).toHaveBeenCalledWith(
        packPath(flight.region) + 'input.json',
        { cache: 'no-store' }
    );
    expect(flight).toMatchObject({
        aircraft: 'rafale',
        region: {
            delivery: { terrain: true, rural: false },
            departure: { icao: 'ZZZZ', runwayRef: '09/27' }
        }
    });
    expect(flight.companions).toBeUndefined();
    expect(flight.range).toBeUndefined();
    expect(findMission(flight.id)).toBeUndefined();
    const registered = findMission('al-dhafra');
    expect(regions).toContain(registered.region);
    expect(registered.region.id).toBe(flight.region.id);
    expect(packPath(registered.region)).not.toBe(packPath(flight.region));
    expect(findMission('paris').aircraft).toBe('rafale');
    expect(findMission('paris').companions).toEqual(['alpha-jet', 'atlas']);
});

it('relocates only after local height and contacts are ready and preserves caches between inspection steps', async () => {
    const target = { lat: 12, lon: 24, heading: 90, speed: 210, agl: 350 };
    const gate = Promise.withResolvers();
    const safety = { prepare: vi.fn(() => gate.promise) };
    const terrain = { prepare: vi.fn(async () => {}) };
    const world = {
        minX: 0,
        maxX: 100,
        minZ: 0,
        maxZ: 100,
        elevationStream: terrain,
        data: { city: { safety } },
        frame: {
            local: (lat, lon) => ({ x: lon, z: lat }),
            geographic: () => ({})
        },
        height: () => 37
    };
    vi.stubGlobal('window', {});
    vi.stubGlobal('requestAnimationFrame', (fn) => fn(0));
    const planeState = createPlaneState('rafale');
    const reset = vi.fn(() => resetPlaneState(planeState));
    const api = createFlightAutomation({
        planeState,
        advance: vi.fn(),
        render: vi.fn(),
        reset
    });
    const inspector = inspectFlight(world, planeState, api, () => ({}));
    const { move, stats } = globalThis.window.draftFlight;
    await expect(move({ ...target, lon: -1 })).rejects.toThrow();
    expect(reset).not.toHaveBeenCalled();
    const job = move(target);
    expect(inspector.moving).toBe(true);
    expect(planeState.isAirborne).toBe(false);
    await expect(move(target)).rejects.toThrow();
    gate.resolve();
    const result = await job;
    expect(result.plane).toMatchObject({
        position: { x: 24, z: 12, y: 387.5 },
        isAirborne: true,
        gearDown: false,
        yawAngle: 0
    });
    expect(result.speedKmh).toBeCloseTo(756);
    await move({ ...target, track: true });
    expect(reset).toHaveBeenCalledTimes(1);
    expect(terrain.prepare.mock.calls[1][2]).toBe(true);
    expect(safety.prepare).toHaveBeenCalledTimes(2);
    expect(inspector.moving).toBe(false);
    inspector.sample(false, 100);
    inspector.sample(false, 110);
    inspector.sample(true, 130);
    expect(stats()).toMatchObject({ holds: 1, heldMs: 30 });
    safety.prepare.mockRejectedValueOnce(Error('unknown contact'));
    await expect(move(target)).rejects.toThrow('unknown contact');
    expect(planeState.isAirborne).toBe(false);
    expect(inspector.moving).toBe(false);
});
