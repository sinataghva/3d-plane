import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { WEATHER } from '../flight/weather.js';
import { createWeatherEffects } from './weatherEffects.js';

function setup(aircraft = 'mirage') {
    const scene = new T.Scene();
    const plane = new T.Group();
    scene.add(plane);
    plane.position.y = 200;
    const camera = new T.PerspectiveCamera();
    const state = {
        position: plane.position,
        speed: 3,
        isAirborne: true,
        isCrashed: false,
        enginePower: 0.86,
        gForce: 1
    };
    const effects = createWeatherEffects(scene, plane, { aircraft });
    function fly(preset, frames = 1, cockpit = false, dt = 1 / 60) {
        const weather = { ...preset, night: 0 };
        for (let i = 0; i < frames; i++) {
            plane.position.x += dt * state.speed * 60;
            camera.position.copy(plane.position);
            camera.position.x -= 15;
            camera.position.y += 3;
            camera.lookAt(plane.position);
            effects.update(dt, camera, weather, state, cockpit);
        }
        return scene.getObjectByName('Jet condensation');
    }
    return { scene, fly, state, effects, camera };
}

it.each(['mirage', 'phantom', 'rafale'])(
    'requires speed, load and moisture for %s wing vapor',
    (aircraft) => {
        const { fly, state, effects } = setup(aircraft);
        expect(fly(WEATHER.broken)).toBeUndefined();
        state.gForce = 4;
        expect(fly(WEATHER.clear)).toBeUndefined();
        state.speed = 0.6;
        expect(fly(WEATHER.broken)).toBeUndefined();
        state.speed = 3;
        const mist = fly(WEATHER.broken, 12);
        expect(mist.visible).toBe(true);
        expect(
            mist.geometry.attributes.position.array.every(Number.isFinite)
        ).toBe(true);
        expect(fly(WEATHER.broken, 1, true).visible).toBe(false);
        state.gForce = 1;
        expect(fly(WEATHER.broken, 50).visible).toBe(false);
        const dispose = vi.spyOn(mist.material.map, 'dispose');
        effects.dispose();
        expect(dispose).toHaveBeenCalledOnce();
        expect(mist.parent).toBeNull();
    }
);

it('emits cold moist exhaust along the flown path, then expires or resets it', () => {
    const { fly, state, effects } = setup();
    expect(fly(WEATHER.broken)).toBeUndefined();
    state.position.y = 9600;
    expect(fly(WEATHER.clear)).toBeUndefined();
    state.enginePower = 0;
    expect(fly(WEATHER.broken)).toBeUndefined();
    state.enginePower = 0.86;
    const mist = fly(WEATHER.broken, 50);
    expect(mist.visible).toBe(true);
    state.position.z += 12;
    const { geometry } = fly(WEATHER.broken);
    const position = geometry.attributes.position;
    // Midpoints of each pair of vertices follow individual historical nozzles.
    expect((position.getZ(0) + position.getZ(1)) / 2).toBeCloseTo(12);
    expect((position.getZ(2) + position.getZ(3)) / 2).toBeCloseTo(0);
    fly(WEATHER.broken, 200);
    expect(geometry.drawRange.count).toBeLessThanOrEqual(2 * 120 * 6);
    expect(fly(WEATHER.clear, 10).visible).toBe(true);
    expect(fly(WEATHER.clear, 120).visible).toBe(false);
    fly(WEATHER.broken, 20);
    state.position.x += 2500;
    expect(fly(WEATHER.broken).visible).toBe(false);
    expect(fly(WEATHER.broken, 2).visible).toBe(true);
    state.isCrashed = true;
    expect(fly(WEATHER.broken).visible).toBe(false);
    effects.dispose();
});

it('keeps rain outside the cockpit, stationary on pause and below the cloud layer', () => {
    const { scene, fly, state, camera, effects } = setup('robin');
    state.gForce = 5;
    expect(fly(WEATHER.overcast)).toBeUndefined();
    expect(scene.getObjectByName('Rain')).toBeUndefined();
    expect(fly(WEATHER.rain, 5, true)).toBeUndefined();
    const rain = scene.getObjectByName('Rain');
    expect(rain.visible).toBe(true);
    const { attributes, drawRange } = rain.geometry;
    const initial = attributes.position.array.slice();
    const direction = camera.getWorldDirection(new T.Vector3());
    let closest = Infinity;
    for (let i = 0; i < drawRange.count; i++) {
        const point = new T.Vector3().fromBufferAttribute(
            attributes.position,
            i
        );
        closest = Math.min(closest, point.dot(direction));
    }
    expect(closest).toBeGreaterThanOrEqual(1.6);
    expect(closest).toBeLessThan(3);
    fly(WEATHER.rain, 1, true, 0);
    expect(attributes.position.array).toEqual(initial);
    state.position.y = 1000;
    fly(WEATHER.rain);
    expect(rain.visible).toBe(false);
    effects.dispose();
    expect(rain.parent).toBeNull();
});
