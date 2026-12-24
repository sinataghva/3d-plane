import { expect, it, vi } from 'vitest';
import { createWeather, WEATHER } from './weather.js';

it('draws once on a new flight and preserves the actual weather across recovery', () => {
    const random = vi.fn(() => 0.75);
    const flight = createWeather({ random, cycle: true });
    expect(flight.selection).toBe('random');
    expect(flight.actual).toBe('rain');
    flight.update(433);
    const saved = JSON.parse(JSON.stringify(flight.snapshot()));
    const restored = createWeather({ saved, random });
    expect(restored.current).toEqual(flight.current);
    expect(restored.cycling).toBe(true);
    expect(restored.selection).toBe('random');
    expect(random).toHaveBeenCalledTimes(1);
    restored.select('clear');
    restored.select('random');
    expect(random).toHaveBeenCalledTimes(2);
});

it('blends from rendered conditions when interrupted, even if the clock is paused', () => {
    const flight = createWeather({ choice: 'clear', time: 'afternoon' });
    flight.select('rain');
    expect(flight.update(0)).toMatchObject(WEATHER.clear);
    flight.update(4);
    expect(flight.current.rain).toBeCloseTo(WEATHER.rain.rain / 2);
    const mid = { ...flight.current };
    flight.select('haze');
    expect(flight.update(0)).toEqual(mid);
    expect(flight.update(8)).toMatchObject({ ...WEATHER.haze, hour: 1 });
    expect(flight.selection).toBe('haze');
});

it('holds time on pause and blends through blue hour independently from weather', () => {
    const flight = createWeather({ time: 'sunset', choice: 'broken' });
    flight.setTime('night');
    expect(flight.time).toBe('night');
    expect(flight.update(0).hour).toBe(2);
    expect(flight.update(2.5)).toMatchObject({
        ...WEATHER.broken,
        hour: 2.5,
        night: 0.5
    });
    flight.setTime('day');
    expect(flight.update(0).hour).toBe(2.5);
    expect(flight.update(5).hour).toBe(0);
    expect(flight.update(600).hour).toBe(0);
});

it('cycles through dark and dawn continuously and can hold a fractional lighting state', () => {
    const flight = createWeather({ cycle: true });
    expect(flight.update(900).hour).toBe(3);
    expect(flight.update(300).hour).toBe(3);
    expect(flight.update(300).hour).toBe(1.5);
    flight.setCycle(false);
    expect(flight.update(300).hour).toBe(1.5);
    flight.setCycle(true);
    expect(flight.update(300).hour).toBe(0);
});

it('rejects unknown weather names and invalid saved phases', () => {
    const flight = createWeather({
        choice: 'constructor',
        random: () => 0,
        saved: { actual: 'mist', phase: -1 }
    });
    expect(flight.current).toMatchObject({ ...WEATHER.clear, hour: 0 });
    expect(
        createWeather({ saved: { actual: 'overcast', phase: Infinity } })
            .current.hour
    ).toBe(0);
});
