import { createCanvas } from '@napi-rs/canvas';
import { expect, it, vi } from 'vitest';
import { createMiniChart } from './miniChart.js';

function setup(size = 202) {
    const ctx = createCanvas(size, size).getContext('2d');
    const picture = {
        sensors: [],
        tracks: [],
        sectors: [],
        selected: null,
        state: { pins: [], drones: [] }
    };
    const mini = createMiniChart(picture);
    const text = vi.spyOn(ctx, 'fillText');
    function draw(yaw = Math.PI / 2) {
        ctx.clearRect(0, 0, size, size);
        text.mockClear();
        mini.draw(ctx, (p) => p, size, yaw, []);
        return text.mock.calls.map(([name]) => name);
    }
    const pixel = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    return { ctx, picture, mini, draw, pixel };
}
const report = { id: 1, x: 55, z: 76, heading: 90, age: 0, local: false };

it('only plots in-range reports on the heading-up display and respects loss of contact', () => {
    const { picture, mini, draw, pixel } = setup();
    picture.state.pins.push({ x: 45, z: 145 });
    picture.state.drones.push({ ...report, x: 147, z: 128 });
    picture.tracks.push(report, { ...report, id: 5, x: 15, z: 15 });
    draw(0);
    expect(pixel(45, 145)).toBe(255);
    expect(pixel(147, 128)).toBe(0);
    expect(pixel(15, 15)).toBe(0);
    expect(mini.pick(15, 15)).toBe(false);
    expect(pixel(55, 66)).toBeGreaterThan(0);
    expect(pixel(65, 76)).toBe(0);
    draw();
    expect(pixel(65, 76)).toBeGreaterThan(0);
    expect(report.heading).toBe(90);
    picture.tracks[0] = { ...report, age: 6 };
    draw();
    expect(pixel(65, 76)).toBe(0);
    expect(pixel(55, 76)).toBeGreaterThan(0);
    expect(pixel(55, 76)).toBeLessThan(255);
    expect(mini.pick(55, 76)).toBe(true);
    expect(picture.selected).toBe(1);
    picture.tracks.length = 0;
    expect(mini.pick(55, 76)).toBe(false);
    draw();
    expect(pixel(55, 76)).toBe(0);
});

it.each([104, 202])(
    'cycles a stable group while separating reports of different status at %i px',
    (size) => {
        const { picture, draw, mini } = setup(size);
        const track = { ...report, x: size * 0.34, z: size * 0.3 };
        picture.tracks.push(track, { ...track, id: 2, x: track.x + 6 });
        for (const id of [1, 2, 1]) {
            expect(draw()).toContain('×2');
            expect(mini.pick(track.x + 3, track.z)).toBe(true);
            expect(picture.selected).toBe(id);
        }
        expect(draw()).toContain('S01');
        for (const key of ['local', 'visual', 'engaged', 'age']) {
            picture.tracks[1] = { ...track, id: 2, x: track.x + 6, [key]: 1 };
            expect(draw()).not.toContain('×2');
            expect(mini.pick(track.x + 6, track.z)).toBe(true);
            expect(picture.selected).toBe(2);
        }
        mini.reset();
        expect(mini.pick(track.x, track.z)).toBe(false);
    }
);

it('shows ownship once, nearby allies and sector boundaries without radar footprints', () => {
    const { ctx, picture, draw } = setup();
    picture.sectors.push({
        pilot: 'P6',
        points: [
            [50, 10],
            [150, 10],
            [120, 170],
            [30, 120]
        ]
    });
    for (const [id, kind, x, z] of [
        ['P6', 'fighter', 90, 110],
        ['P5', 'fighter', 40, 55],
        ['A1', 'awacs', 150, 62],
        ['G2', 'ground', 107, 152],
        ['P4', 'fighter', 213, 110]
    ]) {
        picture.sensors.push({ id, kind, x, z, yaw: 0, range: 80000 });
    }
    const arc = vi.spyOn(ctx, 'arc');
    const dash = vi.spyOn(ctx, 'setLineDash');
    const labels = draw(0);
    expect(labels.sort()).toEqual(['A1', 'G2', 'P5', 'P6']);
    expect(dash).toHaveBeenCalledWith([5, 6]);
    expect(arc.mock.calls.every((args) => args[2] < 10)).toBe(true);
});
