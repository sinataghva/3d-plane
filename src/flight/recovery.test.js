import { expect, it, vi } from 'vitest';
import { createPlaneState } from './physics.js';
import {
    createFlightRecovery,
    flightSnapshot,
    restoreFlightSnapshot
} from './recovery.js';

const world = {
    minX: -1000,
    maxX: 1000,
    minZ: -1000,
    maxZ: 1000,
    height: () => 0
};

it('restores a recent checkpoint only for the same flight and valid position', () => {
    const original = createPlaneState('phantom');
    original.position = { x: 100, y: 200, z: 300 };
    original.speed = 2;
    original.isAirborne = true;
    original.attitude = { x: 0, y: 0, z: 0, w: 1 };
    const snapshot = flightSnapshot(original, 'tehran', 10000);
    const resumed = createPlaneState('phantom');

    expect(
        restoreFlightSnapshot(snapshot, resumed, world, 'tehran', 11000)
    ).toBe(true);
    expect(resumed.position).toEqual(original.position);
    expect(resumed.speed).toBe(2);
    expect(resumed.attitude).toEqual(original.attitude);
    expect(
        restoreFlightSnapshot(snapshot, resumed, world, 'luxeuil', 11000)
    ).toBe(false);
    expect(
        restoreFlightSnapshot(snapshot, resumed, world, 'tehran', 700001)
    ).toBe(false);
    snapshot.state.position = { x: 2000, y: 200, z: 300 };
    expect(
        restoreFlightSnapshot(snapshot, resumed, world, 'tehran', 11000)
    ).toBe(false);
});

it('keeps the weather with a recovered Home Screen flight only when the aircraft checkpoint is valid', async () => {
    const values = new Map();
    vi.stubGlobal('localStorage', {
        getItem: values.get.bind(values),
        setItem: values.set.bind(values),
        removeItem: values.delete.bind(values)
    });
    vi.stubGlobal('navigator', { userAgent: 'iPhone', standalone: true });
    vi.stubGlobal('location', { search: '?mission=tehran' });
    try {
        const state = createPlaneState('phantom');
        state.position = { x: 120, y: 350, z: 0 };
        state.isAirborne = true;
        const map = { ...world, spawn: { x: 0, y: 0, z: 0, yaw: 0 } };
        const weather = {
            actual: 'rain',
            choice: 'random',
            phase: 2.5,
            cycle: true
        };
        const flight = createFlightRecovery(state, map, 'tehran', {
            weatherCheckpoint: () => weather
        });
        flight.save();
        const restored = { savedWeather: undefined };
        expect(
            await createFlightRecovery(state, map, 'paris', restored).restore()
        ).toBe(false);
        expect(restored.savedWeather).toBeUndefined();
        expect(
            await createFlightRecovery(state, map, 'tehran', restored).restore()
        ).toBe(true);
        expect(restored.savedWeather).toEqual(weather);
        const fresh = createPlaneState('phantom');
        const prepare = vi.fn(async () => {
            map.height = () => 400;
        });
        expect(
            await createFlightRecovery(fresh, map, 'paris').restore({ prepare })
        ).toBe(false);
        expect(prepare).not.toHaveBeenCalled();
        expect(
            await createFlightRecovery(fresh, map, 'tehran').restore({
                prepare
            })
        ).toBe(false);
        expect(prepare).toHaveBeenCalledWith([state.position]);
        expect(fresh.isAirborne).toBe(false);
        flight.clear();
        expect(values.size).toBe(0);
    } finally {
        vi.unstubAllGlobals();
    }
});
